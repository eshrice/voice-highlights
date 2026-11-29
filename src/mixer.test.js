import test from 'node:test';
import assert from 'node:assert/strict';
import { fillSlot, gateQuiet, speechPeriods } from './mixer.js';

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
  assert.deepEqual(heard, [10000, 20000, 30000]);
  assert.equal(queues.get('a').length, 0);
});

test('неполный кусок придерживается до следующего слота', () => {
  const queues = new Map([['a', chunk(700)]]);
  const pcm = new Int16Array(4);
  fillSlot(pcm, queues, SLOT);
  assert.equal(pcm[0], 0, 'недостаточно данных — слот пустой');
  assert.equal(queues.get('a').length, 2, 'кусок остался в очереди');
});

test('звук нескольких людей складывается', () => {
  const queues = new Map([
    ['a', chunk(10000, 10000, 10000, 10000)],
    ['b', chunk(2340, 2340, 2340, 2340)],
  ]);
  const pcm = new Int16Array(4);
  fillSlot(pcm, queues, SLOT);
  assert.equal(pcm[0], 12340);
});

test('тихий микрофон подтягиваем, громкий не трогаем', () => {
  const loud = new Map([['a', chunk(6000, 6000, 6000, 6000)]]);
  const p1 = new Int16Array(4);
  fillSlot(p1, loud, SLOT);
  assert.equal(p1[0], 6000, 'громкого не трогаем');

  const quiet = new Map([['b', chunk(300, 300, 300, 300)]]);
  const p2 = new Int16Array(4);
  fillSlot(p2, quiet, SLOT);
  assert.ok(p2[0] > 1200, `тихого подтянуло (${p2[0]})`);
});

test('перегрузка не выходит за int16', () => {
  const queues = new Map([
    ['a', chunk(32000, 0, 0, 0)],
    ['b', chunk(32000, 0, 0, 0)],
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

test('гейт гасит тишину, но не съедает начало слова', () => {
  const frame = 8; // 4 сэмпла
  const pcm = Buffer.alloc(frame * 4);
  const write = (f, v) => {
    for (let i = 0; i < 4; i++) pcm.writeInt16LE(v, f * frame + i * 2);
  };
  write(0, 10);
  write(1, 10);
  write(2, 5000);
  write(3, 10);

  gateQuiet(pcm, { frameBytes: frame });
  assert.equal(pcm.readInt16LE(0), 0, 'шум до речи убран');
  assert.equal(pcm.readInt16LE(2 * frame), 5000, 'громкий кадр не тронут');
  assert.equal(pcm.readInt16LE(3 * frame), 7, 'после речи плавно закрывается');
});
