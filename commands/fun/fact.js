// commands/fun/fact.js — uselessfacts (free, no key).
import { fetchJson, reply } from '../../lib/publicNet.js';
export default {
  name: 'fact', alias: ['facts', 'randomfact'], aliases: ['facts', 'randomfact'],
  description: '🧠 Random fact', category: 'fun', usage: 'fact',
  async execute(sock, m, args, from) {
    try {
      const d = await fetchJson('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en', {}, 12000);
      if (!d?.text || typeof d.text !== 'string') throw new Error('Bad payload');
      await reply(sock, m, from, `🧠 *Did you know?*\n\n${d.text.trim()}${d.source ? `\n\n— Source: ${d.source}` : ''}`);
    } catch (err) {
      console.error('[FACT]', err?.message);
      await reply(sock, m, from, '❌ Facts are unavailable right now. Please try again later.');
    }
  },
};
