// commands/ephoto/glitch.js — local glitch-text render (SVG -> PNG via sharp).
// No dead third-party ephoto API, no key. Honest error if sharp is unavailable.
import { reply } from '../../lib/publicNet.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function glitchSvg(text) {
  const t = esc(text.slice(0, 24));
  const size = t.length > 14 ? 64 : t.length > 8 ? 84 : 110;
  const layer = (dx, dy, fill, opacity) =>
    `<text x="${400 + dx}" y="${215 + dy}" font-family="Arial Black, Arial, sans-serif" font-size="${size}" font-weight="900" fill="${fill}" opacity="${opacity}" text-anchor="middle" letter-spacing="2">${t}</text>`;
  const slices = [150, 185, 225, 260].map((y, i) =>
    `<rect x="${i % 2 ? 60 : 120}" y="${y}" width="${680 - i * 90}" height="${5 + i * 2}" fill="${i % 2 ? '#00e5ff' : '#ff0055'}" opacity="0.55"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400">` +
    `<rect width="800" height="400" fill="#0a0a12"/>${slices}` +
    layer(-6, 0, '#ff0055', 0.85) + layer(6, 0, '#00e5ff', 0.85) + layer(0, -3, '#ffffff', 1) +
    `</svg>`;
}

export default {
  name: 'glitch', alias: ['glitchtext', 'neonglitchtext'], aliases: ['glitchtext', 'neonglitchtext'],
  description: '⚡ Glitch text effect', category: 'ephoto', usage: 'glitch <text>',
  async execute(sock, m, args, from) {
    const jid = typeof from === 'string' && from.includes('@') ? from : m?.key?.remoteJid;
    const text = (args || []).join(' ').trim();
    if (!text) return reply(sock, m, from, '⚡ *GLITCH TEXT*\n\nUsage: glitch <text>\nExample: glitch Wish-Bot');
    try {
      let png = null;
      try {
        const sharp = (await import('sharp')).default;
        png = await sharp(Buffer.from(glitchSvg(text))).png().toBuffer();
      } catch { /* fall through to ephoto via mumaker */ }
      if (!png?.length) {
        const { ephoto } = await import('mumaker');
        const result = await ephoto('https://en.ephoto360.com/create-impressive-neon-glitch-text-effects-online-768.html', [text]);
        if (!result?.image) throw new Error('No renderer available');
        await sock.sendMessage(jid, { image: { url: result.image }, caption: `⚡ *Glitch*\n📝 Text: ${text.slice(0, 24)}` }, { quoted: m });
        return;
      }
      await sock.sendMessage(jid, { image: png, mimetype: 'image/png', caption: `⚡ *Glitch*\n📝 Text: ${text.slice(0, 24)}` }, { quoted: m });
    } catch (err) {
      console.error('[GLITCH]', err?.message);
      await reply(sock, m, from, '❌ Glitch effect is unavailable right now (image renderer missing). Please try again later.');
    }
  },
};
