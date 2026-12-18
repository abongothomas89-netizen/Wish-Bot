// .carousel — wolfcarousel category menu (experimental).
// Tap routing: button ids are "<prefix><menucommand>" so the existing
// templateButtonReply extraction + button-click recovery dispatches them.
//
// Card images: one DISTINCT image per category, generated at runtime as
// SVG (dark neon foxy style: gradient, glow, big title, hand-drawn icon
// shapes — no emoji-font reliance), rasterised with sharp to JPEG, then
// each uploaded ONCE through wolfsocket and cached as a ready
// imageMessage for the life of the socket.
// Why not wolfcarousel's documented image:{buffer,mimetype}? Verified
// against wolfsocket 1.0.1: generateWAMessageContent ->
// prepareWAMessageMedia -> getStream(item) only accepts a bare Buffer,
// {stream} or {url}; {buffer,mimetype} crashes on item.url.toString().
// CAROUSEL_IMAGE_URL env overrides all cards with a single URL if set.
// If per-card rendering fails, falls back to the old single foxybot.png.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const CATEGORIES = [
  { title: '🤖 AI', label: 'AI', cmd: 'gpt', body: 'Chat, image gen, AI tools', icon: 'chip', c1: '#8b5cf6', c2: '#22d3ee', dark: '#1c0f38' },
  { title: '📥 Downloaders', label: 'DOWNLOADERS', cmd: 'downloadmenu', body: 'YouTube, TikTok, IG, FB', icon: 'download', c1: '#10b981', c2: '#a3e635', dark: '#04281d' },
  { title: '👥 Group', label: 'GROUP', cmd: 'groupinfo', body: 'Admin and group tools', icon: 'group', c1: '#38bdf8', c2: '#6366f1', dark: '#0a1a38' },
  { title: '🎌 Anime', label: 'ANIME', cmd: 'animemenu', body: 'Reaction stickers', icon: 'cat', c1: '#ec4899', c2: '#a855f7', dark: '#2e0a24' },
  { title: '🎵 Music', label: 'MUSIC', cmd: 'song', body: 'Play and download songs', icon: 'music', c1: '#f43f5e', c2: '#fb923c', dark: '#330a14' },
  { title: '🛠️ Tools', label: 'TOOLS', cmd: 'ping', body: 'Utilities and converters', icon: 'gear', c1: '#14b8a6', c2: '#2dd4bf', dark: '#042723' },
  { title: '👑 Owner', label: 'OWNER', cmd: 'ownermenu', body: 'Owner controls', icon: 'crown', c1: '#eab308', c2: '#f97316', dark: '#2e1f04' },
  { title: '🎮 Games', label: 'GAMES', cmd: 'menu', body: 'Fun and games', icon: 'pad', c1: '#6366f1', c2: '#ec4899', dark: '#141038' },
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = "'DejaVu Sans','Liberation Sans','Noto Sans',sans-serif";

// Fox-head mark in a 100x100 box: two ears, face, muzzle, eyes, nose.
function foxMark(id) {
  return `<g>
    <polygon points="8,6 38,34 14,52" fill="url(#fox${id})"/>
    <polygon points="92,6 62,34 86,52" fill="url(#fox${id})"/>
    <polygon points="14,44 86,44 50,96" fill="url(#fox${id})"/>
    <polygon points="34,62 66,62 50,96" fill="#fff7ed" opacity="0.92"/>
    <circle cx="36" cy="56" r="4.5" fill="#1a0f05"/>
    <circle cx="64" cy="56" r="4.5" fill="#1a0f05"/>
    <polygon points="43,84 57,84 50,94" fill="#1a0f05"/>
  </g>`;
}

