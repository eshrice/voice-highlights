import { Client, GatewayIntentBits, ApplicationCommandOptionType } from 'discord.js';
import {
  joinVoiceChannel, EndBehaviorType, VoiceConnectionStatus, entersState,
  createAudioPlayer, createAudioResource, AudioPlayerStatus, StreamType,
} from '@discordjs/voice';
import prism from 'prism-media';
import ffmpegPath from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { ScreamDetector, shouldCut } from './detector.js';
import { pcmSeconds, preparePhrase, pickWeighted } from './phrase.js';
import { characterFor } from './characters.js';
import { fillSlot, speechPeriods } from './mixer.js';
import { renderClip } from './video.js';
import { askSettings } from './setup.js';

const RATE = 48_000;
const FRAME = 960; // 20 мс звука
const CH = 2;
const SLOT_BYTES = FRAME * CH * 2;
const PER_SEC = 50;

const num = (name, def) => Number(process.env[name] ?? def);

const cfg = {
  token: process.env.DISCORD_TOKEN,
  voiceChannel: process.env.VOICE_CHANNEL_ID,
  pre: num('CLIP_PRE_SEC', 5),
  post: num('CLIP_POST_SEC', 3),
  maxPost: num('CLIP_MAX_POST_SEC', 12),
  quietMs: num('CLIP_QUIET_MS', 1500),
  cooldown: num('CLIP_COOLDOWN_SEC', 20),
  threshold: num('SCREAM_THRESHOLD', 0.07),
  minMs: num('SCREAM_MIN_MS', 400),
  clips: process.env.CLIPS_ENABLED !== '0',
};

// мимик: иногда бот повторяет чью-то фразу из канала
const mimic = {
  on: process.env.MIMIC_ENABLED === '1',
  minMs: num('MIMIC_MIN_MIN', 2) * 60_000,
  maxMs: num('MIMIC_MAX_MIN', 3) * 60_000,
  maxSec: 4,
  pitch: num('MIMIC_PITCH', 1), // 1 = как в оригинале
  spread: num('MIMIC_PITCH_SPREAD', 0.2), // ± к тону; 0 = всегда одинаково
};

// сколько секунд реакции записываем после фразы мимика
const MIMIC_REACTION_SEC = 5;

const debug = process.env.DEBUG === '1';

if (!cfg.token || !cfg.voiceChannel) {
  console.error('Заполни .env: нужны DISCORD_TOKEN и VOICE_CHANNEL_ID');
  process.exit(1);
}

// меню при запуске: Enter на любой вопрос = стандартный режим из .env
const menu = await askSettings({
  clips: cfg.clips,
  mimic: mimic.on,
  pitch: mimic.pitch,
  spread: mimic.spread,
  minMin: mimic.minMs / 60_000,
  maxMin: mimic.maxMs / 60_000,
});
cfg.clips = menu.clips;
mimic.on = menu.mimic;
mimic.pitch = Math.min(2, Math.max(0.5, menu.pitch));
mimic.spread = Math.min(1, Math.max(0, menu.spread));
mimic.minMs = Math.max(1000, menu.minMin * 60_000);
mimic.maxMs = Math.max(mimic.minMs, menu.maxMin * 60_000);

const detector = new ScreamDetector({
  threshold: cfg.threshold,
  minMs: cfg.minMs,
  cooldownMs: cfg.cooldown * 1000,
});

// Кольцевой буфер всего канала: 20-мс слоты, в них миксуется звук всех участников.
const keep = Math.ceil((cfg.pre + cfg.maxPost) * PER_SEC) + PER_SEC;
const ring = [];
const newSlot = () => ({ pcm: new Int16Array(FRAME * CH), levels: new Map(), rms: 0, checked: false });
ring.push(newSlot());

// Очередь декодированного звука на человека. Раскладываем в таймлайн по 20 мс,
// а не по времени прихода: иначе при подвисаниях Node пачка пакетов сжимается в один слот.
const queues = new Map();

