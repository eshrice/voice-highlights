import test from 'node:test';
import assert from 'node:assert/strict';
import { ScreamDetector, shouldCut } from './detector.js';
import { pcmSeconds, pickWeighted, preparePhrase, tighten } from './phrase.js';

const FRAME = 20;

test('шум и обычная речь не срабатывают', () => {
  const d = new ScreamDetector();
  let fired = 0;
  let now = 0;
  for (let i = 0; i < 5000; i++) {
    now += FRAME;
    if (d.push(0.01 + Math.random() * 0.03, now)) fired++;
  }
  assert.equal(fired, 0);
});

test('короткий щелчок не считается', () => {
  const d = new ScreamDetector();
  let now = 0;
  let fired = 0;
  for (let i = 0; i < 5; i++) { now += FRAME; fired += d.push(0.9, now) ? 1 : 0; }
  for (let i = 0; i < 100; i++) { now += FRAME; fired += d.push(0.01, now) ? 1 : 0; }
  assert.equal(fired, 0);
});

test('крик срабатывает ровно один раз и уходит в кулдаун', () => {
  const d = new ScreamDetector({ minMs: 100, cooldownMs: 5000 });
  let now = 1000;
  let fired = 0;
  for (let i = 0; i < 50; i++) { now += FRAME; fired += d.push(0.5, now) ? 1 : 0; }
  assert.equal(fired, 1, 'один клип на всплеск');
  for (let i = 0; i < 100; i++) { now += FRAME; fired += d.push(0.5, now) ? 1 : 0; }
  assert.equal(fired, 1, 'в кулдауне второй клип не режется');
});

test('после кулдауна снова можно сработать', () => {
  const d = new ScreamDetector({ minMs: 100, cooldownMs: 1000 });
  let now = 0;
  let fired = 0;
  for (let i = 0; i < 20; i++) { now += FRAME; fired += d.push(0.5, now) ? 1 : 0; }
  for (let i = 0; i < 100; i++) { now += FRAME; fired += d.push(0.01, now) ? 1 : 0; }
  for (let i = 0; i < 20; i++) { now += FRAME; fired += d.push(0.5, now) ? 1 : 0; }
  assert.equal(fired, 2);
});

test('постоянный громкий фон перестаёт считаться криком', () => {
  const d = new ScreamDetector({ threshold: 0.05, minMs: 100, cooldownMs: 0 });
  let now = 0;
  let fired = 0;
  for (let i = 0; i < 20000; i++) { now += FRAME; fired += d.push(0.3, now) ? 1 : 0; }
  assert.ok(fired > 0, 'сначала сработало');
  const last = fired;
  for (let i = 0; i < 5000; i++) { now += FRAME; fired += d.push(0.3, now) ? 1 : 0; }
  assert.equal(fired, last, 'к привычному шуму адаптировались');
});

const SLOT = 960 * 2 * 2;

function pcmWithTone(slots, from, to) {
  const pcm = Buffer.alloc(slots * SLOT);
  for (let s = from; s < to; s++) {
    for (let i = 0; i < 960; i++) {
      const v = Math.round(Math.sin(i / 10) * 8000);
      pcm.writeInt16LE(v, s * SLOT + i * 4);
      pcm.writeInt16LE(v, s * SLOT + i * 4 + 2);
    }
  }
  return pcm;
}

test('фразы для мимика: клики и короткие шумы отбрасываются', () => {
  assert.equal(Math.round(pcmSeconds(192_000)), 1);
  // клик 0.1 с в трёх секундах тишины
  assert.equal(preparePhrase(pcmWithTone(150, 70, 75)), null, 'клик не фраза');
  // меньше двух секунд речи
  assert.equal(preparePhrase(pcmWithTone(80, 0, 80)), null, 'короткая реплика');
  // нормальная реплика 3 секунды
  assert.ok(preparePhrase(pcmWithTone(150, 0, 150)), 'голос проходит');
  // монолог 5 секунд
  assert.equal(preparePhrase(pcmWithTone(250, 0, 250)), null, 'монолог не фраза');
});

test('провалы между слогами не сбрасывают крик', () => {
  const d = new ScreamDetector({ threshold: 0.2, minMs: 300 });
  let now = 0;
  let fired = 0;
  // крик с провалами: 0.6 / 0.1 каждые 20 мс ~ 1 секунда
  for (let i = 0; i < 50; i++) {
    now += FRAME;
    fired += d.push(i % 2 ? 0.1 : 0.6, now) ? 1 : 0;
  }
  assert.equal(fired, 1);
});

test('фраза для мимика: убираем тишину по краям и длинные паузы', () => {
  const slot = 960 * 2 * 2;
  const pcm = Buffer.alloc(100 * slot); // 2 секунды
  const tone = (s) => {
    for (let i = 0; i < 960; i++) {
      const v = Math.round(Math.sin(i / 10) * 8000);
      pcm.writeInt16LE(v, s * slot + i * 4);
      pcm.writeInt16LE(v, s * slot + i * 4 + 2);
    }
  };
  for (let s = 10; s < 25; s++) tone(s); // 0.3 с в начале
  for (let s = 80; s < 95; s++) tone(s); // 0.3 с в конце, между ними 1.1 с тишины

  const out = tighten(pcm);
  const sec = out.length / slot / 50;
  assert.ok(sec > 0.55 && sec < 0.9, `длина ${sec.toFixed(2)} с`);
});

test('клип не обрывается, пока громко, но не длиннее максимума', () => {
  const base = { minPostMs: 3000, maxPostMs: 12000, quietMs: 1500 };
  assert.equal(shouldCut({ ...base, sinceTriggerMs: 2000, sinceLoudMs: 5000 }), false, 'минимум не прошёл');
  assert.equal(shouldCut({ ...base, sinceTriggerMs: 4000, sinceLoudMs: 200 }), false, 'ещё громко');
  assert.equal(shouldCut({ ...base, sinceTriggerMs: 5000, sinceLoudMs: 1600 }), true, 'стихло — режем');
  assert.equal(shouldCut({ ...base, sinceTriggerMs: 12000, sinceLoudMs: 0 }), true, 'упёрлись в максимум');
});

test('выбор с весами: реже звучавший выпадает чаще', () => {
  const counts = { a: 9, b: 0 };
  let b = 0;
  for (let i = 0; i < 4000; i++) {
    if (pickWeighted(['a', 'b'], (x) => 1 / (counts[x] + 1)) === 'b') b++;
  }
  // веса 0.1 против 1: b должен выпасть примерно в 91% случаев
  assert.ok(b > 3500, `b выпал ${b} раз из 4000`);
});

test('выбор с весами: нулевые веса не ломают выбор', () => {
  const got = pickWeighted(['a', 'b'], () => 0);
  assert.ok(got === 'a' || got === 'b');
});