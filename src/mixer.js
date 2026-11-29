// Общий таймлайн звука: у каждого человека своя очередь декодированного PCM.
// За один 20-мс слот берём не больше одного куска на человека — даже если пачка
// пакетов пришла разом. Иначе звук сжимается и в клипе слышны дёрганья.
export function mixInto(pcm, chunk, gain = 1) {
  const n = Math.min(pcm.length, chunk.length >> 1);
  for (let i = 0; i < n; i++) {
    const v = pcm[i] + Math.round(chunk.readInt16LE(i << 1) * gain);
    pcm[i] = v < -32768 ? -32768 : v > 32767 ? 32767 : v;
  }
}

/**
 * levels: Map(userId -> rms 0..1) — громкость человека именно в этом слоте.
 * Нужна, чтобы в клипе рот открывался только у того, кто реально говорит.
 */
export function fillSlot(pcm, queues, slotBytes, levels) {
  for (const [userId, q] of queues) {
    if (q.length < slotBytes) continue;
    const chunk = q.subarray(0, slotBytes);
    const n = chunk.length >> 1;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = chunk.readInt16LE(i << 1);
      sum += v * v;
    }
    const rms = Math.sqrt(sum / n) / 32768;
    if (levels) levels.set(userId, rms);
    // микрофоны у людей разной громкости: тихих подтягиваем, громких не трогаем,
    // иначе в клипе слышно только самых орущих
    const gain = rms > 0.001 && rms < 0.045 ? Math.min(16, 0.045 / rms) : 1;
    mixInto(pcm, chunk, gain);
    queues.set(userId, q.subarray(slotBytes));
  }
}

/**
 * Куски, где человек говорит: тишина и шум ниже порога отбрасываются,
 * паузы внутри фразы склеиваются. Порог относительный — микрофоны у всех разные.
 */
export function speechPeriods(levels, {
  frameMs = 20, minLevel = 0.0006, ratio = 0.12, gapMs = 220, minMs = 120,
} = {}) {
  let peak = 0;
  for (const v of levels) if (v > peak) peak = v;
  const thr = Math.max(minLevel, peak * ratio);

  const periods = [];
  let start = -1;
  let last = -1;
  const flush = () => {
    if (start >= 0 && (last - start + 1) * frameMs >= minMs) {
      periods.push([(start * frameMs) / 1000, ((last + 1) * frameMs) / 1000]);
    }
    start = -1;
  };
  for (let i = 0; i < levels.length; i++) {
    if (levels[i] < thr) continue;
    if (start >= 0 && (i - last) * frameMs > gapMs) flush();
    if (start < 0) start = i;
    last = i;
  }
  flush();
  return periods;
}

/**
 * Гасит тишину и фоновый шум между фразами, чтобы в клипе не шипело.
 * Открывается мгновенно (не съедает начало слова), закрывается за ~120 мс.
 */
export function gateQuiet(pcm, { frameBytes = 960 * 4, ratio = 0.12, minLevel = 0.0006 } = {}) {
  const frames = Math.floor(pcm.length / frameBytes);
  if (!frames) return pcm;
  const samples = frameBytes >> 1;
  const rms = new Float32Array(frames);
  let peak = 0;
  for (let f = 0; f < frames; f++) {
    const base = f * frameBytes;
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const v = pcm.readInt16LE(base + (i << 1));
      sum += v * v;
    }
    rms[f] = Math.sqrt(sum / samples) / 32768;
    if (rms[f] > peak) peak = rms[f];
  }

  const thr = Math.max(minLevel, peak * ratio);
  let gain = 0;
  for (let f = 0; f < frames; f++) {
    gain = rms[f] >= thr ? 1 : gain * 0.7;
    if (gain >= 0.999) continue;
    const base = f * frameBytes;
    for (let i = 0; i < samples; i++) {
      const at = base + (i << 1);
      pcm.writeInt16LE(Math.round(pcm.readInt16LE(at) * gain), at);
    }
  }
  return pcm;
}
