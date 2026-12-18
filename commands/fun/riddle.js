// commands/fun/riddle.js — riddles-api (free, no key). Answer kept per-chat in memory.
import { fetchJson, jidOf, reply } from '../../lib/publicNet.js';
const pending = new Map(); // jid -> { answer, at }
export default {
  name: 'riddle', alias: ['riddles'], aliases: ['riddles'],
  description: '🤔 Random riddle (riddle answer to reveal)', category: 'fun', usage: 'riddle [answer]',
  async execute(sock, m, args, from) {
    const jid = jidOf(m, from);
    if (String(args?.[0] || '').toLowerCase() === 'answer') {
      const p = pending.get(jid);
      if (!p) return reply(sock, m, from, '🤔 No riddle waiting. Send *riddle* first.');
      pending.delete(jid);
      return reply(sock, m, from, `💡 *Answer:* ${p.answer}`);
    }
    try {
      const d = await fetchJson('https://riddles-api.vercel.app/random', {}, 12000);
      if (!d?.riddle || !d?.answer) throw new Error('Bad payload');
      pending.set(jid, { answer: String(d.answer), at: Date.now() });
      await reply(sock, m, from, `🤔 *Riddle*\n\n${String(d.riddle).trim()}\n\nThink you know it? Send *riddle answer* to reveal.`);
    } catch (err) {
      console.error('[RIDDLE]', err?.message);
      await reply(sock, m, from, '❌ Riddles are unavailable right now. Please try again later.');
    }
  },
};
