// commands/group/stickerpack.js
// Collect group stickers and re-send them as a named pack.
// Fixes vs old file: no static `canvas` import (package was removed, so the
// whole command failed to load -> silent), no static wolfsocket import, no
// top-level file/dir creation, pack metadata in message content (not options).
import fs from 'node:fs';
import path from 'node:path';
import { reply } from '../../lib/publicNet.js';

const DATA_FILE = path.join(process.cwd(), 'collected_stickers.json');
const MAX_COLLECT = 100;
const MAX_PACK = 30;
const active = new Map(); // chatId -> { until, timer }
let collectorSock = null;

function load() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) || {}; } catch { return {}; }
}
function save(data) {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(data)); } catch (e) { console.error('[STICKERPACK] save', e?.message); }
}
const cleanJid = (jid) => {
  if (!jid) return jid;
  const clean = String(jid).split(':')[0];
  return clean.includes('@') ? clean : `${clean}@s.whatsapp.net`;
};

async function downloadSticker(sock, msg) {
  if (typeof sock.downloadMediaMessage === 'function') {
    try { const b = await sock.downloadMediaMessage(msg); if (b?.length) return b; } catch { /* fall through */ }
  }
  const { downloadContentFromMessage } = await import('wolfsocket');
  const stream = await downloadContentFromMessage(msg.message.stickerMessage, 'sticker');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function setupCollector(sock) {
  if (collectorSock === sock || typeof sock.ev?.on !== 'function') return;
  collectorSock = sock;
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages || []) {
      try {
        const chatId = msg?.key?.remoteJid;
        if (!chatId?.endsWith('@g.us') || msg.key.fromMe) continue;
        if (!active.has(chatId) || !msg.message?.stickerMessage) continue;
        const data = load();
        data[chatId] = data[chatId] || [];
        if (data[chatId].length >= MAX_COLLECT) continue;
        const id = msg.message.stickerMessage.fileSha256
          ? Buffer.from(msg.message.stickerMessage.fileSha256).toString('base64')
          : msg.key.id;
        if (data[chatId].some((s) => s.id === id)) continue;
        const buffer = await downloadSticker(sock, msg);
        if (!buffer?.length) continue;
        data[chatId].push({ id, sticker: buffer.toString('base64'), at: Date.now() });
        save(data);
      } catch (e) { console.error('[STICKERPACK] collect', e?.message); }
    }
  });
}

const HELP = '┌─⧭⊷ 📦 *STICKER PACK CREATOR*\n│\n├◆ *stickerpack collect [seconds]*\n│  └⊷ Start collecting stickers\n├◆ *stickerpack stop*\n│  └⊷ Stop collecting\n├◆ *stickerpack create [name]*\n│  └⊷ Send collected stickers as a pack\n├◆ *stickerpack stats*\n├◆ *stickerpack clear*\n└─⧭⊷\n> *Powered by Wish-Bot*';

export default {
  name: 'stickerpack', alias: ['stickerpacks', 'pack'], aliases: ['stickerpacks', 'pack'],
  description: 'Create and send a WhatsApp sticker pack from collected stickers',
  category: 'group', usage: 'stickerpack <collect|stop|create|stats|clear>',
  async execute(sock, m, args, from) {
    const chatId = m?.key?.remoteJid;
    if (!chatId?.endsWith('@g.us')) return reply(sock, m, from, '❌ This command can only be used in groups.');
    setupCollector(sock);
    const sub = String(args?.[0] || 'help').toLowerCase();
    const data = load();
    const collected = data[chatId] || [];

    if (sub === 'help' || sub === 'list' || sub === 'info') {
      return reply(sock, m, from, sub === 'help' ? HELP : `📦 Collected here: *${collected.length}* sticker(s).\n\n${HELP}`);
    }
    if (sub === 'stats') {
      return reply(sock, m, from, `📊 *Sticker Pack Stats*\n\n🎭 Collected: ${collected.length}/${MAX_COLLECT}\n⏰ Collecting now: ${active.has(chatId) ? 'Yes' : 'No'}\n📦 Max per pack: ${MAX_PACK}`);
    }

    // Managing commands: group admins (or the bot owner sending fromMe) only.
    let isAdmin = !!m.key.fromMe;
    if (!isAdmin) {
      try {
        const meta = await sock.groupMetadata(chatId);
        const sender = cleanJid(m.key.participant || m.key.remoteJid);
        const p = (meta.participants || []).find((x) => cleanJid(x.id) === sender);
        isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin';
      } catch { return reply(sock, m, from, '❌ Could not verify group admins right now. Please try again.'); }
    }
    if (!isAdmin) return reply(sock, m, from, '❌ Only group admins can manage sticker packs!');

    if (sub === 'collect') {
      if (active.has(chatId)) return reply(sock, m, from, '⚠️ *Already Collecting!*\n\nUse *stickerpack stop* to stop, then *stickerpack create [name]*.');
      const seconds = Math.min(Math.max(parseInt(args?.[1], 10) || 120, 10), 600);
      const timer = setTimeout(() => active.delete(chatId), seconds * 1000);
      if (timer.unref) timer.unref();
      active.set(chatId, { until: Date.now() + seconds * 1000, timer });
      return reply(sock, m, from, `📥 *Sticker Collection Started!*\n\nSend stickers now — collecting for *${seconds} seconds*.\n📊 Already collected: ${collected.length}\n\nThen use *stickerpack create [name]*.`);
    }
    if (sub === 'stop') {
      const entry = active.get(chatId);
      if (!entry) return reply(sock, m, from, '⚠️ *No Active Collection*\n\nUse *stickerpack collect* to start one.');
      clearTimeout(entry.timer); active.delete(chatId);
      return reply(sock, m, from, `🛑 *Collection Stopped!*\n\n🎭 Total stickers collected: ${collected.length}\n\nUse *stickerpack create [name]* to send the pack.`);
    }
    if (sub === 'clear') {
      delete data[chatId]; save(data);
      return reply(sock, m, from, `🧹 *Cleared ${collected.length} collected sticker(s).*`);
    }
    if (sub === 'create') {
      if (active.has(chatId)) return reply(sock, m, from, '⚠️ *Collection in Progress*\n\nUse *stickerpack stop* first.');
      if (!collected.length) return reply(sock, m, from, '❌ No stickers collected yet!\n\nUse *stickerpack collect* first, send some stickers, then *stickerpack create [name]*.');
      const packName = (args || []).slice(1).join(' ').trim().slice(0, 60) || 'Wish-Bot Pack';
      const batch = collected.slice(0, MAX_PACK);
      let sent = 0;
      for (const s of batch) {
        try {
          await sock.sendMessage(chatId, {
            sticker: Buffer.from(s.sticker, 'base64'),
            packname: packName, author: 'Wish-Bot',
          });
          sent++;
          await new Promise((r) => setTimeout(r, 600));
        } catch (e) { console.error('[STICKERPACK] send', e?.message); }
      }
      if (!sent) return reply(sock, m, from, '❌ Could not send the sticker pack. Please try again later.');
      return reply(sock, m, from, `✅ *Sticker Pack Sent: ${packName}*\n\n🎭 ${sent}/${batch.length} sticker(s) sent. Tap a sticker → Add to favourites / pack to save it.`);
    }
    return reply(sock, m, from, HELP);
  },
};
