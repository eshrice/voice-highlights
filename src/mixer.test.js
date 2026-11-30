import test from 'node:test';
import assert from 'node:assert/strict';
import { fillSlot, speechPeriods } from './mixer.js';

const SLOT = 8; // 4 сэмпла, чтобы не возиться с большими буферами
const chunk = (...values) => {
  const b = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => b.writeInt16LE(v, i * 2));
  return b;
};

test('пачка пакетов раскладывается по слотам, а не сжимается в один', () => {
  const queues = new Map([['a', Buffer.concat([chunk(10000, 10000, 10000, 10000), chunk(20000, 20000, 20000, 20000), chunk(30000, 30000, 30000, 30000)])]]);
  const heard = [];
  for (let s = 0; s < 3; s++) {
    const pcm = new Int16Array(4);
    fillSlot(pcm, queues, SLOT);
    heard.push(pcm[0]);
  }
  assert.ok(heard[0] > 0 && heard[0] < heard[1] && heard[1] < heard[2], `три разных куска: ${heard}`);
  assert.equal(queues.get('a').length, 0);
});

test('неполный кусок придерживается до следующего слота', () => {
  const queues = new Map([['a', chunk(700)]]);
  const pcm = new Int16Array(4);
  fillSlot(pcm, queues, SLOT);
  assert.equal(pcm[0], 0, 'недостаточно данных — слот пустой');
  assert.equal(queues.get('a').length, 2, 'кусок остался в очереди');
});

test('одновременная речь складывается: каждый со своим уровнем', () => {
  const one = (id, v) => {
    const pcm = new Int16Array(4);
    fillSlot(pcm, new Map([[id, chunk(v, v, v, v)]]), SLOT);
    return pcm[0];
  };
  const a = one('a', 10000);
  const b = one('b', 2340);
  const both = new Int16Array(4);
  fillSlot(both, new Map([
    ['a', chunk(10000, 10000, 10000, 10000)],
    ['b', chunk(2340, 2340, 2340, 2340)],
  ]), SLOT);
  assert.equal(both[0], a + b, 'вместе = сумма каждого по отдельности');
});

test('тихий и громкий звучат на одном уровне', () => {
  const level = (v) => {
    const pcm = new Int16Array(4);
    fillSlot(pcm, new Map([['x', chunk(v, v, v, v)]]), SLOT);
    return pcm[0];
  };
  const loud = level(6000);
  const quiet = level(800);
  assert.ok(Math.abs(loud - quiet) < 100, `громкий ${loud}, тихий ${quiet}`);
});

test('крикун и тихий одновременно — слышны оба', () => {
  const pcm = new Int16Array(4);
  fillSlot(pcm, new Map([
    ['a', chunk(20000, 20000, 20000, 20000)],
    ['b', chunk(800, 800, 800, 800)],
  ]), SLOT);
  const scream = 6000; // 20000 после приглушения крикуна
  assert.ok(pcm[0] > scream + 3000, `тихий не потерялся: ${pcm[0]}`);
});

test('перегрузка не выходит за int16', () => {
  const queues = new Map([
    ['a', chunk(32000, 0, 0, 0)],
    ['b', chunk(32000, 0, 0, 0)],
    ['c', chunk(32000, 0, 0, 0)],
    ['d', chunk(32000, 0, 0, 0)],
  ]);
  const pcm = new Int16Array(4);
  fillSlot(pcm, queues, SLOT);
  assert.equal(pcm[0], 32767);
});

test('громкость человека пишется в слот', () => {
  const levels = new Map();
  const queues = new Map([['a', chunk(1000, 1000, 1000, 1000)]]);
  fillSlot(new Int16Array(4), queues, SLOT, levels);
  assert.ok(Math.abs(levels.get('a') - 1000 / 32768) < 1e-6);
});

test('речь: шум не двигает рот, паузы склеиваются, щелчки отбрасываются', () => {
  const levels = new Float32Array(60);
  for (let i = 0; i < 60; i++) levels[i] = 0.0002; // фоновый шум
  for (let i = 2; i <= 9; i++) levels[i] = 0.004; // фраза
  for (let i = 14; i <= 20; i++) levels[i] = 0.004; // пауза 4 слота — та же фраза
  levels[32] = 0.02; // одиночный щелчок
  levels[35] = 0.0003; // тихий шум, не речь

  assert.deepEqual(speechPeriods(levels), [[0.04, 0.42]]);
});
