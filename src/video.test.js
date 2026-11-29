import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderClip } from './video.js';

test('рендер клипа: мультяшные персонажи + аудио в mp4', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-'));
  try {
    const pcm = Buffer.alloc(48_000 * 4); // 1 сек стерео
    for (let i = 0; i < 48_000; i++) {
      const v = Math.round(Math.sin((i / 48000) * 2 * Math.PI * 220) * 8000);
      pcm.writeInt16LE(v, i * 4);
      pcm.writeInt16LE(v, i * 4 + 2);
    }

    const out = join(dir, 'clip.mp4');
    await renderClip({
      pcm,
      file: out,
      dur: 1,
      speakers: [
        { name: 'тест', char: 0, periods: [[0.2, 0.9]] },
        { name: 'второй', char: 6, periods: [[0.4, 0.8]] },
      ],
    });

    const size = readFileSync(out).length;
    assert.ok(size > 5000, `mp4 создан (${size} байт)`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
