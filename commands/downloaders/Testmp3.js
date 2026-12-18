import { execSync } from 'child_process';
import { statfsSync, writeFileSync, readFileSync, unlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import axios from 'axios';
import { getBotName } from '../../lib/botname.js';
import { getOwnerName } from '../../lib/menuHelper.js';
import { wolfResolveMp3, wolfDownloadMp3 } from '../../lib/wolfApi.js';

function freeDiskMB() { try { const s = statfsSync(tmpdir()); return Math.floor((s.bavail * s.bsize) / (1024 * 1024)); } catch { return -1; } }

function checkFfmpeg() {
  try {
    const out = execSync('ffmpeg -version', { timeout: 5000, stdio: 'pipe' }).toString();
    return { ok: true, version: out.split('\n')[0] };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function toOggOpus(mp3Buffer) {
  const inPath  = join(tmpdir(), `test_in_${Date.now()}.mp3`);
  const outPath = join(tmpdir(), `test_out_${Date.now()}.ogg`);
  try {
    writeFileSync(inPath, mp3Buffer);
    execSync(
      `ffmpeg -y -i "${inPath}" -c:a libopus -b:a 48k -ac 1 -avoid_negative_ts make_zero -f ogg "${outPath}"`,
      { timeout: 30000, stdio: 'pipe' }
    );
    const out = readFileSync(outPath);
    if (!out || out.length < 1000) throw new Error('Converted OGG is empty');
    return out;
  } finally {
    try { unlinkSync(inPath); } catch {}
    try { unlinkSync(outPath); } catch {}
  }
}

export default {
  name: 'testmp3',
  aliases: ['tmp3test'],
  description: 'Test MP3 delivery fix (MP3 / OGG / Document)',
  category: 'Debug',

  async execute(sock, m, args, prefix) {
    const jid = m.key.remoteJid;
    const p = prefix || '.';
    const query = args.join(' ').trim();

    if (!query) {
      const ff = checkFfmpeg();
      const free = freeDiskMB();
      return sock.sendMessage(jid, {
        text: `🧪 *TESTMP3 — Delivery Test*\n\n` +
          `*ffmpeg:* ${ff.ok ? `✅` : `❌ NOT FOUND`}\n` +
          `*Disk:* ${free >= 0 ? `${free}MB free` : 'unknown'}\n\n` +
          `Usage: *${p}testmp3 <song name or URL>*\n\n` +
          `Sends the SAME track 3 ways:\n` +
          `1️⃣ Raw MP3 (audio/mpeg)\n` +
          `2️⃣ OGG/Opus (audio/ogg)\n` +
          `3️⃣ As DOCUMENT (.mp3 file)\n\n` +
          `Ask your friend which they can see.`
      }, { quoted: m });
    }

    console.log(`🧪 [TESTMP3] Request: ${query}`);
    await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });

    try {
      const ff = checkFfmpeg();
      if (!ff.ok) {
        await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
        return sock.sendMessage(jid, { text: `❌ ffmpeg not installed:\n${ff.error}` }, { quoted: m });
      }

      const isUrl = /^https?:\/\//i.test(query);
      let videoId = '';
      let title = query;

      if (isUrl) {
        videoId = query.match(/(?:v=|youtu\.be\/|\/shorts\/)([^&?\/\s]{11})/i)?.[1] || '';
        if (!videoId) {
          await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
          return sock.sendMessage(jid, { text: `❌ Could not extract a YouTube video ID.` }, { quoted: m });
        }
      } else {
        const { xwolfSearch } = await import('../../lib/xwolfApi.js');
        const items = await xwolfSearch(query, 1);
        if (!items.length) {
          await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
          return sock.sendMessage(jid, { text: `❌ No results for: ${query}` }, { quoted: m });
        }
        videoId = items[0].id;
        title   = items[0].title || query;
      }

      await sock.sendMessage(jid, { react: { text: '📥', key: m.key } });

      let wolf = await wolfResolveMp3(videoId, 128);
      let mp3Buffer = await wolfDownloadMp3(wolf);
      if (!mp3Buffer) {
        console.log(`🧪 [TESTMP3] Retrying download...`);
        await new Promise(r => setTimeout(r, 1500));
        wolf = await wolfResolveMp3(videoId, 128);
        mp3Buffer = await wolfDownloadMp3(wolf);
      }
      if (!mp3Buffer) {
        await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
        return sock.sendMessage(jid, { text: `❌ Download failed from Wish-Bot API.` }, { quoted: m });
      }

      const mp3MB = (mp3Buffer.length / 1024 / 1024).toFixed(1);
      const cleanTitle = (wolf.title || title).replace(/[^\w\s.-]/gi, '').substring(0, 50);
      const trackTitle = wolf.title || title;

      // ── 1️⃣ Raw MP3 ──
      console.log(`🧪 [TESTMP3] 1/3 Sending raw MP3 (${mp3MB}MB)...`);
      await sock.sendMessage(jid, {
        audio: mp3Buffer,
        mimetype: 'audio/mpeg',
        ptt: false,
        fileName: `${cleanTitle}.mp3`,
        contextInfo: {
          externalAdReply: {
            title: `1️⃣ RAW MP3 — ${trackTitle}`.substring(0, 60),
            body: `Old method | ${mp3MB}MB`,
            mediaType: 2,
            renderLargerThumbnail: false
          }
        }
      }, { quoted: m });

      // ── 2️⃣ OGG/Opus ──
      console.log(`🧪 [TESTMP3] 2/3 Converting + sending OGG/Opus...`);
      await sock.sendMessage(jid, { react: { text: '🔄', key: m.key } });
      const oggBuffer = await toOggOpus(mp3Buffer);
      const oggMB = (oggBuffer.length / 1024 / 1024).toFixed(1);

      await sock.sendMessage(jid, {
        audio: oggBuffer,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: false,
        fileName: `${cleanTitle}.ogg`,
        contextInfo: {
          externalAdReply: {
            title: `2️⃣ OGG/OPUS — ${trackTitle}`.substring(0, 60),
            body: `New method | ${oggMB}MB`,
            mediaType: 2,
            renderLargerThumbnail: false
          }
        }
      }, { quoted: m });

      // ── 3️⃣ As DOCUMENT ──
      console.log(`🧪 [TESTMP3] 3/3 Sending as document (${mp3MB}MB)...`);
      await sock.sendMessage(jid, {
        document: mp3Buffer,
        mimetype: 'audio/mpeg',
        fileName: `${cleanTitle}.mp3`,
        caption: `3️⃣ DOCUMENT — *${trackTitle}*\n📦 ${mp3MB}MB\n\n🤖 ${getBotName()}`
      }, { quoted: m });

      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });
      await sock.sendMessage(jid, {
        text: `✅ *Test complete — 3 versions sent*\n\n` +
          `1️⃣ Raw MP3 (${mp3MB}MB)\n` +
          `2️⃣ OGG/Opus (${oggMB}MB)\n` +
          `3️⃣ Document .mp3 (${mp3MB}MB)\n\n` +
          `*Ask your friend:*\n` +
          `• Which ones can they SEE?\n` +
          `• Which ones can they PLAY/OPEN?\n\n` +
          `_If #3 works but #1/#2 don't → use document send._\n` +
          `_If none work → it's the getMessage/encryption issue._`
      }, { quoted: m });

    } catch (error) {
      console.error('❌ [TESTMP3] Error:', error.message);
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
      await sock.sendMessage(jid, { text: `❌ TESTMP3 Error: ${error.message}` }, { quoted: m });
    }
  }
};
