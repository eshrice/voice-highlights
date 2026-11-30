import { spawn } from 'node:child_process';
import { readFile, writeFile, unlink, readdir } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import ffmpegPath from 'ffmpeg-static';
import { drawCreature, loadSprite, loadBotSprite } from './sprites.js';

const W = 1280;
const H = 720;
const FPS = 30;

// сколько секунд человек должен говорить один, чтобы «пуф» и стать картинкой
const ALONE_SEC = 4;
const POOF_SEC = 0.22;

// Геометрия дивана (assets/raw/sofa.png, обрезан по краю).
const SOFA_W = 1210;
const SOFA_BOTTOM = 706;
const SEAT_Y = 522;
const LEFT = 225;
const RIGHT = 1055;
// подлокотники: туда сажаем 5-го и 6-го
const ARM_LEFT = 150;
const ARM_RIGHT = 1110;
const ARM_Y = 405;

// бот сидит на спинке дивана по центру, за зверьками
const BOT_X = 640;
const BOT_BOTTOM = 252;
const BOT_H = 190;

// микрофоны у людей тихие — поднимаем клип до слышимого уровня, но не больше +24 дБ
function gainDb(pcm) {
  let peak = 1;
  for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
  return Math.min(24, 20 * Math.log10(16_384 / peak));
}

/** подмешивает готовый PCM бота в клип с указанной секунды (volume 0.5, как играет плеер) */
function mixAt(pcm, chunk, atSec, gain) {
  const start = Math.round(atSec * 48_000) * 4; // stereo s16: 4 байта на кадр
  const n = Math.min(chunk.length, pcm.length - start);
  for (let i = 0; i < n; i += 2) {
    const v = pcm.readInt16LE(start + i) + Math.round(chunk.readInt16LE(i) * gain);
    pcm.writeInt16LE(v < -32768 ? -32768 : v > 32767 ? 32767 : v, start + i);
  }
}

function wav(pcm) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(48000, 24);
  head.writeUInt32LE(48000 * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

async function loadSofa() {
  const img = await loadImage(await readFile('assets/raw/sofa.png'));
  const full = createCanvas(img.width, img.height);
  const fctx = full.getContext('2d');
  fctx.drawImage(img, 0, 0);
  const { data } = fctx.getImageData(0, 0, img.width, img.height);
  let x1 = img.width;
  let y1 = img.height;
  let x2 = -1;
  let y2 = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (data[(y * img.width + x) * 4 + 3] > 8) {
        if (x < x1) x1 = x;
        if (x > x2) x2 = x;
        if (y < y1) y1 = y;
        if (y > y2) y2 = y;
      }
    }
  }
  const w = x2 - x1 + 1;
  const h = y2 - y1 + 1;
  const out = createCanvas(w, h);
  out.getContext('2d').drawImage(full, x1, y1, w, h, 0, 0, w, h);
  return out;
}

let sofaJob;
export function getSofa() {
  sofaJob ??= loadSofa().catch((err) => {
    console.error('[video] нет assets/raw/sofa.png:', err.message);
    return null;
  });
  return sofaJob;
}

/** картинки из randoms/: в них превращаются те, кто слишком долго говорит один */
export async function loadRandoms() {
  const files = await readdir('randoms').catch(() => []);
  const pics = files.filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
  const loaded = await Promise.all(pics.map(async (f) =>
    loadImage(await readFile(`randoms/${f}`)).catch((err) => {
      console.error('[video] картинка', f, err.message);
      return null;
    })));
  return loaded.filter(Boolean);
}

