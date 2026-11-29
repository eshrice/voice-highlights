// Отправляет локальное видео в текстовый канал от лица бота.
// node --env-file=.env tools/send-video.mjs <файл> <сервер> <канал> [подпись]
import { Client, GatewayIntentBits } from 'discord.js';
import { readFile, stat } from 'node:fs/promises';

const [file, guildName, channelName, caption] = process.argv.slice(2);
if (!file || !guildName || !channelName) {
  console.error('usage: node tools/send-video.mjs <файл> <сервер> <канал> [подпись]');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(process.env.DISCORD_TOKEN);
await client.application.fetch();

const norm = (s) => s.trim().toLowerCase().replace(/ё/g, 'е');
const guild = client.guilds.cache.find((g) => norm(g.name) === norm(guildName))
  ?? client.guilds.cache.find((g) => norm(g.name).includes(norm(guildName)));
if (!guild) throw new Error(`сервер "${guildName}" не найден: ${client.guilds.cache.map((g) => g.name).join(', ')}`);

const channels = await guild.channels.fetch();
const channel = channels.find((c) => c?.type === 0 && norm(c.name) === norm(channelName))
  ?? channels.find((c) => c?.isTextBased() && norm(c.name).includes(norm(channelName)));
if (!channel) throw new Error(`канал "${channelName}" не найден`);

const { size } = await stat(file);
const limit = [10, 25, 50, 100][guild.premiumTier] * 1024 * 1024;
console.log(`[send] ${guild.name} → #${channel.name}, файл ${(size / 1048576).toFixed(1)} МБ, лимит ${limit / 1048576} МБ`);
if (size > limit) throw new Error('файл больше лимита сервера — сожми или подними буст');

const msg = await channel.send({
  content: caption || undefined,
  files: [{ attachment: await readFile(file), name: file.split(/[\\/]/).pop() }],
});
console.log('[send] ok', msg.url);
await client.destroy();
