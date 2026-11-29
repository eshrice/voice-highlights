import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { askSettings, parseRange } from './setup.js';

test('интервал: диапазон, одно число, мусор', () => {
  assert.deepEqual(parseRange('2.3-5', 1, 2), [2.3, 5]);
  assert.deepEqual(parseRange('5 - 2,3', 1, 2), [2.3, 5]); // обратный порядок и запятая
  assert.deepEqual(parseRange('10', 1, 2), [10, 10]);
  assert.deepEqual(parseRange('', 1, 2), [1, 2]); // Enter — как было
  assert.deepEqual(parseRange('abc', 1, 2), [1, 2]);
});

const DEFAULTS = { clips: true, mimic: true, pitch: 1, spread: 0.2, minMin: 2.3, maxMin: 5 };

/** прогон меню с ответами вместо клавиатуры: по строке на вопрос */
async function menu(answers) {
  const input = new PassThrough();
  input.isTTY = true;
  const output = new PassThrough();
  const done = askSettings(DEFAULTS, { input, output });
  for (const a of answers) {
    await new Promise((r) => setImmediate(r)); // даём readline задать вопрос
    input.write(`${a}\n`);
  }
  await new Promise((r) => setImmediate(r));
  input.end();
  return done;
}

test('меню: ответы применяются', async () => {
  assert.deepEqual(await menu(['n', 'y', '0.8', '0.1', '3-4']),
    { clips: false, mimic: true, pitch: 0.8, spread: 0.1, minMin: 3, maxMin: 4 });
});

test('меню: Enter везде = стандартный режим', async () => {
  assert.deepEqual(await menu(['', '', '', '', '']), DEFAULTS);
});

test('меню: мусор и крайние значения не ломают', async () => {
  assert.deepEqual(await menu(['x', 'да', '9', '-5', '0']),
    { clips: false, mimic: true, pitch: 2, spread: 0, minMin: 0, maxMin: 0 });
});

test('меню: мимик выключен — про тон и интервал не спрашивает', async () => {
  assert.deepEqual(await menu(['y', 'n']), { ...DEFAULTS, mimic: false });
});
