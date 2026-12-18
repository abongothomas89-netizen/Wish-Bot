import { callAI } from '../../lib/aiHelper.js';
import { getOwnerName } from '../../lib/menuHelper.js';

export default {
  name: 'tinyllama',
  description: 'TinyLlama compact model',
  category: 'ai',
  aliases: ["tiny","tinyai"],
  usage: 'tinyllama [question]',

  async execute(sock, m, args, PREFIX) {
    const jid = m.key.remoteJid;
    let query = args.length > 0 ? args.join(' ') : (m.quoted?.text || '');

    if (!query) {
      return sock.sendMessage(jid, {
        text: `┌─⧭⊷ 🐭 *TINYLLAMA AI*\n├◆ *${PREFIX}tinyllama <question>*\n│  └⊷ TinyLlama compact model\n└─⧭⊷ \n> *Powered by Wish-Bot*`
      }, { quoted: m });
    }

    try {
      await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });

      let reply = await callAI('tinyllama', query);
      if (reply.length > 4000) reply = reply.substring(0, 4000) + '\n\n_...(truncated)_';

      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });
      await sock.sendMessage(jid, {
        text: `🐭 *TINYLLAMA AI*\n\n${reply}\n\n> *Powered by Wish-Bot*`
      }, { quoted: m });

    } catch (err) {
      console.error('[TINYLLAMA] Error:', err.message);
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
      await sock.sendMessage(jid, { text: `❌ *tinyllama AI Error*\n\n${err.message}\n\nPlease try again later.` }, { quoted: m });
    }
  }
};
