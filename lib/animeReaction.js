// Shared anime reaction core: one source chain for every anime command.
// Sources (verified 2026-12-16): nekos.best (needs descriptive UA),
// otakugifs, nekos.life, waifu.pics last (was unreachable; kept in case it returns).
const UA = 'WISHBOT/1.0';
const TIMEOUT_MS = 8000;
const DOWNLOAD_TIMEOUT_MS = 15000;
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;      // download cap (leon: 800MiB)
const MAX_STATIC_STICKER = 100 * 1024;        // WhatsApp static sticker limit
const MAX_ANIMATED_STICKER = 500 * 1024;      // WhatsApp animated sticker limit

// Per-command category per source. null = source has no such category.
export const CATEGORIES = {
  awoo:     { nekosbest: 'nya',      otakugifs: null,       nekoslife: null,     waifupics: 'awoo' },
  bully:    { nekosbest: 'baka',     otakugifs: null,       nekoslife: null,     waifupics: 'bully' },
  cry:      { nekosbest: 'cry',      otakugifs: 'cry',      nekoslife: null,     waifupics: 'cry' },
  cuddle:   { nekosbest: 'cuddle',   otakugifs: 'cuddle',   nekoslife: 'cuddle', waifupics: 'cuddle' },
  pat:      { nekosbest: 'pat',      otakugifs: 'pat',      nekoslife: 'pat',    waifupics: 'pat' },
  yeet:     { nekosbest: 'yeet',     otakugifs: null,       nekoslife: null,     waifupics: 'yeet' },
  kiss:     { nekosbest: 'kiss',     otakugifs: 'kiss',     nekoslife: 'kiss',   waifupics: 'kiss' },
  lick:     { nekosbest: null,       otakugifs: 'lick',     nekoslife: null,     waifupics: 'lick' },
  highfive: { nekosbest: 'highfive', otakugifs: null,       nekoslife: null,     waifupics: 'highfive' },
  glomp:    { nekosbest: 'carry',    otakugifs: 'hug',      nekoslife: 'hug',    waifupics: 'glomp' },
  kill:     { nekosbest: 'shoot',    otakugifs: 'slap',     nekoslife: null,     waifupics: 'kill' },
  cringe:   { nekosbest: 'facepalm', otakugifs: 'facepalm', nekoslife: null,     waifupics: 'cringe' },
  wink:     { nekosbest: 'wink',     otakugifs: 'wink',     nekoslife: null,     waifupics: 'wink' },
  dance:    { nekosbest: 'dance',    otakugifs: 'dance',    nekoslife: null,     waifupics: 'dance' },
  hug:      { nekosbest: 'hug',      otakugifs: 'hug',      nekoslife: 'hug',    waifupics: 'hug' },
  nom:      { nekosbest: 'nom',      otakugifs: 'nom',      nekoslife: null,     waifupics: 'nom' },
  waifu:    { nekosbest: 'waifu',    otakugifs: null,       nekoslife: 'waifu',  waifupics: 'waifu' },
  neko:     { nekosbest: 'neko',     otakugifs: null,       nekoslife: 'neko',   waifupics: 'neko' },
  // No working character-specific source for these three: generic waifu/husbando
  // images, captions say so honestly instead of claiming the character.
  megumin:  { nekosbest: 'waifu',    otakugifs: null,       nekoslife: 'waifu',  waifupics: 'megumin' },
  shinobu:  { nekosbest: 'waifu',    otakugifs: null,       nekoslife: 'waifu',  waifupics: 'shinobu' },
  trap:     { nekosbest: 'husbando', otakugifs: null,       nekoslife: 'waifu',  waifupics: 'waifu' },
};

const SOURCES = [
  { key: 'nekosbest', url: c => `https://nekos.best/api/v2/${c}`,
    parse: d => d?.results?.[0]?.url },
  { key: 'otakugifs', url: c => `https://api.otakugifs.xyz/gif?reaction=${c}`,
    parse: d => d?.url },
  { key: 'nekoslife', url: c => `https://nekos.life/api/v2/img/${c}`,
    parse: d => d?.url },
  { key: 'waifupics', url: c => `https://api.waifu.pics/sfw/${c}`,
    parse: d => d?.url },
];

async function fetchJson(url, fetchFn) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!res.ok) return null;
    const type = res.headers?.get?.('content-type') || '';
    if (type && !type.includes('json')) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

export async function fetchAnimeMedia(command, fetchFn = fetch) {
  const list = await fetchAnimeMediaList(command, fetchFn, 1);
  return list[0] || null;
}

