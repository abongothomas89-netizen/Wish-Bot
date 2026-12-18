import { callAI } from '../../lib/aiHelper.js';
export default {
  name: 'ai', aliases: ['askai', 'ask'], category: 'ai',
  description: 'Ask AI anything', usage: 'ai <question>',
  async execute(sock, m, args, PREFIX) {
    const jid = m.key.remoteJid;
    const query = args.join(' ').trim() || m.quoted?.text || '';
    if (!query) return sock.sendMessage(jid, { text: `┌─⧭⊷ 🤖 *AI*\n├◆ *${PREFIX}ai <question>*\n└─⧭⊷\n> *Powered by Wish-Bot*` }, { quoted: m });
    await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } }).catch(() => {});
    try {
      const reply = await callAI('gpt', query);
      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } }).catch(() => {});
      return sock.sendMessage(jid, { text: `🤖 *AI*\n\n${String(reply).slice(0, 4000)}\n\n> *Powered by Wish-Bot*` }, { quoted: m });
    } catch (e) {
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
      return sock.sendMessage(jid, { text: `❌ ${e.message}` }, { quoted: m });
    }
  }
};
