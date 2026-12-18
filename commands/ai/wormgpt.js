import axios from 'axios';
import { getOwnerName } from '../../lib/menuHelper.js';

const API_KEY = (process.env.WORMGPT_API_KEY || '').trim();
const API_URL = 'https://apix.wolvarex.com/api/ai/wormgpt';

export default {
  name: 'wormgpt',
  aliases: ['wgpt', 'worm', 'darkai'],
  description: 'Ask WormGPT AI',
  category: 'ai',

  async execute(sock, m, args, PREFIX) {
    if (!API_KEY) {
      return sock.sendMessage(m.key.remoteJid, { text: 'Set WORMGPT_API_KEY to enable this command.' }, { quoted: m });
    }
    const jid = m.key.remoteJid;
    const query = args.length > 0
      ? args.join(' ')
      : (m.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation || '');

    if (!query) {
      return sock.sendMessage(jid, {
        text: `┌─⧭⊷ 🐛 *WORMGPT AI*\n├◆ *${PREFIX}wormgpt <question>*\n│  └⊷ WormGPT AI assistant\n└─⧭⊷ \n> *Powered by Wish-Bot*`
      }, { quoted: m });
    }

    try {
      await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });

      const { data } = await axios.get(API_URL, {
        params: { q: query, key: API_KEY },
        timeout: 30000
      });

      const reply = data?.result || data?.response || data?.answer || data?.text || data?.message;
      if (!reply) throw new Error('Empty response from API');

      const output = reply.length > 4000 ? reply.substring(0, 4000) + '\n_(truncated)_' : reply;

      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });
      await sock.sendMessage(jid, {
        text: `🐛 *WormGPT*\n\n${output}\n\n> *Powered by Wish-Bot*`
      }, { quoted: m });

    } catch (err) {
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
      await sock.sendMessage(jid, {
        text: `❌ *WormGPT failed*\n${err.message}`
      }, { quoted: m });
    }
  }
};