// Hand-drawn category icons centred on (0,0), ~220x220 box, stroke based.
function iconSvg(cat) {
  const a = cat.c1, b = cat.c2;
  const S = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  switch (cat.icon) {
    case 'chip': return `
      <g ${S} stroke="url(#iconGrad)" stroke-width="17">
        <rect x="-68" y="-68" width="136" height="136" rx="26"/>
        <path d="M-40,-68 V-98 M0,-68 V-98 M40,-68 V-98 M-40,68 V98 M0,68 V98 M40,68 V98 M-68,-40 H-98 M-68,0 H-98 M-68,40 H-98 M68,-40 H98 M68,0 H98 M68,40 H98"/>
      </g>
      <rect x="-32" y="-32" width="64" height="64" rx="14" fill="url(#iconGrad)"/>
      <circle cx="0" cy="0" r="11" fill="#0b1020"/>`;
    case 'download': return `
      <g ${S} stroke="url(#iconGrad)" stroke-width="21">
        <path d="M0,-102 V38"/>
        <path d="M-50,-12 L0,42 L50,-12"/>
        <path d="M-92,38 V82 Q-92,98 -76,98 H76 Q92,98 92,82 V38"/>
      </g>
      <circle cx="0" cy="-102" r="10" fill="${b}"/>`;
    case 'group': return `
      <g ${S} stroke-width="17">
        <circle cx="-86" cy="-16" r="27" stroke="${b}"/>
        <path d="M-118,72 C-112,26 -60,26 -54,72" stroke="${b}"/>
        <circle cx="86" cy="-16" r="27" stroke="${b}"/>
        <path d="M54,72 C60,26 112,26 118,72" stroke="${b}"/>
        <circle cx="0" cy="-52" r="40" stroke="url(#iconGrad)"/>
        <path d="M-64,92 C-58,24 58,24 64,92" stroke="url(#iconGrad)"/>
      </g>`;
    case 'cat': return `
      <polygon points="-78,-52 -88,-108 -30,-80" fill="url(#iconGrad)"/>
      <polygon points="78,-52 88,-108 30,-80" fill="url(#iconGrad)"/>
      <polygon points="-72,-66 -76,-94 -46,-78" fill="#0b1020" opacity="0.55"/>
      <polygon points="72,-66 76,-94 46,-78" fill="#0b1020" opacity="0.55"/>
      <circle cx="0" cy="6" r="84" fill="none" stroke="url(#iconGrad)" stroke-width="17"/>
      <g ${S} stroke="#ffffff" stroke-width="11">
        <path d="M-52,-16 L-28,2 L-52,20"/>
        <path d="M52,-16 L28,2 L52,20"/>
        <path d="M-16,44 Q-8,54 0,44 Q8,54 16,44"/>
        <path d="M-104,26 H-66 M-100,52 L-64,42 M104,26 H66 M100,52 L64,42" stroke="${b}" stroke-width="8"/>
      </g>`;
    case 'music': return `
      <g ${S} stroke="url(#iconGrad)" stroke-width="19">
        <path d="M28,-100 V52"/>
        <path d="M96,-82 V34"/>
      </g>
      <polygon points="28,-100 96,-82 96,-40 28,-58" fill="url(#iconGrad)"/>
      <ellipse cx="-4" cy="60" rx="40" ry="29" fill="url(#iconGrad)" transform="rotate(-18 -4 60)"/>
      <ellipse cx="64" cy="42" rx="40" ry="29" fill="${b}" transform="rotate(-18 64 42)"/>
      <g ${S} stroke="${b}" stroke-width="9" opacity="0.8">
        <path d="M-96,-58 Q-78,-30 -96,-2"/>
        <path d="M-116,-78 Q-88,-30 -116,18" opacity="0.55"/>
      </g>`;
    case 'gear': {
      const spokes = Array.from({ length: 8 }, (_, i) =>
        `<path d="M0,-96 V-64" transform="rotate(${i * 45})"/>`).join('');
      return `
      <g ${S} stroke="url(#iconGrad)" stroke-width="27">${spokes}</g>
      <circle cx="0" cy="0" r="64" fill="#0b1020" stroke="url(#iconGrad)" stroke-width="17"/>
      <circle cx="0" cy="0" r="25" fill="url(#iconGrad)"/>`;
    }
    case 'crown': return `
      <polygon points="-98,52 -98,-52 -38,8 0,-86 38,8 98,-52 98,52" fill="url(#iconGrad)" stroke-linejoin="round"/>
      <rect x="-98" y="66" width="196" height="24" rx="12" fill="url(#iconGrad)"/>
      <circle cx="-98" cy="-66" r="13" fill="${b}"/>
      <circle cx="0" cy="-100" r="15" fill="${b}"/>
      <circle cx="98" cy="-66" r="13" fill="${b}"/>
      <circle cx="0" cy="26" r="14" fill="#0b1020" opacity="0.75"/>
      <circle cx="-52" cy="34" r="9" fill="#0b1020" opacity="0.6"/>
      <circle cx="52" cy="34" r="9" fill="#0b1020" opacity="0.6"/>`;
    case 'pad': return `
      <rect x="-108" y="-60" width="216" height="120" rx="60" fill="none" stroke="url(#iconGrad)" stroke-width="17"/>
      <g ${S} stroke="#ffffff" stroke-width="14">
        <path d="M-58,-26 V26 M-84,0 H-32"/>
      </g>
      <circle cx="52" cy="-24" r="13" fill="${a}"/>
      <circle cx="82" cy="4" r="13" fill="${b}"/>
      <circle cx="52" cy="32" r="13" fill="#ffffff" opacity="0.85"/>
      <circle cx="22" cy="4" r="13" fill="${a}" opacity="0.65"/>`;
    default: return '<circle cx="0" cy="0" r="70" fill="none" stroke="url(#iconGrad)" stroke-width="17"/>';
  }
}

