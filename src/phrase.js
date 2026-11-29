const RATE = 48_000;
const CH = 2;
const FRAME = 960;
const SLOT_BYTES = FRAME * CH * 2;
const PER_SEC = 50;

/** длина куска сырого PCM в секундах */
export function pcmSeconds(len) {
  return len / (RATE * CH * 2);
}

/**
 * Случайный выбор с весами: weightOf(item) задаёт шанс.
 * Нужен, чтобы реже звучавшие люди выпадали чаще.
 */
export function pickWeighted(items, weightOf) {
  const weights = items.map((item) => Math.max(0, weightOf(item) || 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return items[Math.floor(Math.random() * items.length)];
  let r = Math.random() * sum;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function slotRms(pcm) {
  const slots = Math.floor(pcm.length / SLOT_BYTES);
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
  return { rms, peak, slots };
}

/**
 * Убираем тишину по краям и склеиваем длинные паузы внутри,
 * иначе фраза звучит рвано, как плохая запись.
 */
export function tighten(pcm) {
  const { rms, peak, slots } = slotRms(pcm);
  if (slots < 2) return pcm;

  const th = Math.max(0.0008, peak * 0.05);
  let first = 0;
  let last = slots - 1;
  while (first < slots && rms[first] <= th) first++;
  while (last > first && rms[last] <= th) last--;
  if (first >= last) return pcm;

  const maxGap = Math.round(0.15 * PER_SEC);
  const keepGap = Math.round(0.06 * PER_SEC);
  const parts = [];
  let s = first;
  while (s <= last) {
    if (rms[s] > th) {
      parts.push(pcm.subarray(s * SLOT_BYTES, (s + 1) * SLOT_BYTES));
      s++;
      continue;
    }
    let e = s;
    while (e <= last && rms[e] <= th) e++;
    const keep = e - s > maxGap ? keepGap : e - s;
    for (let k = 0; k < keep; k++) {
      parts.push(pcm.subarray((s + k) * SLOT_BYTES, (s + k + 1) * SLOT_BYTES));
    }
    s = e;
  }
  return Buffer.concat(parts);
}

/**
 * Готовит фразу для мимика: режет тишину и отбрасывает шум.
 * Голос — это минимум 2 секунды и большая часть времени со звуком;
 * клики, клавиатура и прочий треск не проходят.
 * Возвращает null, если это не голос.
 */
export function preparePhrase(pcm, { minSec = 2, maxSec = 4, minActive = 0.4 } = {}) {
  const out = tighten(pcm);
  const sec = pcmSeconds(out.length);
  if (sec < minSec || sec > maxSec) return null;

  const { rms, peak, slots } = slotRms(out);
  const th = Math.max(0.0008, peak * 0.05);
  let active = 0;
  for (const v of rms) if (v > th) active++;
  if (!slots || active / slots < minActive) return null;

  return out;
}
