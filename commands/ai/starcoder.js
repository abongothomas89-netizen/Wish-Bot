import { callAI } from '../../lib/aiHelper.js';
import { getOwnerName } from '../../lib/menuHelper.js';

export default {
  name: 'starcoder',
  description: 'StarCoder code model',
  category: 'ai',
  aliases: ["star","starcode"],
  usage: 'starcoder [question]',

  async execute(sock, m, args, PREFIX) {
    const jid = m.key.remoteJid;
    let query = args.length > 0 ? args.join(' ') : (m.quoted?.text || '');

    if (!query) {
      return sock.sendMessage(jid, {
        text: `┌─⧭⊷ ⭐ *STARCODER AI*\n├◆ *${PREFIX}starcoder <question>*\n│  └⊷ StarCoder code model\n└─⧭⊷ \n> *Powered by Wish-Bot*`
      }, { quoted: m });
    }

    try {
      await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });

      let reply = await callAI('starcoder', query);
      if (reply.length > 4000) reply = reply.substring(0, 4000) + '\n\n_...(truncated)_';

      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });
      await sock.sendMessage(jid, {
        text: `⭐ *STARCODER AI*\n\n${reply}\n\n> *Powered by Wish-Bot*`
      }, { quoted: m });

    } catch (err) {
      console.error('[STARCODER] Error:', err.message);
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
      await sock.sendMessage(jid, { text: `❌ *starcoder AI Error*\n\n${err.message}\n\nPlease try again later.` }, { quoted: m });
    }
  }
};
