import { createInterface } from 'node:readline/promises';

const YES = ['y', 'yes', 'д', 'да', '1', '+'];

/** «2.3-5» → [2.3, 5]; одно число → фиксированный интервал; пусто → как было */
export function parseRange(text, defMin, defMax) {
  const s = String(text).trim().replace(',', '.');
  if (!s) return [defMin, defMax];
  const m = /^([\d.]+)\s*[-–—]\s*([\d.]+)$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (Number.isFinite(a) && Number.isFinite(b)) return a <= b ? [a, b] : [b, a];
  }
  const v = Number(s);
  return Number.isFinite(v) ? [v, v] : [defMin, defMax];
}

const numOr = (text, def) => {
  const s = String(text).trim().replace(',', '.');
  if (!s) return def; // Enter — как было
  const v = Number(s);
  return Number.isFinite(v) ? v : def;
};

const yesOr = (text, def) => {
  const v = String(text).trim().toLowerCase();
  return v ? YES.includes(v) : def;
};

/**
 * Меню при запуске. Enter на любой вопрос = стандартный режим (значение из .env).
 * Без консоли (systemd, nohup, NO_MENU=1) вопросы не задаются.
 */
export async function askSettings(def, { input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY || process.env.NO_MENU === '1') return def;

  const rl = createInterface({ input, output });
  const ask = async (text) => (await rl.question(text)).trim();
  try {
    output.write('\n=== voice-highlights ===  (Enter — оставить как есть)\n');
    const clips = yesOr(await ask(`Записывать клипы? [${def.clips ? 'Y/n' : 'y/N'}] `), def.clips);
    const mimic = yesOr(await ask(`Включить мимик? [${def.mimic ? 'Y/n' : 'y/N'}] `), def.mimic);

    let { pitch, spread, minMin, maxMin } = def;
    if (mimic) {
      pitch = Math.min(2, Math.max(0.5,
        numOr(await ask(`Тональность (1 = как в оригинале, 0.8 ниже, 1.4 выше) [${def.pitch}] `), def.pitch)));
      spread = Math.min(1, Math.max(0,
        numOr(await ask(`Разброс тональности ± (0 = всегда одинаково) [${def.spread}] `), def.spread)));
      [minMin, maxMin] = parseRange(
        await ask(`Интервал между звуками, мин (например 2.3-5) [${def.minMin}-${def.maxMin}] `),
        def.minMin, def.maxMin,
      );
    }
    return { clips, mimic, pitch, spread, minMin, maxMin };
  } finally {
    rl.close();
  }
}