// All working sources, so sticker conversion can retry the next source
// instead of falling back to a GIF when one GIF won't convert.
export async function fetchAnimeMediaList(command, fetchFn = fetch, max = 3) {
  const map = CATEGORIES[command];
  if (!map) return [];
  const out = [];
  for (const source of SOURCES) {
    if (out.length >= max) break;
    const category = map[source.key];
    if (!category) continue;
    const data = await fetchJson(source.url(category), fetchFn);
    const url = data && source.parse(data);
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      out.push({ url, source: source.key, category });
    }
  }
  return out;
}

export function isGroupJid(jid) { return typeof jid === 'string' && jid.endsWith('@g.us'); }

// NSFW gate: DM only. No group nsfw setting exists in this bot, so groups are
// always denied. Returns true when allowed.
export function nsfwAllowed(jid) { return !isGroupJid(jid); }

export async function fetchNsfwMedia(kind, fetchFn = fetch) {
  const attempts = kind === 'bj'
    ? ['https://api.waifu.pics/nsfw/blowjob', 'https://nekos.life/api/v2/img/bj']
    : ['https://api.waifu.pics/nsfw/trap'];
  for (const url of attempts) {
    const data = await fetchJson(url, fetchFn);
    if (typeof data?.url === 'string' && /^https?:\/\//.test(data.url)) return { url: data.url };
  }
  return null;
}

function targetOf(m) {
  const sender = m.key.participant || m.key.remoteJid;
  const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  return { sender, target: mentioned[0] || sender, hasMention: mentioned.length > 0 };
}
const tag = jid => `@${String(jid).split('@')[0]}`;

// --- Sticker delivery -------------------------------------------------------
// Download with hard size cap: reject on content-length, and while streaming
// abort as soon as the cap is passed, so a huge file never fills RAM.
export async function downloadMedia(url, fetchFn = fetch) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    const res = await fetchFn(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!res.ok) return null;
    const type = res.headers?.get?.('content-type') || '';
    if (type && !type.startsWith('image/') && !type.includes('octet-stream')) return null;
    const declared = Number(res.headers?.get?.('content-length') || 0);
    if (declared > MAX_MEDIA_BYTES) return null;
    if (!res.body?.getReader) { // fallback for simple fetch impls / tests
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length <= MAX_MEDIA_BYTES ? buf : null;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_MEDIA_BYTES) { try { await reader.cancel(); } catch {} return null; }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  } catch { return null; } finally { clearTimeout(timer); }
}

let sharpPromise = null;
async function loadSharp() {
  if (!sharpPromise) {
    sharpPromise = (async () => {
      try { const m = await import('sharp'); return m.default || m; }
      catch (e1) {
        // Panel layout: bot extracted deep under loader root, sharp may only
        // exist in loader root node_modules. Walk up + cwd explicitly.
        try {
          const { createRequire } = await import('node:module');
          const { pathToFileURL } = await import('node:url');
          const path = await import('node:path');
          const req = createRequire(import.meta.url);
          const candidates = [];
          let dir = path.dirname(new URL(import.meta.url).pathname);
          for (let i = 0; i < 40 && dir !== '/'; i++) { candidates.push(path.join(dir, 'node_modules', 'sharp')); dir = path.dirname(dir); }
          candidates.push(path.join(process.cwd(), 'node_modules', 'sharp'));
          for (const c of candidates) {
            try { const m = await import(pathToFileURL(req.resolve(c)).href); return m.default || m; } catch {}
          }
          console.error('[ANIME] sticker-fail reason=sharp-import', e1?.message || e1);
        } catch (e2) { console.error('[ANIME] sticker-fail reason=sharp-import', e2?.message || e2); }
        return null;
      }
    })();
  }
  return sharpPromise;
}

