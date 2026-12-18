// .sticker — image/GIF/video (reply, caption, or URL) -> WhatsApp sticker.
// Default full-bleed square (crop); `.sticker full` keeps whole image with
// transparent padding. Animated for GIFs and short videos (ffmpeg).
import { convertToSticker, downloadMedia } from '../../lib/animeReaction.js';

const MAX_BYTES = 12 * 1024 * 1024;

function unwrap(content) {
  let c = content || {};
  for (let i = 0; i < 5; i++) {
    const inner = c.ephemeralMessage?.message || c.viewOnceMessage?.message
      || c.viewOnceMessageV2?.message || c.viewOnceMessageV2Extension?.message
      || c.deviceSentMessage?.message;
    if (!inner) break;
    c = inner;
  }
  return c;
}

// Find media in own message or quoted message. Returns {kind, media, quotedKey}
export function findStickerMedia(m) {
  const own = unwrap(m?.message);
  const pick = (c) => {
    if (c.imageMessage) return { kind: 'image', media: c.imageMessage };
    if (c.videoMessage) return { kind: 'video', media: c.videoMessage };
    if (c.stickerMessage) return { kind: 'sticker', media: c.stickerMessage };
    if (c.documentMessage && /^(image|video)\//.test(c.documentMessage.mimetype || ''))
      return { kind: c.documentMessage.mimetype.startsWith('video') ? 'video' : 'image', media: c.documentMessage };
    return null;
  };
  const direct = pick(own);
  if (direct) return direct;
  for (const node of Object.values(own)) {
    const ctx = node?.contextInfo;
    if (ctx?.quotedMessage) {
      const found = pick(unwrap(ctx.quotedMessage));
      if (found) return { ...found, contextInfo: ctx };
    }
  }
  return null;
}

async function downloadWaMedia(sock, m, found, deps = {}) {
  if (deps.downloadFn) return deps.downloadFn(found);
  const ws = await import('wolfsocket').catch(() => null);
  if (!ws?.downloadMediaMessage) return null;
  const synthetic = found.contextInfo
    ? { key: { remoteJid: m.key.remoteJid, id: found.contextInfo.stanzaId || '', participant: found.contextInfo.participant, fromMe: !!found.contextInfo.fromMe },
        message: found.contextInfo.quotedMessage }
    : m;
  const logger = { level: 'silent', info() {}, warn() {}, error() {}, debug() {}, child() { return this; } };
  const buf = await ws.downloadMediaMessage(synthetic, 'buffer', {}, { logger, reuploadRequest: sock?.updateMediaMessage });
  return buf?.length && buf.length <= MAX_BYTES ? buf : null;
}

// Short video -> animated webp via ffmpeg-static (optional). Null on failure.
export async function videoToAnimatedSticker(buffer, fit = 'cover', deps = {}) {
  try {
    const fs = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const { execFile } = await import('node:child_process');
    const ffmpegPath = deps.ffmpegPath || (await import('ffmpeg-static').catch(() => null))?.default;
    if (!ffmpegPath) return null;
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'foxy-sticker-'));
    const inFile = path.join(dir, 'in.mp4'), outFile = path.join(dir, 'out.webp');
    try {
      await fs.writeFile(inFile, buffer);
      const vf = fit === 'contain'
        ? 'fps=12,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000'
        : 'fps=12,scale=512:512:force_original_aspect_ratio=increase,crop=512:512';
      await new Promise((resolve, reject) => {
        execFile(ffmpegPath, ['-y', '-t', '3', '-i', inFile, '-vf', vf, '-loop', '0',
          '-c:v', 'libwebp', '-quality', '60', '-an', outFile],
          { timeout: 30000 }, (err) => err ? reject(err) : resolve());
      });
      const out = await fs.readFile(outFile);
      return out.length && out.length <= 500 * 1024 ? out : null;
    } finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  } catch { return null; }
}

export default {
  name: 'sticker',
  alias: ['stkr', 'makesticker'],
  desc: 'Turn image/GIF/video into a sticker',
  category: 'converter',
  usage: '.sticker (reply to image/gif/video, or caption) | .sticker full | .sticker crop | .sticker <image url>',

  async execute(sock, m, args = [], PREFIX = '.', extra = {}) {
    const jid = m.key.remoteJid;
    const fit = args.some(a => /^(full|contain|fit)$/i.test(a)) ? 'contain' : 'cover';
    const url = args.find(a => /^https?:\/\//i.test(a));
    try {
      let sticker = null;
      if (url) {
        const buf = await downloadMedia(url);
        if (buf) sticker = await convertToSticker(buf, null, { fit });
      } else {
        const found = findStickerMedia(m);
        if (!found) {
          return sock.sendMessage(jid, { text:
            `🎨 *STICKER MAKER*\n\nReply to an image/GIF/video with \`${PREFIX}sticker\`,\nsend media with caption \`${PREFIX}sticker\`,\nor \`${PREFIX}sticker <image url>\`\n\n• \`${PREFIX}sticker\` — full-bleed square\n• \`${PREFIX}sticker full\` — whole image, no crop` }, { quoted: m });
        }
        const buf = await downloadWaMedia(sock, m, found, extra._stickerDeps || {});
        if (!buf) throw new Error('could not download that media');
        sticker = found.kind === 'video'
          ? await videoToAnimatedSticker(buf, fit, extra._stickerDeps || {})
          : await convertToSticker(buf, null, { fit });
        // GIF sent as videoMessage (gifPlayback) also lands here; if ffmpeg
        // path fails, sharp may still handle actual GIF bytes.
        if (!sticker && found.kind === 'video') sticker = await convertToSticker(buf, null, { fit });
      }
      if (!sticker?.length) throw new Error('conversion failed — try a smaller/shorter file');
      return sock.sendMessage(jid, { sticker }, { quoted: m });
    } catch (e) {
      return sock.sendMessage(jid, { text: `❌ Sticker failed: ${e.message}` }, { quoted: m });
    }
  }
};
