// commands/utility/shorturl.js — TinyURL with is.gd fallback (free, no key). Public URLs only.
import { assertPublicHttpUrl, fetchWithTimeout, reply } from '../../lib/publicNet.js';
async function shorten(url) {
  for (const endpoint of [
    `https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`,
    `https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`,
  ]) {
    try {
      const res = await fetchWithTimeout(endpoint, {}, 12000);
      const text = (await res.text()).trim();
      if (res.ok && /^https?:\/\/\S+$/.test(text) && !/error/i.test(text)) return text;
    } catch { /* try next */ }
  }
  return null;
}
export default {
  name: 'shorturl', alias: ['tinyurl', 'shorten'], aliases: ['tinyurl', 'shorten'],
  description: '🔗 Shorten a long URL', category: 'utility', usage: 'shorturl <long URL>',
  async execute(sock, m, args, from) {
    const raw = String(args?.[0] || '').trim();
    if (!raw) return reply(sock, m, from, '🔗 *URL SHORTENER*\n\nUsage: shorturl <URL>\nExample: shorturl https://example.com/very/long/path');
    let url;
    try { url = await assertPublicHttpUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); }
    catch (err) { return reply(sock, m, from, `❌ ${err.message}. Only public http/https links can be shortened.`); }
    const short = await shorten(url.toString());
    if (!short) return reply(sock, m, from, '❌ URL shortening is unavailable right now. Please try again later.');
    await reply(sock, m, from, `✅ *URL Shortened!*\n\n🔗 *Short:* ${short}\n🌐 *Original:* ${url.toString()}`);
  },
};