// Convert image/GIF buffer to a WhatsApp sticker (512x512 webp, full-bleed:
// cover-crop to square so landscape/portrait media fills the sticker with no
// transparent bars). GIFs keep animation via sharp { animated: true }.
// Retries at lower quality/size until under WhatsApp limits; null if it
// can't fit.
export async function convertToSticker(buffer, sharpImpl, opts = {}) {
  if (sharpImpl && typeof sharpImpl === 'object' && !sharpImpl.cache && !sharpImpl.concurrency) { opts = sharpImpl; sharpImpl = null; }
  const fit = opts.fit === 'contain' ? 'contain' : 'cover';
  const sharp = sharpImpl || await loadSharp();
  if (!sharp) { console.error('[ANIME] sticker-fail reason=sharp-missing'); return null; }
  if (!buffer?.length) { console.error('[ANIME] sticker-fail reason=empty-buffer'); return null; }
  try {
    const meta = await sharp(buffer, { animated: true }).metadata();
    const animated = (meta.pages || 1) > 1;
    const limit = animated ? MAX_ANIMATED_STICKER : MAX_STATIC_STICKER;
    // Very long GIFs: sharp can't subsample frames, so cap by pages; beyond
    // this the compressed size almost never fits and fallback is better.
    // Long GIFs: convert first 60 frames instead of giving up to GIF send.
    const pageCap = animated && meta.pages > 120 ? 60 : undefined;
    const attempts = animated
      ? [{ size: 512, quality: 75 }, { size: 512, quality: 55 },
         { size: 384, quality: 50 }, { size: 256, quality: 40 },
         { size: 192, quality: 35 }, { size: 160, quality: 30 }]
      : [{ size: 512, quality: 85 }, { size: 512, quality: 65 },
         { size: 512, quality: 45 }];
    for (const { size, quality } of attempts) {
      const out = await sharp(buffer, { animated, ...(pageCap ? { pages: pageCap } : {}), limitInputPixels: 512 * 512 * 130 })
        .resize(size, size, { fit, position: 'centre', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality, effort: 4, ...(animated && meta.delay ? { delay: meta.delay } : {}) })
        .toBuffer();
      if (out.length <= limit) return out;
    }
    console.error(`[ANIME] sticker-fail reason=too-big pages=${meta.pages || 1} limit=${limit}`);
    return null;
  } catch (e) { console.error('[ANIME] sticker-fail reason=convert-error', e?.message || e); return null; }
}

// Send as sticker; caption text only when someone was mentioned (stickers
// can't carry captions, and solo commands don't need a second message).
// Any failure falls back to the old image / gifPlayback video send.
export async function sendMediaAsSticker(sock, m, media, caption, mentions, hasMention, deps = {}) {
  const jid = m.key.remoteJid;
  const fetchFn = deps.fetchFn || fetch;
  const convertFn = deps.convertFn || convertToSticker;
  try {
    const buffer = await downloadMedia(media.url, fetchFn);
    if (!buffer) console.error(`[ANIME] sticker-fail reason=download source=${media.source || '?'}`);
    const sticker = buffer && await convertFn(buffer);
    if (sticker?.length) {
      const sent = await sock.sendMessage(jid, { sticker }, { quoted: m });
      if (hasMention && caption) {
        await sock.sendMessage(jid, { text: caption, mentions }, { quoted: m });
      }
      return sent;
    }
  } catch (e) { console.error('[ANIME] sticker-fail reason=send-error', e?.message || e); }
  if (deps.noFallback) return null; // caller retries next source
  console.error('[ANIME] sticker-fail falling back to gif/image send');
  const payload = /\.gif($|\?)/i.test(media.url)
    ? { video: { url: media.url }, gifPlayback: true, caption, mentions }
    : { image: { url: media.url }, caption, mentions };
  return sock.sendMessage(jid, payload, { quoted: m });
}

export async function sendAnime(sock, m, command, captionFn) {
  const jid = m.key.remoteJid;
  const { sender, target, hasMention } = targetOf(m);
  const mediaList = await fetchAnimeMediaList(command);
  const media = mediaList[0];
  if (!media) {
    return sock.sendMessage(jid,
      { text: `❌ Couldn't fetch a ${command} image right now. Try again later.` },
      { quoted: m });
  }
  const caption = captionFn({ sender, target, tag });
  const mentions = [...new Set([target, sender])];
  // Sticker first: retry next source if one GIF won't convert; GIF/image
  // fallback only after every source failed sticker conversion.
  for (const item of mediaList) {
    const sent = await sendMediaAsSticker(sock, m, item, caption, mentions, hasMention, { noFallback: true });
    if (sent) return sent;
  }
  return sendMediaAsSticker(sock, m, media, caption, mentions, hasMention);
}

export async function sendNsfw(sock, m, kind, captionFn) {
  const jid = m.key.remoteJid;
  if (!nsfwAllowed(jid)) {
    return sock.sendMessage(jid,
      { text: '🔞 NSFW commands only work in DM, not in groups.' }, { quoted: m });
  }
  const { sender, target, hasMention } = targetOf(m);
  const media = await fetchNsfwMedia(kind);
  if (!media) {
    return sock.sendMessage(jid,
      { text: '❌ NSFW source is unavailable right now. Try again later.' }, { quoted: m });
  }
  const caption = captionFn({ sender, target, tag });
  const mentions = [...new Set([target, sender])];
  return sendMediaAsSticker(sock, m, media, caption, mentions, hasMention);
}
