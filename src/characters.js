import { readFileSync, statSync } from 'node:fs';

// 6 зверьков: assets/raw/pN.png — один лист на персонажа, 2×2 состояния.
export const CHARACTERS = [
  { species: 'заяц', raw: 'p0' },
  { species: 'розовый кот', raw: 'p1' },
  { species: 'медведь', raw: 'p2' },
  { species: 'чёрный кот', raw: 'p3' },
  { species: 'серый кот', raw: 'p4' },
  { species: 'лягушка', raw: 'p5' },
  { species: 'цыплёнок', raw: 'p6' },
];

/**
 * Привязка персонажа к человеку: characters.json в корне проекта.
 * { "123456789012345678": 2 } — розовый кот.
 * Номер как на превью preview/states.png, с единицы.
 * Файл перечитывается перед каждым клипом — перезапуск бота не нужен.
 * Без записи персонаж выбирается хешем ID: случайно, но всегда один и тот же.
 */
let pins = {};
let lastMtime = null;

// читаем файл только когда он меняется, а не на каждый вызов
function readPins() {
  let mtime = null;
  try {
    mtime = statSync('characters.json').mtimeMs;
    if (mtime === lastMtime) return pins;
    pins = JSON.parse(readFileSync('characters.json', 'utf8'));
    lastMtime = mtime;
  } catch (err) {
    if (mtime !== null && mtime !== lastMtime) console.warn('[characters] characters.json:', err.message);
    lastMtime = mtime;
    pins = {};
  }
  return pins;
}

export function characterFor(userId) {
  const pinned = Number(readPins()[String(userId)]);
  if (Number.isInteger(pinned) && pinned >= 1 && pinned <= CHARACTERS.length) return pinned - 1;
  let h = 0;
  for (const c of String(userId)) h = (h * 31 + c.charCodeAt(0)) % 997;
  return h % CHARACTERS.length;
}
