import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';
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

    // проверяем не только что файл есть, но и что внутри 1 секунда h264 + звук
    const probe = spawnSync(ffmpegPath, ['-hide_banner', '-i', out], { encoding: 'utf8' });
    const info = probe.stderr || '';
    assert.match(info, /Duration: 00:00:01\./, `длительность не 1 сек:\n${info}`);
    assert.match(info, /Video: h264/);
    assert.match(info, /Audio: aac/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('клип с фразой бота: его голос слышен на своём месте', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-bot-'));
  try {
    const pcm = Buffer.alloc(48_000 * 4); // 1 сек тишины в канале
    const botPcm = Buffer.alloc(24_000 * 4); // 0.5 сек фразы
    for (let i = 0; i < 24_000; i++) {
      const v = Math.round(Math.sin((i / 48000) * 2 * Math.PI * 440) * 12_000);
      botPcm.writeInt16LE(v, i * 4);
      botPcm.writeInt16LE(v, i * 4 + 2);
    }

    const out = join(dir, 'bot.mp4');
    await renderClip({
      pcm,
      file: out,
      dur: 1,
      speakers: [{ name: 'тест', char: 0, periods: [[0.1, 0.9]] }],
      bot: { pcm: botPcm, at: 0.25, dur: 0.5 },
    });

    const raw = spawnSync(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-i', out,
      '-f', 's16le', '-ar', '48000', '-ac', '2', 'pipe:1',
    ], { maxBuffer: 1 << 24 }).stdout;
    const rms = (from, to) => {
      let sum = 0;
      let n = 0;
      for (let i = Math.floor(from * 192_000); i < Math.floor(to * 192_000); i += 2) {
        const v = raw.readInt16LE(i);
        sum += v * v;
        n++;
      }
      return Math.sqrt(sum / n) / 32768;
    };
    const before = rms(0, 0.2);
    const during = rms(0.3, 0.7);
    const after = rms(0.8, 1);
    assert.ok(during > before * 5, `до фразы тихо (${before}), во время громко (${during})`);
    assert.ok(during > after * 5, `после фразы тихо (${after}), во время громко (${during})`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
