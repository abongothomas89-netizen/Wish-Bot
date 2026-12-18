// commands/fun/8ball.js — local Magic 8-Ball, no API.
import { reply } from '../../lib/publicNet.js';
const ANSWERS = [
  'It is certain.', 'It is decidedly so.', 'Without a doubt.', 'Yes — definitely.',
  'You may rely on it.', 'As I see it, yes.', 'Most likely.', 'Outlook good.',
  'Yes.', 'Signs point to yes.', 'Reply hazy, try again.', 'Ask again later.',
  'Better not tell you now.', 'Cannot predict now.', 'Concentrate and ask again.',
  "Don't count on it.", 'My reply is no.', 'My sources say no.', 'Outlook not so good.',
  'Very doubtful.',
];
export default {
  name: '8ball', alias: ['eightball', 'magic8ball'], aliases: ['eightball', 'magic8ball'],
  description: '🎱 Magic 8-Ball', category: 'fun', usage: '8ball <question>',
  async execute(sock, m, args, from) {
    const q = (args || []).join(' ').trim();
    if (!q) return reply(sock, m, from, '🎱 *MAGIC 8-BALL*\n\nUsage: 8ball <question>\nExample: 8ball Will today be a good day?');
    const answer = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
    await reply(sock, m, from, `🎱 *Magic 8-Ball*\n\n❓ ${q}\n🔮 ${answer}`);
  },
};
