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

// На каждого человека свой пик речи и свой гейт: крикун не перекрывает
// остальных, и несколько человек могут говорить одновременно.
const states = new WeakMap(); // queues -> Map(userId -> { peak, gate })

function stateFor(queues, userId) {
  let byUser = states.get(queues);
  if (!byUser) states.set(queues, (byUser = new Map()));
  let s = byUser.get(userId);
  if (!s) byUser.set(userId, (s = { peak: 0, gate: 0 }));
  return s;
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

    const s = stateFor(queues, userId);
    s.peak = Math.max(rms, s.peak * 0.9995); // пик речи, спадает ~40 с
    // гасим только почти-тишину: порог от своего пика, но очень низкий,
    // чтобы собственная тихая речь после крика не пропадала
    s.gate = rms >= Math.max(0.0008, s.peak * 0.02) ? 1 : s.gate * 0.7;
    // всех тянем к одному уровню: тихий микрофон поднимаем, крикуна приглушаем
    const gain = s.peak > 0.003 ? Math.min(8, Math.max(0.3, 0.1 / s.peak)) : 1;
    mixInto(pcm, chunk, gain * s.gate);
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
