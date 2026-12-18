// commands/fun/quran.js — AlQuran Cloud (free, no key): Arabic + English (Asad).
import { fetchJson, reply } from '../../lib/publicNet.js';
export default {
  name: 'quran', alias: ['ayah', 'versequran'], aliases: ['ayah', 'versequran'],
  description: '📖 Random Quran ayah, or a specific surah:ayah', category: 'fun',
  usage: 'quran [surah:ayah]',
  async execute(sock, m, args, from) {
    const ref = String(args?.[0] || '').trim();
    let target;
    if (!ref) target = String(1 + Math.floor(Math.random() * 6236));
    else if (/^\d{1,3}:\d{1,3}$/.test(ref)) target = ref;
    else if (/^\d{1,4}$/.test(ref) && +ref >= 1 && +ref <= 6236) target = ref;
    else return reply(sock, m, from, '📖 *QURAN*\n\nUsage: quran (random ayah)\nOr: quran 2:255');
    try {
      const data = await fetchJson(
        `https://api.alquran.cloud/v1/ayah/${encodeURIComponent(target)}/editions/quran-uthmani,en.asad`, {}, 15000);
      const [ar, en] = Array.isArray(data?.data) ? data.data : [];
      if (!ar?.text || !en?.text || !en.surah) return reply(sock, m, from, '❌ That ayah could not be found. Example: quran 2:255');
      await reply(sock, m, from,
        `📖 *Quran — ${en.surah.englishName} (${en.surah.number}:${en.numberInSurah})*\n\n${ar.text}\n\n"${en.text}"\n\n— Surah ${en.surah.englishName}, Ayah ${en.numberInSurah}`);
    } catch (err) {
      console.error('[QURAN]', err?.message);
      await reply(sock, m, from, '❌ Quran lookup is unavailable right now. Please try again later.');
    }
  },
};
