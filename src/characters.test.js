import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { characterFor } from './characters.js';

test('characters.json: пин подхватывается, правки и битый JSON не ломают', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chars-'));
  const cwd = process.cwd();
  const bump = (sec) => utimesSync('characters.json', new Date(), new Date(Date.now() + sec * 1000));
  try {
    process.chdir(dir);
    writeFileSync('characters.json', JSON.stringify({ 42: 3 }));
    assert.equal(characterFor('42'), 2);

    writeFileSync('characters.json', JSON.stringify({ 42: 5 }));
    bump(2);
    assert.equal(characterFor('42'), 4);

    writeFileSync('characters.json', '{ сломано');
    bump(4);
    assert.ok(characterFor('42') >= 0); // не падает и уходит на хэш
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});