const started = performance.now();
let created = 1;
setInterval(() => {
  if (!cfg.clips) return; // клипы выключены — кольцевой буфер не нужен
  const want = Math.floor((performance.now() - started) / 20) + 1;
  for (; created < want; created++) {
    const slot = newSlot();
    fillSlot(slot.pcm, queues, SLOT_BYTES, slot.levels);
    ring.push(slot);
  }
  while (ring.length > keep) ring.shift();

  for (const slot of ring) {
    if (slot.checked || slot === ring.at(-1)) continue;
    slot.checked = true;
    let sum = 0;
    for (let i = 0; i < slot.pcm.length; i++) sum += slot.pcm[i] * slot.pcm[i];
    slot.rms = Math.sqrt(sum / slot.pcm.length) / 32768;
    if (slot.rms > cfg.threshold) lastLoudAt = performance.now();
    peak = Math.max(peak, slot.rms);
    // пока пишем реакцию на фразу, обычный клип по крику не начинаем
    if (detector.push(slot.rms, performance.now()) && !mimicClipUntil) {
      console.log('[clip] триггер, громкость', slot.rms.toFixed(3));
      if (!pendingAt) {
        pendingAt = performance.now();
        lastLoudAt = pendingAt;
      }
    }
  }

  // хвост клипа тянем, пока громко, — чтобы не обрывать самое интересное
  if (pendingAt && !saving) {
    const now = performance.now();
    if (shouldCut({
      sinceTriggerMs: now - pendingAt,
      sinceLoudMs: now - lastLoudAt,
      minPostMs: cfg.post * 1000,
      maxPostMs: cfg.maxPost * 1000,
      quietMs: cfg.quietMs,
    })) {
      const post = (now - pendingAt) / 1000;
      pendingAt = 0;
      capture(post);
    }
  }
  if (debug && performance.now() - lastPeakLog > 5000) {
    const vc = client.channels.cache.get(cfg.voiceChannel);
    const who = vc ? vc.members.map((m) => m.user.username).join(', ') || 'никого' : '?';
    console.log(`[rms] пик ${peak.toFixed(3)}, фон ${detector.floor.toFixed(3)}, в канале: ${who}`);
    console.log(`[pkt] ${rxPackets} шт, ср. ${rxPackets ? Math.round(rxBytes / rxPackets) : 0} Б, амплитуда ${rxPeak}`);
    peak = 0;
    lastPeakLog = performance.now();
    rxPackets = 0;
    rxBytes = 0;
    rxPeak = 0;
  }
}, 20);

let peak = 0;
let lastPeakLog = performance.now();
let rxPackets = 0;
let rxBytes = 0;
let rxPeak = 0;

let saving = false;
let pendingAt = 0;
let lastLoudAt = performance.now();
let mimicClipUntil = 0;

async function capture(postSec = cfg.post, bot = null) {
  if (!cfg.clips || saving) return;
  saving = true;
  try {
    const slots = ring.slice(-Math.min(Math.round((cfg.pre + postSec) * PER_SEC), ring.length));
    const pcm = Buffer.allocUnsafe(slots.length * SLOT_BYTES);
    slots.forEach((slot, i) => {
      Buffer.from(slot.pcm.buffer, slot.pcm.byteOffset, SLOT_BYTES).copy(pcm, i * SLOT_BYTES);
    });

    const dur = slots.length / PER_SEC;

    // кто реально говорил — по громкости звука, а не по индикатору Discord
    const levels = new Map();
    slots.forEach((slot, i) => {
      for (const [userId, v] of slot.levels) {
        let arr = levels.get(userId);
        if (!arr) levels.set(userId, (arr = new Float32Array(slots.length)));
        arr[i] = v;
      }
    });

    const speakers = [];
    for (const [userId, arr] of levels) {
      const periods = speechPeriods(arr);
      if (!periods.length) continue;
      const user = await client.users.fetch(userId).catch(() => null);
      speakers.push({
        name: user?.username ?? userId,
        char: characterFor(userId),
        periods,
        levels: arr,
      });
    }

    // молчащих тоже сажаем на диван: кто-то спит, кто-то скучает
    const vc = client.channels.cache.get(cfg.voiceChannel);
    if (vc) {
      for (const member of vc.members.values()) {
        if (speakers.length >= 6) break;
        if (member.user.bot || levels.has(member.id)) continue;
        speakers.push({
          name: member.user.username,
          char: characterFor(member.id),
          periods: [],
          levels: null,
        });
      }
    }

    await mkdir('clips', { recursive: true });
    const file = `clips/${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`;
    await renderClip({ pcm, file, speakers, dur, bot });

    console.log('[clip]', bot ? 'реакция на фразу,' : '', file, `${dur.toFixed(1)}с,`,
      `${speakers.length} в кадре:`, speakers.map((s) => s.name).join(', '));
  } catch (err) {
    console.error('[clip]', err.message);
  } finally {
    saving = false;
  }
}

