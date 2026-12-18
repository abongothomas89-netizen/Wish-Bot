// commands/images/image.js — Openverse image search (free, no key, CC-licensed).
// Adds the missing `gimage` alias. Downloaded URLs are SSRF-checked + size-capped.
import { assertPublicHttpUrl, fetchJson, fetchWithTimeout, reply } from '../../lib/publicNet.js';

async function downloadImage(rawUrl) {
  const url = await assertPublicHttpUrl(rawUrl);
  const res = await fetchWithTimeout(url.toString(), {
    headers: { accept: 'image/*', 'user-agent': 'Mozilla/5.0 Wish-Bot' },
  }, 15000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ct = res.headers.get('content-type') || '';
  if (!ct.startsWith('image/')) throw new Error('Not an image');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) throw new Error('Image too small');
  if (buf.length > 5 * 1024 * 1024) throw new Error('Image too large');
  return { buffer: buf, mime: ct.split(';')[0] };
}

export default {
  name: 'image',
  alias: ['gimage', 'gimages', 'img', 'pic', 'photo', 'searchimage'],
  aliases: ['gimage', 'gimages', 'img', 'pic', 'photo', 'searchimage'],
  category: 'Search',
  description: 'Search and download images from the web',
  usage: 'gimage <query>',
  async execute(sock, m, args, from) {
    const jid = typeof from === 'string' && from.includes('@') ? from : m?.key?.remoteJid;
    let query = (args || []).join(' ').trim() || String(m?.quoted?.text || '').trim();
    let limit = 3;
    const limitMatch = query.match(/-limit\s+(\d+)/i);
    if (limitMatch) { limit = Math.min(Math.max(parseInt(limitMatch[1], 10), 1), 5); query = query.replace(limitMatch[0], '').trim(); }
    if (!query) return reply(sock, m, from, '📸 *IMAGE SEARCH*\n\nUsage: gimage <query>\nExample: gimage red fox');
    try {
      const data = await fetchJson(
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=${limit + 5}&filter_dead=false`, {}, 15000);
      const results = (data?.results || []).filter((r) => typeof r.url === 'string' && r.url.startsWith('http'));
      if (!results.length) return reply(sock, m, from, `❌ No images found for "${query}". Try different keywords.`);
      let sent = 0;
      for (const r of results) {
        if (sent >= limit) break;
        try {
          const img = await downloadImage(r.url);
          sent++;
          const credit = [r.title, r.creator && `by ${r.creator}`, r.license && `CC ${String(r.license).toUpperCase()}`].filter(Boolean).join(' · ');
          await sock.sendMessage(jid, {
            image: img.buffer, mimetype: img.mime,
            caption: `📸 *${sent}/${limit}* — "${query}"${credit ? `\n📌 ${credit}` : ''}\n🔍 via Openverse`,
          }, { quoted: m });
        } catch { /* skip dead/unsafe result */ }
      }
      if (!sent) return reply(sock, m, from, `❌ Found results for "${query}" but none could be downloaded. Try again shortly.`);
    } catch (err) {
      console.error('[GIMAGE]', err?.message);
      await reply(sock, m, from, '❌ Image search is unavailable right now. Please try again later.');
    }
  },
};
