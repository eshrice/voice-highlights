// Демо всех приколов на реальном звуке из clips/.
// Берём самый длинный клип, режем его на реплики и раздаём персонажам.
// Запуск: node preview-anim.mjs -> preview/anim.mp4, preview/anim.png
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import ffmpegPath from 'ffmpeg-static';
import sharp from 'sharp';
import { renderClip } from './src/video.js';

await mkdir('preview', { recursive: true });

const RATE = 48_000;
const FRAME = 960; // 20 мс

const files = (await readdir('clips').catch(() => []))
  .filter((f) => f.endsWith('.mp4'))
  .map((f) => `clips/${f}`);

function durationOf(file) {
  const r = spawnSync(ffmpegPath, ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr || '');
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
}

function pcmOf(file) {
  const r = spawnSync(ffmpegPath, [
    '-hide_banner', '-loglevel', 'error', '-i', file,
    '-f', 's16le', '-ac', '2', '-ar', String(RATE), 'pipe:1',
  ], { maxBuffer: 1 << 30 });
  return r.stdout;
}

/** RMS по 20-мс слотам */
function levelsOf(pcm) {
  const slots = Math.floor(pcm.length / 4 / FRAME);
  const rms = new Float32Array(slots);
  let peak = 0;
  for (let s = 0; s < slots; s++) {
    let sum = 0;
    for (let i = s * FRAME; i < (s + 1) * FRAME; i++) {
      const v = pcm.readInt16LE(i * 4) / 32768;
      sum += v * v;
    }
    const v = Math.sqrt(sum / FRAME);
    rms[s] = v;
    if (v > peak) peak = v;
  }
  return { rms, peak };
}

/** реплики: громкие куски, паузы до 0.35 с склеиваем, короче 0.4 с выкидываем */
function utterances(rms, peak) {
  const th = Math.max(0.0006, peak * 0.02);
  const gap = Math.round(0.35 * 50);
  const runs = [];
  let start = -1;
  let last = -1;
  for (let s = 0; s < rms.length; s++) {
    if (rms[s] <= th) continue;
    if (start < 0) start = s;
    else if (s - last > gap) {
      runs.push([start, last]);
      start = s;
    }
    last = s;
  }
  if (start >= 0) runs.push([start, last]);
  return runs
    .map(([a, b]) => [a / 50, (b + 1) / 50])
    .filter(([a, b]) => b - a >= 0.4);
}

// ищем клип 10–25 сек: сначала те, где есть монолог на «пуф» (4+ сек),
// среди них — с наибольшим числом реплик
let best = null;
const score = (c) => (c.longest >= 4 ? 100 + c.runs.length : c.longest);
for (const file of files) {
  const d = durationOf(file);
  if (d < 10 || d > 25) continue;
  const pcm = pcmOf(file);
  const { rms, peak } = levelsOf(pcm);
  const runs = utterances(rms, peak);
  const longest = runs.reduce((m, [a, b]) => Math.max(m, b - a), 0);
  const cand = { file, pcm, rms, runs, longest };
  if (!best || score(cand) > score(best)) best = cand;
}
if (!best) {
  console.error('нет подходящих клипов в clips/ (нужен mp4 10–25 сек со звуком)');
  process.exit(1);
}

const { file, pcm, rms, runs } = best;
const dur = pcm.length / 4 / RATE;
console.log('звук из', file, `(${dur.toFixed(1)} с, реплик: ${runs.length})`);

const names = ['заяц', 'котик', 'миша', 'чёрный', 'лягух', 'цыпа'];
const people = names.map((name, i) => ({
  name,
  char: i,
  periods: [],
  levels: new Float32Array(rms.length),
}));

// раскидываем реплики по персонажам по кругу; каждому — только его уровни,
// чтобы тихая речь нормализовалась отдельно от крика
runs.forEach(([a, b], k) => {
  const p = people[k % people.length];
  p.periods.push([a, b]);
  for (let s = Math.floor(a * 50); s < Math.min(rms.length, Math.ceil(b * 50)); s++) {
    p.levels[s] = rms[s];
  }
});

await renderClip({ pcm, file: 'preview/anim.mp4', speakers: people, dur });
console.log('preview/anim.mp4 готов');

const longest = runs.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
const mid = (r) => (r[0] + r[1]) / 2;
// самый «растянутый» момент: повторяем сглаживание громкости из рендера
let ema = 0;
let bestT = 0;
let bestAmp = 0;
for (let s = 0; s < rms.length; s++) {
  ema += (rms[s] - ema) * (rms[s] > ema ? 0.6 : 0.06);
  if (ema > bestAmp) {
    bestAmp = ema;
    bestT = s / 50;
  }
}
const times = [
  Math.min(dur - 0.3, longest[0] + 4.1), // пуф
  Math.min(dur - 0.3, longest[0] + 4.7), // картинка
  mid(runs[0]),
  Math.min(dur - 0.3, bestT + 0.25), // самый громкий кусок
  mid(runs[Math.floor((runs.length * 2) / 3)]),
  Math.min(dur - 0.3, mid(runs[runs.length - 1])),
];

const frames = [];
for (const t of times) {
  frames.push(await new Promise((resolve, reject) => {
    const ff = spawn(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', 'preview/anim.mp4',
      '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1',
    ]);
    const chunks = [];
    ff.stdout.on('data', (d) => chunks.push(d));
    ff.on('error', reject);
    ff.on('close', () => resolve(sharp(Buffer.concat(chunks)).resize(640).toBuffer()));
  }));
}
await sharp({ create: { width: 1920, height: 720, channels: 3, background: '#111' } })
  .composite(frames.map((b, i) => ({ input: b, left: (i % 3) * 640, top: Math.floor(i / 3) * 360 })))
  .png()
  .toFile('preview/anim.png');
console.log('preview/anim.png готов');