function encodeOgg(pcm, file) {
  return new Promise((resolve, reject) => {
    // микрофоны у людей тихие — поднимаем клип до слышимого уровня
    let peak = 1;
    for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
    const gain = Math.min(24, 20 * Math.log10(16_384 / peak));
    const args = [
      '-hide_banner', '-loglevel', 'error',
      '-f', 's16le', '-ar', String(RATE), '-ac', String(CH), '-i', 'pipe:0',
    ];
    if (gain > 1) args.push('-af', `volume=${gain.toFixed(1)}dB`);
    args.push('-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg', '-y', file);

    const ff = spawn(ffmpegPath, args);
    ff.on('error', reject);
    ff.on('close', (code) => (code ? reject(new Error(`ffmpeg код ${code}`)) : resolve()));
    ff.stdin.on('error', () => {});
    ff.stdin.end(pcm);
  });
}

function decodePcm(file) {
  return new Promise((resolve, reject) => {
    const ff = spawn(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-i', file,
      '-f', 's16le', '-ar', String(RATE), '-ac', String(CH), 'pipe:1',
    ]);
    const chunks = [];
    ff.stdout.on('data', (c) => chunks.push(c));
    ff.on('error', reject);
    ff.on('close', (code) => (code ? reject(new Error(`ffmpeg код ${code}`)) : resolve(Buffer.concat(chunks))));
  });
}

/** пишет клип-реакцию: фраза бота в начале, дальше как отвечают люди */
async function recordMimicClip(botPcm, phraseSec) {
  const total = phraseSec + MIMIC_REACTION_SEC;
  mimicClipUntil = performance.now() + total * 1000;
  pendingAt = 0;
  try {
    await new Promise((resolve) => setTimeout(resolve, total * 1000));
    await capture(total, { pcm: botPcm, at: cfg.pre, dur: phraseSec });
  } finally {
    mimicClipUntil = 0;
  }
}

const subs = new Map();
const recording = new Map(); // userId -> то, что сказано прямо сейчас

function listen(connection) {
  const { speaking } = connection.receiver;
  const onStart = (userId) => {
    recording.set(userId, { chunks: [], len: 0 });
    if (debug) console.log('[rx] говорит', userId);
    if (subs.has(userId)) return;
    const opus = connection.receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.Manual },
    });
    const decoder = new prism.opus.Decoder({ rate: RATE, channels: CH, frameSize: FRAME });
    let firstChunk = true;
    // битый поток не должен навсегда оставить человека без звука:
    // забываем подписку, чтобы на следующей фразе создать её заново
    const drop = () => {
      if (subs.get(userId) === opus) subs.delete(userId);
      opus.destroy();
      decoder.destroy();
    };
    opus.on('error', (err) => {
      console.error('[rx] поток', err.message);
      drop();
    });
    decoder.on('error', (err) => {
      console.error('[rx] декодер', err.message);
      drop();
    });
    opus.on('data', (pkt) => {
      rxPackets++;
      rxBytes += pkt.length;
    });
    decoder.on('data', (chunk) => {
      if (firstChunk) {
        firstChunk = false;
        if (debug) console.log('[rx] звук', userId, chunk.length, 'байт');
      }
      for (let i = 0; i < chunk.length; i += 2) {
        const v = Math.abs(chunk.readInt16LE(i));
        if (v > rxPeak) rxPeak = v;
      }
      const pending = queues.get(userId) ?? Buffer.alloc(0);
      let next = Buffer.concat([pending, chunk]);
      const cap = 2 * RATE * CH * 2; // 2 секунды отставания максимум
      if (next.length > cap) next = next.subarray(next.length - cap);
      queues.set(userId, next);
      const rec = recording.get(userId);
      if (rec) {
        if (rec.len < mimic.maxSec * RATE * CH * 2) rec.chunks.push(Buffer.from(chunk));
        rec.len += chunk.length; // режем только короткие фразы, монолог отбрасываем целиком
      }
    });
    opus.pipe(decoder);
    subs.set(userId, opus);
  };

  const onEnd = (userId) => {
    const rec = recording.get(userId);
    recording.delete(userId);
    if (!rec || pcmSeconds(rec.len) > mimic.maxSec) return; // монолог не сохраняем
    // отбрасываем клики, шум и всё короче двух секунд
    const pcm = preparePhrase(Buffer.concat(rec.chunks), { maxSec: mimic.maxSec });
    if (!pcm) return;
    const file = `mimic/${userId}-${Date.now()}.ogg`;
    const tmp = `${file}.part`;
    mkdir('mimic', { recursive: true })
      .then(() => encodeOgg(pcm, tmp))
      .then(() => rename(tmp, file))
      .then(() => {
        const who = client.users.cache.get(userId)?.username ?? userId;
        console.log('[mimic] записал', who, `${pcmSeconds(pcm.length).toFixed(1)}с ->`, file);
      })
      .catch((err) => {
        console.error('[mimic] не сохранил фразу:', err.message);
        return unlink(tmp).catch(() => {});
      });
  };

  speaking.on('start', onStart);
  speaking.on('end', onEnd);

  // при переподключении подписки старые, а люди те же: иначе говорившие раньше
  // остаются без звука до перезапуска бота
  connection.on(VoiceConnectionStatus.Destroyed, () => {
    subs.clear();
    recording.clear();
    queues.clear();
  });

  connection.once(VoiceConnectionStatus.Destroyed, () => {
    speaking.off('start', onStart);
    speaking.off('end', onEnd);
    for (const stream of subs.values()) stream.destroy();
    subs.clear();
    recording.clear();
    if (player) player.stop();
    player = null;
  });
}

