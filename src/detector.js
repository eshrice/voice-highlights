/**
 * Пора ли резать клип. Пишем минимум post, а дальше тянем, пока в канале громко,
 * чтобы не обрывать самый смак. Но не дольше maxPost.
 */
export function shouldCut({ sinceTriggerMs, sinceLoudMs, minPostMs, maxPostMs, quietMs }) {
  if (sinceTriggerMs >= maxPostMs) return true;
  return sinceTriggerMs >= minPostMs && sinceLoudMs >= quietMs;
}

// Ловит крик по громкости: должно быть громко и на 400+ мс, а не один щелчок.
// Порог адаптивный: фон (шум, тихая речь) не считаем. 20 мс на кадр.
export class ScreamDetector {
  constructor({ threshold = 0.08, ratio = 2.5, minMs = 400, cooldownMs = 20_000, frameMs = 20 } = {}) {
    this.threshold = threshold;
    this.ratio = ratio;
    this.minMs = minMs;
    this.cooldownMs = cooldownMs;
    this.frameMs = frameMs;
    this.level = 0; // сглаженная громкость: речь дёргается каждые 20 мс, по сырым пикам не поймать
    this.floor = 0.01; // медленно ползёт вверх на громком шуме, быстро падает в тишине
    this.run = 0;
    this.cooldownUntil = 0;
  }

  /** rms 0..1, nowMs в миллисекундах. true = момент найден, пора резать клип. */
  push(rms, nowMs) {
    this.level += (rms - this.level) * 0.3; // ~100 мс
    this.floor += (this.level - this.floor) * (this.level > this.floor ? 0.0005 : 0.05);
    if (nowMs < this.cooldownUntil) {
      this.run = 0;
      return false;
    }
    const loud = this.level > this.threshold && this.level > this.floor * this.ratio;
    this.run = loud ? this.run + 1 : 0;
    if (this.run * this.frameMs < this.minMs) return false;
    this.run = 0;
    this.cooldownUntil = nowMs + this.cooldownMs;
    return true;
  }
}
