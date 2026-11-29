// Превью: сетка 6 зверьков × 4 состояния и пример клипа на диване.
// Запуск: node preview.mjs  ->  preview/states.png, preview/sample.mp4, preview/sample.png
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import ffmpegPath from 'ffmpeg-static';
import { CHARACTERS } from './src/characters.js';
import { drawCreature, loadSprite } from './src/sprites.js';
import { renderClip } from './src/video.js';

await mkdir('preview', { recursive: true });

const STATES = ['idle', 'blink', 'talk', 'talkBlink'];
const LABELS = ['сидит', 'моргает', 'говорит', 'говорит + моргает'];

// ---- сетка состояний ----
const W = 1240;
const ROW_H = 190;
const H = 80 + CHARACTERS.length * ROW_H + 20;
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');

const bg = ctx.createLinearGradient(0, 0, 0, H);
bg.addColorStop(0, '#fdf2e9');
bg.addColorStop(1, '#f6e3d0');
ctx.fillStyle = bg;
ctx.fillRect(0, 0, W, H);

ctx.font = 'bold 22px "Segoe UI", sans-serif';
ctx.textAlign = 'center';
ctx.textBaseline = 'middle';
ctx.fillStyle = '#3f3a35';
LABELS.forEach((label, col) => ctx.fillText(label, 300 + col * 230, 38));

for (let i = 0; i < CHARACTERS.length; i++) {
  const y0 = 70 + i * ROW_H;
  ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.6)';
  ctx.fillRect(10, y0, W - 20, ROW_H - 8);

  ctx.fillStyle = '#3f3a35';
  ctx.font = 'bold 19px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${i + 1}. ${CHARACTERS[i].species}`, 26, y0 + ROW_H / 2);

  const sprite = await loadSprite(i).catch(() => null);
  if (!sprite) continue;
  for (let col = 0; col < 4; col++) {
    drawCreature(ctx, sprite, {
      x: 300 + col * 230,
      y: y0 + ROW_H - 24,
      height: 145,
      state: STATES[col],
      tilt: 0,
    });
  }
}
const png = canvas.toBuffer('image/png');
await writeFile('preview/states.png', png);
console.log('preview/states.png', png.length, 'байт');

// ---- пример клипа ----
const haveAll = CHARACTERS.every((_, i) => existsSync(`assets/raw/p${i}.png`))
  && existsSync('assets/raw/sofa.png');
if (!haveAll) {
  console.log('не все ассеты готовы — пример клипа пропущен');
  process.exit(0);
}

const dur = 12;
const SAMPLE = 48_000;
const pcm = Buffer.alloc(SAMPLE * 4 * dur);
const script = [
  { from: 0.4, to: 3.0, hz: 220 },
  { from: 3.4, to: 5.4, hz: 330 },
  { from: 5.8, to: 8.2, hz: 262 },
  { from: 8.6, to: 10.4, hz: 392 },
];
for (let i = 0; i < SAMPLE * dur; i++) {
  const t = i / SAMPLE;
  let v = 0;
  for (const s of script) {
    if (t < s.from || t > s.to) continue;
    const fade = Math.min(1, (t - s.from) * 6, (s.to - t) * 6);
    v += Math.sin(2 * Math.PI * s.hz * t) * 4200 * fade;
  }
  v = Math.max(-32000, Math.min(32000, v));
  pcm.writeInt16LE(v, i * 4);
  pcm.writeInt16LE(v, i * 4 + 2);
}

const speakers = [
  { name: 'konr', char: 1, periods: [[0.4, 3.0]] },
  { name: 'pashok', char: 4, periods: [[3.4, 5.4]] },
  { name: 'nastya', char: 2, periods: [[5.8, 8.2]] },
  { name: 'kirill', char: 5, periods: [[8.6, 10.4]] },
];
await renderClip({ pcm, file: 'preview/sample.mp4', speakers, dur });
console.log('preview/sample.mp4 готов');

await new Promise((resolve, reject) => {
  const ff = spawn(ffmpegPath, [
    '-hide_banner', '-loglevel', 'error',
    '-ss', '4.2', '-i', 'preview/sample.mp4', '-frames:v', '1', '-y', 'preview/sample.png',
  ]);
  ff.on('error', reject);
  ff.on('close', (code) => (code ? reject(new Error(`ffmpeg ${code}`)) : resolve()));
});
console.log('preview/sample.png готов');
