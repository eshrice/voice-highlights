// Чистит mimic/: оставляет только голосовые фразы 2–4 секунды,
// удаляет клики, шум и короткие обрывки.
// Запуск: npm run clean-mimic
import { spawn } from 'node:child_process';
import { readdir, unlink } from 'node:fs/promises';
import ffmpegPath from 'ffmpeg-static';
import { preparePhrase } from '../src/phrase.js';

function decode(file) {
  return new Promise((resolve) => {
    const ff = spawn(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-i', file,
      '-f', 's16le', '-ac', '2', '-ar', '48000', 'pipe:1',
    ]);
    const chunks = [];
    ff.stdout.on('data', (d) => chunks.push(d));
    ff.on('error', () => resolve(null));
    ff.on('close', (code) => resolve(code === 0 ? Buffer.concat(chunks) : null));
  });
}

const files = (await readdir('mimic').catch(() => [])).filter((f) => f.endsWith('.ogg'));
let kept = 0;
let removed = 0;
let broken = 0;

for (let i = 0; i < files.length; i++) {
  const file = `mimic/${files[i]}`;
  const pcm = await decode(file);
  if (!pcm) {
    broken++;
    continue;
  }
  if (preparePhrase(pcm, { maxSec: 4 })) {
    kept++;
  } else {
    await unlink(file).catch(() => {});
    removed++;
  }
  if ((i + 1) % 200 === 0) {
    console.log(`проверено ${i + 1}/${files.length}: оставил ${kept}, удалил ${removed}`);
  }
}

// недописанные файлы
for (const f of await readdir('mimic').catch(() => [])) {
  if (f.endsWith('.part')) await unlink(`mimic/${f}`).catch(() => {});
}

console.log(`готово: оставил ${kept}, удалил ${removed}${broken ? `, не прочитал ${broken}` : ''}`);
