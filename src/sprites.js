// Спрайты: одна картинка на персонажа = 2×2 кадра
// (сидит, моргает, говорит, говорит+моргает). Фон уже прозрачный.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';

const STATES = ['idle', 'blink', 'talk', 'talkBlink'];
const TILE = { idle: [0, 0], blink: [1, 0], talk: [0, 1], talkBlink: [1, 1] };
const TARGET_H = 384;

const cache = new Map();

/** рамка непрозрачных пикселей внутри участка картинки */
function alphaBox(data, stride, ox, oy, tw, th) {
  let x1 = tw;
  let y1 = th;
  let x2 = -1;
  let y2 = -1;
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      if (data[((oy + y) * stride + ox + x) * 4 + 3] > 8) {
        if (x < x1) x1 = x;
        if (x > x2) x2 = x;
        if (y < y1) y1 = y;
        if (y > y2) y2 = y;
      }
    }
  }
  if (x2 < x1) return { x: ox, y: oy, w: tw, h: th };
  return { x: ox + x1, y: oy + y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
}

export async function loadSprite(index) {
  const key = index;
  if (cache.has(key)) return cache.get(key);
  const job = loadSheet(`assets/raw/p${index}.png`);
  cache.set(key, job);
  return job;
}

/** бот: отдельный лист assets/raw/bot.png, те же 2×2 состояния */
export function loadBotSprite() {
  const key = 'bot';
  if (cache.has(key)) return cache.get(key);
  const job = loadSheet('assets/raw/bot.png');
  cache.set(key, job);
  return job;
}

async function loadSheet(path) {
  const img = await loadImage(await readFile(path));
  const full = createCanvas(img.width, img.height);
  const fctx = full.getContext('2d');
  fctx.drawImage(img, 0, 0);
  const { data } = fctx.getImageData(0, 0, img.width, img.height);

  const tw = Math.floor(img.width / 2);
  const th = Math.floor(img.height / 2);
  const states = {};
  for (const name of STATES) {
    const [cx, cy] = TILE[name];
    const box = alphaBox(data, img.width, cx * tw, cy * th, tw, th);
    const w = Math.round((box.w * TARGET_H) / box.h);
    const c = createCanvas(w, TARGET_H);
    c.getContext('2d').drawImage(full, box.x, box.y, box.w, box.h, 0, 0, w, TARGET_H);
    states[name] = c;
  }
  return { states, w: states.idle.width, h: TARGET_H };
}

/**
 * Рисует зверька: точка (x, y) — низ спрайта по центру.
 * flip: -1..1, плавный разворот в сторону говорящего (0 = боком).
 */
export function drawCreature(ctx, sprite, {
  x, y, height, state = 'idle', tilt = 0, flip = 1, squashX = 1, squashY = 1,
}) {
  const img = sprite.states[state] ?? sprite.states.idle;
  const w = (height * img.width) / img.height;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  // не даём развороту сплющить спрайт в полоску
  const fx = flip >= 0 ? Math.max(0.32, flip) : Math.min(-0.32, flip);
  ctx.scale(fx * squashX, squashY);

  const shadow = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.42);
  shadow.addColorStop(0, 'rgba(55,45,35,0.18)');
  shadow.addColorStop(1, 'rgba(55,45,35,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.42, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.drawImage(img, -w / 2, -height, w, height);
  ctx.restore();
  return { x: x - w / 2, y: y - height, w, h: height };
}