function cardSvg(cat, index) {
  const pillW = Math.max(208, (cat.cmd.length + 1) * 19 + 48);
  const titleSize = cat.label.length <= 2 ? 118 : cat.label.length > 8 ? 66 : 84;
  // Deterministic sparkles, shifted per card so backgrounds differ too.
  const sparks = Array.from({ length: 14 }, (_, i) => {
    const x = 60 + ((i * 173 + index * 97) % 680);
    const y = 120 + ((i * 211 + index * 61) % 560);
    return `<circle cx="${x}" cy="${y}" r="${2 + ((i + index) % 3)}" fill="#ffffff" opacity="${0.14 + (i % 4) * 0.07}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#05070f"/>
      <stop offset="0.55" stop-color="${cat.dark}"/>
      <stop offset="1" stop-color="#05070f"/>
    </linearGradient>
    <linearGradient id="grad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${cat.c1}"/>
      <stop offset="1" stop-color="${cat.c2}"/>
    </linearGradient>
    <linearGradient id="iconGrad" gradientUnits="userSpaceOnUse" x1="-120" y1="-120" x2="120" y2="120">
      <stop offset="0" stop-color="${cat.c1}"/>
      <stop offset="1" stop-color="${cat.c2}"/>
    </linearGradient>
    <linearGradient id="fox${index}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fb923c"/>
      <stop offset="1" stop-color="#ea580c"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${cat.c1}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="${cat.c1}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${cat.c2}" stop-opacity="0.38"/>
      <stop offset="1" stop-color="${cat.c2}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
      <path d="M50,0 H0 V50" fill="none" stroke="#ffffff" stroke-opacity="0.045" stroke-width="1"/>
    </pattern>
    <filter id="soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="14"/>
    </filter>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#grid)"/>
  <circle cx="660" cy="110" r="400" fill="url(#glowA)"/>
  <circle cx="110" cy="700" r="360" fill="url(#glowB)"/>
  ${sparks}
  <g transform="translate(612 556) scale(1.9)" opacity="0.07">${foxMark(index)}</g>
  <rect x="24" y="24" width="752" height="752" rx="36" fill="none" stroke="url(#grad)" stroke-width="2.5" opacity="0.75"/>
  <g transform="translate(56 48) scale(0.72)">${foxMark(index)}</g>
  <text x="140" y="98" font-family="${FONT}" font-size="31" font-weight="bold" letter-spacing="7" fill="#ffffff">Wish-Bot Bot</text>
  <text x="744" y="98" text-anchor="end" font-family="${FONT}" font-size="27" font-weight="bold" letter-spacing="3" fill="${cat.c2}">${String(index + 1).padStart(2, '0')} / ${String(CATEGORIES.length).padStart(2, '0')}</text>
  <circle cx="400" cy="336" r="168" fill="${cat.c1}" opacity="0.30" filter="url(#soft)"/>
  <circle cx="400" cy="336" r="154" fill="#ffffff" fill-opacity="0.04" stroke="url(#grad)" stroke-width="2" stroke-dasharray="4 10" opacity="0.9"/>
  <circle cx="400" cy="336" r="128" fill="#0b1020" fill-opacity="0.72" stroke="url(#grad)" stroke-width="3.5"/>
  <g transform="translate(400 336)">${iconSvg(cat)}</g>
  <text x="400" y="598" text-anchor="middle" font-family="${FONT}" font-size="${titleSize}" font-weight="bold" letter-spacing="5" fill="#ffffff">${esc(cat.label)}</text>
  <rect x="310" y="622" width="180" height="8" rx="4" fill="url(#grad)"/>
  <text x="400" y="676" text-anchor="middle" font-family="${FONT}" font-size="33" fill="#cbd5e1">${esc(cat.body)}</text>
  <rect x="${400 - pillW / 2}" y="702" width="${pillW}" height="48" rx="24" fill="#ffffff" fill-opacity="0.06" stroke="${cat.c2}" stroke-width="1.8"/>
  <text x="400" y="735" text-anchor="middle" font-family="'DejaVu Sans Mono','Liberation Mono',monospace" font-size="29" font-weight="bold" fill="${cat.c2}">.${esc(cat.cmd)}</text>
</svg>`;
}

let _jpegPromise = null;
function cardJpegs() {
  if (!_jpegPromise) {
    _jpegPromise = (async () => {
      const sharp = (await import('sharp')).default;
      const out = [];
      for (let i = 0; i < CATEGORIES.length; i++) {
        out.push(await sharp(Buffer.from(cardSvg(CATEGORIES[i], i)))
          .jpeg({ quality: 86 })
          .toBuffer());
      }
      return out;
    })().catch((e) => { _jpegPromise = null; throw e; });
  }
  return _jpegPromise;
}

// Uploaded imageMessages cached per socket: 8 uploads on first use,
// zero after that (a reconnect creates a new socket object).
const _mediaCache = new WeakMap();
function cardMedia(sock) {
  let p = _mediaCache.get(sock);
  if (!p) {
    p = (async () => {
      const { generateWAMessageContent } = await import('wolfsocket');
      const jpegs = await cardJpegs();
      const media = [];
      for (const jpeg of jpegs) {
        // Bare Buffer is the shape wolfsocket getStream actually accepts.
        const uploaded = await generateWAMessageContent(
          { image: jpeg },
          { upload: sock.waUploadToServer },
        );
        if (!uploaded?.imageMessage) throw new Error('upload returned no imageMessage');
        media.push({ imageMessage: uploaded.imageMessage });
      }
      const kb = Math.round(jpegs.reduce((n, j) => n + j.length, 0) / 1024);
      console.log(`[CAROUSEL] uploaded ${media.length} distinct card images once (${kb}KB total jpeg), cached`);
      return media;
    })().catch((e) => { _mediaCache.delete(sock); throw e; });
    _mediaCache.set(sock, p);
  }
  return p;
}

// Old single-image path, only if per-card rendering/upload fails.
async function singleImageMedia(sock) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const raw = await readFile(path.join(here, 'media', 'foxybot.png'));
  let jpeg = raw;
  try {
    const sharp = (await import('sharp')).default;
    jpeg = await sharp(raw).resize(800, 800, { fit: 'cover' }).jpeg({ quality: 80 }).toBuffer();
  } catch (e) {
    console.error('[CAROUSEL] sharp unavailable, sending raw PNG buffer:', e?.message || e);
  }
  const { generateWAMessageContent } = await import('wolfsocket');
  const uploaded = await generateWAMessageContent(
    { image: jpeg },
    { upload: sock.waUploadToServer },
  );
  if (!uploaded?.imageMessage) throw new Error('upload returned no imageMessage');
  return CATEGORIES.map(() => ({ imageMessage: uploaded.imageMessage }));
}

export const carouselInternals = { CATEGORIES, cardSvg, cardJpegs };

export default {
  name: 'carousel',
  aliases: ['carmenu', 'cards'],
  description: 'Scrolling card menu (experimental)',
  category: 'menus',
  usage: 'carousel',
  async execute(sock, msg, args = [], PREFIX = '.') {
    const jid = msg.key.remoteJid;
    const fallback = () => sock.sendMessage(jid, {
      text: '🤖 *Wish-Bot MENU*\n' + CATEGORIES.map((c) => `• ${c.title} — ${PREFIX}${c.cmd}`).join('\n'),
    }, { quoted: msg });
    if (String(process.env.CAROUSEL || '').toLowerCase() === 'false' || ['0','false','off','no'].includes(String(process.env.WOLFCAROUSEL || '').toLowerCase())) return fallback();
    try {
      const { sendCarousel, card } = await import('wolfcarousel');
      let mediaList;
      if (process.env.CAROUSEL_IMAGE_URL) {
        mediaList = CATEGORIES.map(() => ({ image: { url: process.env.CAROUSEL_IMAGE_URL } }));
      } else {
        try {
          mediaList = await cardMedia(sock);
        } catch (e) {
          console.error('[CAROUSEL] per-card images failed, single-image fallback:', e?.stack || e?.message || e);
          mediaList = await singleImageMedia(sock);
        }
      }
      const cards = CATEGORIES.map((cat, i) => card({
        ...mediaList[i],
        title: cat.title, body: cat.body, footer: 'Wish-Bot',
        buttons: [{
          name: 'quick_reply',
          buttonParamsJson: JSON.stringify({ display_text: `Open ${cat.title}`, id: `${PREFIX}${cat.cmd}` }),
        }],
      }));
      const sent = await sendCarousel(sock, jid, { cards, quoted: msg });
      console.log(`[CAROUSEL] sent ${cards.length} cards to group=${String(jid).endsWith('@g.us')}`);
      return sent;
    } catch (e) {
      console.error('[CAROUSEL] failed, text fallback:', e?.stack || e?.message || e);
      return fallback();
    }
  },
};