/** картинка вместо зверька: в белой рамке, как фото */
export function drawPicture(ctx, img, { x, y, height, tilt = 0, scale = 1 }) {
  let h = height * 0.95 * scale;
  let w = (h * img.width) / img.height;
  const maxW = height * 1.05;
  if (w > maxW) {
    w = maxW;
    h = (w * img.height) / img.width;
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.shadowColor = 'rgba(40,30,20,0.28)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#fff';
  ctx.fillRect(-w / 2 - 7, -h - 7, w + 14, h + 14);
  ctx.shadowColor = 'transparent';
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
}

/** облако «пуфа» на месте зверька */
export function drawPoof(ctx, x, y, age, height) {
  const p = clamp(age / POOF_SEC, 0, 1);
  const r = 34 + p * 120;
  ctx.save();
  // белая вспышка в момент «бабах»
  if (age < 0.1) {
    ctx.globalAlpha = (1 - age / 0.1) * 0.9;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y - height * 0.45, 30 + age * 500, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2 + 0.4;
    const dist = r * (0.55 + 0.45 * Math.sin(k * 2.7));
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.fillStyle = k % 2 ? '#f5f2ec' : '#dcd7cd';
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(a) * dist,
      y - height * 0.45 + Math.sin(a) * dist * 0.6,
      r * 0.4, 0, Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

export function drawRoom(ctx) {
  const wall = ctx.createLinearGradient(0, 0, 0, 560);
  wall.addColorStop(0, '#aaaeb3');
  wall.addColorStop(1, '#96999e');
  ctx.fillStyle = wall;
  ctx.fillRect(-120, -120, W + 240, 680);

  ctx.fillStyle = '#b4b7bb';
  ctx.fillRect(-120, 548, W + 240, 16);

  const floor = ctx.createLinearGradient(0, 560, 0, H);
  floor.addColorStop(0, '#7e8186');
  floor.addColorStop(1, '#6b6e73');
  ctx.fillStyle = floor;
  ctx.fillRect(-120, 564, W + 240, H - 564 + 120);
}

export function drawSofa(ctx, sofa) {
  if (!sofa) return;
  const h = (SOFA_W * sofa.height) / sofa.width;
  const x = (W - SOFA_W) / 2;
  const y = SOFA_BOTTOM - h;

  const shadow = ctx.createRadialGradient(W / 2, y + h - 12, 40, W / 2, y + h - 12, SOFA_W * 0.55);
  shadow.addColorStop(0, 'rgba(70,50,30,0.22)');
  shadow.addColorStop(1, 'rgba(70,50,30,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(W / 2, y + h - 12, SOFA_W * 0.55, 46, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.drawImage(sofa, x, y, SOFA_W, h);
}

export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

/** громкость человека 0..1: тихая речь ~0, крик ~1, независимо от микрофона */
function makeLoudness(arr) {
  if (!arr || !arr.length) return () => 0;
  let peak = 0;
  for (const v of arr) if (v > peak) peak = v;
  const scale = Math.max(0.08, peak * 0.6);
  return (t) => {
    const i = Math.floor(t * 50);
    if (i < 0 || i >= arr.length) return 0;
    return Math.min(1, arr[i] / scale);
  };
}

/** текст с белой обводкой, чтобы читался на любом фоне */
export function bubbleText(ctx, text, x, y, size, alpha = 1, color = '#2b2230') {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.font = `bold ${size}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size * 0.16);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * Рендерит клип в mp4: комната с диваном, зверьки, аудио.
 * speakers: [{ name, char: индекс, periods: [[сек, сек], ...], levels: Float32Array }]
 * bot: { pcm, at, dur } — фраза мимика: звук и тайминг, чтобы бот сказал её в клипе
 */
export async function renderClip({ pcm, file, speakers, dur, bot }) {
  if (bot?.pcm?.length) mixAt(pcm, bot.pcm, bot.at ?? 0, 0.5);
  await writeFile(`${file}.wav`, wav(pcm));
  try {
    const sofa = await getSofa();
    const randoms = await loadRandoms();
    const botSprite = bot ? await loadBotSprite().catch((err) => {
      console.error('[video] спрайт бота', err.message);
      return null;
    }) : null;
    const list = speakers.slice(0, 6).map((s, i) => ({
      name: s.name,
      char: s.char ?? 0,
      periods: s.periods,
      levels: s.levels,
      phase: (i * 1.7) % 6,
    }));
    const sprites = await Promise.all(list.map((s) => loadSprite(s.char).catch((err) => {
      console.error('[video] спрайт', s.char, err.message);
      return null;
    })));
    const shown = list
      .map((s, i) => ({ ...s, sprite: sprites[i] }))
      .filter((s) => s.sprite);

    // самый громкий момент во всём клипе — по нему понимаем, что человек реально орёт
    let clipPeak = 0;
    for (const s of shown) {
      if (!s.levels) continue;
      for (const v of s.levels) if (v > clipPeak) clipPeak = v;
    }

    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const frames = Math.max(1, Math.round(dur * FPS));

    const n = Math.max(1, shown.length);
    // на диване максимум 4, остальные — на подлокотниках, чтобы все оставались крупными
    const seatN = Math.min(n, 4);
    const slotW = (RIGHT - LEFT) / seatN;
    const height = Math.min(310, slotW * 1.4);
    const xs = shown.map((_, i) =>
      (i < 4 ? LEFT + slotW * (i + 0.5) : [ARM_LEFT, ARM_RIGHT][i - 4]));
    const ys = shown.map((_, i) => (i < 4 ? SEAT_Y : ARM_Y));
    // сначала подлокотники (они дальше), потом диван
    const drawOrder = [...shown.keys()].sort((a, b) => ys[a] - ys[b]);

    // громкость, повороты, взгляды, случайные приколы
    const loud = shown.map((s) => makeLoudness(s.levels));
    const amps = xs.map(() => 0);
    const facing = xs.map(() => 1);
    const leans = xs.map(() => 0);
    const looks = xs.map(() => ({ until: 0, next: 1.5 + Math.random() * 3, target: 0 }));
    const quirks = xs.map(() => ({
      sneezeAt: -1,
      nextSneeze: 15 + Math.random() * 30,
      yawnAt: -1,
      nextYawn: 16 + Math.random() * 24,
      sleepAt: 8 + Math.random() * 10,
      talkRun: 0, // сколько секунд подряд говорит один
      loudFor: 0, // сколько секунд подряд орёт
      poofAt: -1,
      pic: null, // в кого превратился
    }));
    const lastHeard = shown.map((s) => (s.periods.length ? s.periods.at(-1)[1] : 0));
    let camX = W / 2;
    let camZ = 1.02;
    let lastSpeaker = -1;

    const gain = gainDb(pcm);
    const af = ['highpass=f=90', 'afftdn=nr=10:nf=-30'];
    if (gain > 1) af.unshift(`volume=${gain.toFixed(1)}dB`);
    const ff = spawn(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
      '-i', `${file}.wav`,
      '-af', af.join(','),
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'animation', '-crf', '20',
      '-pix_fmt', 'yuv420p', '-g', '60',
      '-c:a', 'aac', '-b:a', '128k', '-shortest', '-y', file,
    ]);
    const done = new Promise((resolve, reject) => {
      ff.on('error', reject);
      ff.on('close', (code) => (code ? reject(new Error(`ffmpeg код ${code}`)) : resolve()));
    });
    ff.stdin.on('error', () => {});

    const write = (buf) =>
      new Promise((resolve) => (ff.stdin.write(buf) ? resolve() : ff.stdin.once('drain', resolve)));

    for (let f = 0; f < frames; f++) {
      const t = f / FPS;
      const talkingNow = shown.map((s) => s.periods.some(([a, b]) => t >= a && t <= b));
      const speaker = talkingNow.indexOf(true);
      if (speaker >= 0) lastSpeaker = speaker;
      const activeCount = talkingNow.filter(Boolean).length;

      // громкость сглаживаем: резко вверх, плавно вниз
      for (let i = 0; i < shown.length; i++) {
        const target = talkingNow[i] ? loud[i](t) : 0;
        amps[i] += (target - amps[i]) * (target > amps[i] ? 0.6 : 0.06);
      }
      const shout = speaker >= 0 ? amps[speaker] : 0;

      // камера: наезжает на говорящего и медленно плывёт, без тряски
      const focus = speaker >= 0 ? xs[speaker] : W / 2;
      camX += (focus - camX) * 0.045;
      camZ += ((speaker >= 0 ? 1.075 : 1.02) - camZ) * 0.035;
      const avail = ((camZ - 1) * W) / 2;
      const cx = W / 2 + clamp(camX - W / 2, -avail, avail) + Math.sin(t * 0.5) * 3;
      const cz = camZ;

      ctx.save();
      ctx.translate(W / 2, SEAT_Y - 20);
      ctx.scale(cz, cz);
      ctx.translate(-cx, -(SEAT_Y - 20));

      drawRoom(ctx);
      drawSofa(ctx, sofa);

      // бот на спинке: говорит свою фразу, потом удивляется реакции
      if (botSprite) {
        const talking = t >= bot.at && t <= bot.at + bot.dur;
        const after = t - (bot.at + bot.dur);
        const blink = (t + 1.3) % 4.2 < 0.14;
        const state = talking
          ? (blink ? 'talkBlink' : 'talk')
          : (after >= 0 && after < 1.2 ? 'talkBlink' : (blink ? 'blink' : 'idle'));
        const bob = talking ? Math.abs(Math.sin(t * 9)) * 2.5 : Math.sin(t * 2) * 1.5;
        drawCreature(ctx, botSprite, {
          x: BOT_X,
          y: BOT_BOTTOM + bob,
          height: BOT_H,
          state,
          flip: 1,
          tilt: talking ? Math.sin(t * 1.7) * 0.015 : 0,
        });
      }

      for (const i of drawOrder) {
        const s = shown[i];
        const active = talkingNow[i];
        const phase = s.phase;
        const q = quirks[i];
        const amp = amps[i];

        // ---- один говорит слишком долго: «пуф» и превращение в картинку ----
        if (active && activeCount === 1 && !q.pic && randoms.length) {
          q.talkRun += 1 / FPS;
          if (q.talkRun >= ALONE_SEC) {
            q.pic = randoms[Math.floor(Math.random() * randoms.length)];
            q.poofAt = t;
          }
        } else if (!active || activeCount > 1) {
          q.talkRun = 0;
        }
        const poofAge = q.poofAt >= 0 ? t - q.poofAt : -1;

        // ---- случайные приколы в тишине ----
        const sleepy = !active && !s.periods.length && t > q.sleepAt;
        if (!active && !sleepy && t >= q.nextSneeze) {
          q.sneezeAt = t;
          q.nextSneeze = t + 35 + Math.random() * 45;
        }
        if (!active && !sleepy && t >= q.nextYawn) {
          q.yawnAt = t;
          q.nextYawn = t + 40 + Math.random() * 50;
        }
        const sneezing = q.sneezeAt >= 0 && t - q.sneezeAt < 0.6;
        const yawning = q.yawnAt >= 0 && t - q.yawnAt < 2;

        // ---- куда смотрит ----
        let focusX = null;
        let argue = 0;
        if (active) {
          if (activeCount > 1) {
            // спор: двое переругиваются, качая головами (без разворота, чтобы не сплющивало)
            argue = Math.sin(t * 14 + i * 2);
          } else {
            // говорит — смотрит туда, где больше народу
            const left = xs.filter((x) => x < xs[i] - 1).length;
            const right = xs.filter((x) => x > xs[i] + 1).length;
            if (left !== right) focusX = left > right ? xs[i] - 400 : xs[i] + 400;
          }
        } else {
          const look = looks[i];
          if (t >= look.next) {
            const pool = xs.map((_, j) => j).filter((j) => j !== i && j !== speaker);
            const from = pool.length ? pool : xs.map((_, j) => j).filter((j) => j !== i);
            if (from.length) look.target = from[Math.floor(Math.random() * from.length)];
            look.until = t + 0.9 + Math.random() * 0.9;
            look.next = t + 2.5 + Math.random() * 4;
          }
          if (t < look.until) focusX = xs[look.target];
          else if (lastSpeaker >= 0) focusX = xs[lastSpeaker];
        }

        const dx = focusX === null ? 0 : focusX - xs[i];
        const wantFacing = dx ? (dx < 0 ? -1 : 1) : 1;
        let wantLean = dx ? (dx < 0 ? -0.055 : 0.055) : 0;

        // соседей крикуна откидывает
        const neighbor = speaker >= 0 && !active && Math.abs(i - speaker) === 1 && shout > 0.45;
        if (neighbor) {
          const away = xs[i] - xs[speaker];
          wantLean = away < 0 ? -0.09 : 0.09;
        }

        facing[i] += (wantFacing - facing[i]) * 0.22;
        leans[i] += (wantLean - leans[i]) * 0.14;

        // ---- состояние и трансформации ----
        let state;
        const blink = (t + phase) % (3.4 + phase * 0.4) < 0.13;
        const flap = active && Math.sin(t * 17 + phase * 2.3) > -0.35;
        if (sneezing) state = 'blink';
        else if (yawning || sleepy) state = 'talkBlink';
        else state = blink
          ? (active && flap ? 'talkBlink' : 'blink')
          : (active && flap ? 'talk' : 'idle');

        let bob = active ? Math.abs(Math.sin(t * 9 + phase)) * 2.5 : Math.sin(t * 2 + phase) * 2.5;
        let tilt = Math.sin(t * 1.7 + phase) * 0.012 + leans[i] + argue * 0.05;
        let sx = 1;
        let sy = 1;
        let x = xs[i] + (dx ? Math.sign(dx) * 7 * Math.abs(facing[i]) : 0);

        // 1-2: растягивается только если реально орёт — громко на фоне всего клипа
        const raw = s.levels ? s.levels[Math.floor(t * 50)] ?? 0 : 0;
        const loud = raw > clipPeak * 0.5 && amp > 0.75;
        q.loudFor = loud ? Math.min(0.8, q.loudFor + 1 / FPS) : Math.max(0, q.loudFor - 2 / FPS);
        const stretch = clamp((amp - 0.75) / 0.25, 0, 1)
          * clamp((q.loudFor - 0.1) / 0.1, 0, 1);
        const boom = stretch * stretch;
        sy *= 1 + 0.45 * boom; // с потолком, чтобы голова не улетала за кадр
        sx *= 1 - 0.15 * boom;
        // 3: дрожь на крике
        if (amp > 0.3) {
          x += Math.sin(t * 57 + i) * 4 * amp;
          bob += Math.cos(t * 49 + i) * 3 * amp;
        }
        // 5: чих
        if (sneezing) {
          const p = (t - q.sneezeAt) / 0.6;
          sy *= 1 - Math.sin(p * Math.PI) * 0.28;
          sx *= 1 + Math.sin(p * Math.PI) * 0.22;
          tilt += Math.sin(p * Math.PI * 2) * 0.06;
        }
        // 6: зевота — тянется вверх
        if (yawning) {
          const p = (t - q.yawnAt) / 2;
          sy *= 1 + Math.sin(p * Math.PI) * 0.18;
          tilt += Math.sin(p * Math.PI) * 0.04;
        }
        // 7: уснул — дышит и клюёт носом
        if (sleepy) {
          sy *= 1 - Math.sin(t * 2 + i) * 0.03;
          bob += Math.sin(t * 2 + i) * 1.5;
        }
        // 8: крайний слева прижимается к подушке
        if (!active && i === 0 && Math.sin(t * 0.6) > 0.6) {
          x -= 5;
          tilt -= 0.05;
        }
        // 9: соседа откинуло
        if (neighbor) {
          x += Math.sign(xs[i] - xs[speaker]) * 10 * shout;
          bob += Math.abs(Math.sin(t * 20)) * 5 * shout;
        }
        // 11: остальные качают головой в такт говорящему
        if (!active && activeCount === 1) tilt += Math.sin(t * 6 + i * 0.4) * 0.02;

        const chH = height * (active ? 1.04 : 1);
        if (q.pic && poofAge >= POOF_SEC) {
          // уже картинка: резко выскакивает на месте зверька
          const pop = 1 + 0.25 * Math.exp(-(poofAge - POOF_SEC) * 12);
          drawPicture(ctx, q.pic, { x, y: ys[i] + bob, height: chH, tilt: tilt * 0.5, scale: pop });
        } else {
          ctx.save();
          if (poofAge >= 0) ctx.globalAlpha = Math.max(0, 1 - poofAge / POOF_SEC);
          drawCreature(ctx, s.sprite, {
            x,
            y: ys[i] + bob,
            height: chH,
            state,
            flip: facing[i],
            tilt,
            squashX: sx,
            squashY: sy,
          });
          ctx.restore();
          if (poofAge >= 0) drawPoof(ctx, x, ys[i] + bob, poofAge, chH);
        }

        // ---- подписи и эффекты над головами ----
        const topY = ys[i] + bob - chH * (q.pic ? 0.95 : sy);
        if (!q.pic) {
          if (stretch > 0.02) {
            // 12: «!» над крикуном
            const pop = 1 + Math.sin(t * 22) * 0.08;
            bubbleText(ctx, '!', x, Math.max(34, topY - 20 - 16 * amp), 44 * pop, Math.min(1, stretch * 3), '#e2534b');
          } else if (active && amp < 0.5) {
            // 13: нотки при спокойной речи
            for (let k = 0; k < 2; k++) {
              const rise = ((t * 34 + k * 44 + i * 20) % 74);
              bubbleText(ctx, '♪', x + Math.sin(t * 2 + k * 2 + i) * 22, topY - 14 - rise,
                22 + k * 4, 0.65 - rise / 120, '#5b6bb5');
            }
          }
          if (sneezing) {
            const p = (t - q.sneezeAt) / 0.6;
            bubbleText(ctx, 'апчхи!', x + 26, topY - 26 - p * 14, 24, Math.sin(p * Math.PI), '#8a4b2a');
          }
          if (sleepy) {
            // 7/14: «z» над спящим
            const rise = (t * 22) % 46;
            bubbleText(ctx, 'z', x + 24, topY - 8 - rise, 20 + rise * 0.35, 0.75 - rise / 90, '#4a4f66');
            bubbleText(ctx, 'z', x + 40, topY + 8 - ((rise + 24) % 46), 16 + rise * 0.25, 0.5, '#4a4f66');
          } else if (!active && s.periods.length && t - lastHeard[i] > 3) {
            // 14: «...» у тех, кто давно молчит
            bubbleText(ctx, '...', x, topY - 8, 24, 0.45 + Math.sin(t * 3 + i) * 0.15, '#5a5f70');
          }
        }
      }

      shown.forEach((s, i) => {
        nameTag(ctx, xs[i], ys[i] + 32, s.name, talkingNow[i]);
      });

      ctx.restore();
      await write(canvas.data());
    }
    ff.stdin.end();
    await done;
  } finally {
    await unlink(`${file}.wav`).catch(() => {});
  }
}

function tagPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function nameTag(ctx, x, y, name, active) {
  ctx.save();
  ctx.font = 'bold 19px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(name).width;
  const bw = w + 22;
  const bh = 28;
  tagPath(ctx, x - bw / 2, y - bh / 2, bw, bh, 14);
  ctx.fillStyle = active ? '#fbbf24' : 'rgba(255,255,255,0.8)';
  ctx.fill();
  ctx.lineWidth = active ? 2.5 : 1.5;
  ctx.strokeStyle = active ? '#b45309' : 'rgba(80,60,40,0.22)';
  ctx.stroke();
  ctx.fillStyle = '#2b2f3a';
  ctx.fillText(name, x, y + 1);
  ctx.restore();
}