let player;

// сколько раз чьи фразы уже звучали: кто реже звучал — того берём чаще.
// лежит рядом с фразами, чтобы честность не сбрасывалась при перезапуске
let plays = {};
try {
  plays = JSON.parse(await readFile('mimic/plays.json', 'utf8'));
} catch {}

// подчищаем временные файлы прошлых запусков
for (const f of await readdir('mimic').catch(() => [])) {
  if (f.startsWith('.pitch-')) unlink(`mimic/${f}`).catch(() => {});
}

function savePlays() {
  writeFile('mimic/plays.json', JSON.stringify(plays)).catch(() => {});
}

/** сдвигает тон фразы, сохраняя длительность */
function pitchShift(file, ratio) {
  const out = `mimic/.pitch-${Date.now()}`;
  return new Promise((resolve, reject) => {
    const ff = spawn(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-i', file,
      '-af', `asetrate=${Math.round(RATE * ratio)},aresample=${RATE},atempo=${(1 / ratio).toFixed(4)}`,
      '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg', '-y', out,
    ]);
    ff.on('error', reject);
    ff.on('close', (code) => (code ? reject(new Error(`ffmpeg код ${code}`)) : resolve(out)));
  });
}

async function mimicSay(onlyUserId = null) {
  if (!mimic.on) return 'мимик выключен';
  if (!player || player.state.status !== AudioPlayerStatus.Idle) return 'плеер занят';
  const channel = await client.channels.fetch(cfg.voiceChannel);
  if (channel.members.filter((m) => !m.user.bot).size < 1) return 'в канале никого';

  const files = await readdir('mimic').catch(() => []);
  const oggs = files.filter((f) => f.endsWith('.ogg') && (!onlyUserId || f.startsWith(`${onlyUserId}-`)));
  if (!oggs.length) return onlyUserId ? 'у него нет записей' : 'нет фраз в mimic/';
  // кто реже звучал — того и берём чаще
  const name = pickWeighted(oggs, (f) => 1 / ((plays[f.split('-')[0]] ?? 0) + 1));
  const userId = name.split('-')[0];
  const file = `mimic/${name}`;

  // тон = база ± разброс; 1 и 0 — играем запись как есть, без перекодирования
  const ratio = mimic.pitch + (Math.random() * 2 - 1) * mimic.spread;

  let playFile = file;
  if (Math.abs(ratio - 1) > 0.01) {
    try {
      playFile = await pitchShift(file, ratio);
    } catch (err) {
      console.error('[mimic] не сменил тон:', err.message);
    }
  }

  // звук фразы нужен для клипа-реакции: бот не слышит сам себя в войсе
  const botPcm = cfg.clips ? await decodePcm(playFile).catch((err) => {
    console.error('[mimic] не декодировал фразу для клипа:', err.message);
    return null;
  }) : null;

  const resource = createAudioResource(playFile, { inputType: StreamType.OggOpus, inlineVolume: true });
  resource.volume?.setVolume(0.5);
  player.play(resource);
  if (botPcm?.length) {
    recordMimicClip(botPcm, botPcm.length / (RATE * CH * 2))
      .catch((err) => console.error('[clip]', err.message));
  }
  if (playFile !== file) {
    const cleanup = () => unlink(playFile).catch(() => {});
    player.once(AudioPlayerStatus.Idle, cleanup);
    player.once('error', cleanup);
  }
  plays[userId] = (plays[userId] ?? 0) + 1;
  savePlays();
  console.log('[mimic]', name, Math.abs(ratio - 1) > 0.01 ? `${ratio < 1 ? 'ниже' : 'выше'} ${ratio.toFixed(2)}` : 'как есть');
  return null;
}

let nextMimicAt = 0;
let lineLen = 0;

const stamp = () => new Date().toLocaleTimeString('ru-RU', { hour12: false });

// таймер обновляем в одной строке; перед обычными логами её стираем
const baseLog = console.log.bind(console);
const baseError = console.error.bind(console);
function clearCountdown() {
  if (!lineLen) return;
  process.stdout.write(`\r${' '.repeat(lineLen)}\r`);
  lineLen = 0;
}
console.log = (...args) => {
  clearCountdown();
  baseLog(`[${stamp()}]`, ...args);
};
console.error = (...args) => {
  clearCountdown();
  baseError(`[${stamp()}]`, ...args);
};

function showCountdown(text) {
  process.stdout.write(`\r${text}${' '.repeat(Math.max(0, lineLen - text.length))}`);
  lineLen = text.length;
}

let mimicTimer = 0;

function scheduleMimic() {
  clearTimeout(mimicTimer);
  const delay = mimic.minMs + Math.random() * (mimic.maxMs - mimic.minMs);
  nextMimicAt = Date.now() + delay;
  console.log(`[mimic] следующий звук через ${Math.round(delay / 1000)} сек`);
  mimicTimer = setTimeout(() => {
    nextMimicAt = 0;
    mimicSay().catch((err) => console.error('[mimic]', err.message));
    scheduleMimic();
  }, delay);
}

// каждую секунду обновляем остаток в той же строке
setInterval(() => {
  if (!nextMimicAt) return;
  const left = Math.max(0, Math.ceil((nextMimicAt - Date.now()) / 1000));
  showCountdown(`[mimic] до звука ${left} сек`);
}, 1000);

let connection;
async function join() {
  if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) return;
  const channel = await client.channels.fetch(cfg.voiceChannel);
  connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfMute: !mimic.on,
    selfDeaf: false,
  });

  player = createAudioPlayer();
  connection.subscribe(player);

  if (debug) {
    connection.on('stateChange', (from, to) => console.log('[voice]', from.status, '->', to.status));
  }

  // сеть рвётся — не падаем всем процессом, а переподключаемся
  connection.on('error', (err) => {
    console.error('[voice]', err.message);
    if (connection.state.status === VoiceConnectionStatus.Destroyed) return;
    connection.destroy();
    setTimeout(startJoin, 5_000);
  });

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      connection.destroy();
      setTimeout(startJoin, 5_000);
    }
  });

  listen(connection);
}

// канал могли удалить/закрыть права — не умираем, пробуем снова
function startJoin() {
  join().catch((err) => {
    console.error('[join]', err.message, '— повтор через 30 с');
    setTimeout(startJoin, 30_000);
  });
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once('clientReady', () => {
  console.log(`[bot] ${client.user.tag} слушает канал ${cfg.voiceChannel}`);
  console.log(cfg.clips ? '[clip] запись включена' : '[clip] запись выключена');
  if (mimic.on) {
    console.log(`[mimic] включён, тон ${mimic.pitch} ±${mimic.spread}`);
    scheduleMimic();
  } else {
    console.log('[mimic] выключен');
  }
  if (process.env.TEST_CLIP === '1') setTimeout(capture, 10_000);
  startJoin();

  // команда, чтобы дёрнуть мимика руками
  const channel = client.channels.cache.get(cfg.voiceChannel);
  const commands = channel?.guild ? channel.guild.commands : client.application.commands;
  commands.set([{
    name: 'mimic',
    description: 'Сказать случайную фразу из памяти',
    options: [{
      name: 'кто',
      description: 'кого пародировать (без выбора — случайный человек)',
      type: ApplicationCommandOptionType.User,
      required: false,
    }],
  }]).catch((err) => console.error('[mimic] команда:', err.message));
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'mimic') return;
  try {
    await interaction.deferReply();
    const who = interaction.options.getUser('кто');
    const why = await mimicSay(who?.id ?? null);
    // если сказал — начинаем кд заново, чтобы не прилетело два подряд
    if (!why) scheduleMimic();
    await interaction.editReply(why ?? 'сказал');
  } catch (err) {
    console.error('[mimic]', err.message);
    const text = `не вышло: ${err.message}`;
    if (interaction.deferred || interaction.replied) interaction.editReply(text).catch(() => {});
    else interaction.reply(text).catch(() => {});
  }
});

client.on('error', (err) => console.error('[client]', err.message));

client.login(cfg.token);
