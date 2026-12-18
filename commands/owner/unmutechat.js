import { isOwner } from '../../lib/wolfFeatures.js';
import { safeModify } from '../../lib/safe-modify.js';
import { setMuted } from '../../lib/chat-state.js';

export default {
  name: 'unmutechat',
  aliases: ['chatunmute'],
  description: 'Unmute this chat in WhatsApp app-state (owner only)',
  category: 'owner',
  ownerOnly: true,
  usage: 'unmutechat',
  async execute(sock, msg, args = [], PREFIX = '.', extra = {}) {
    const jid = msg.key.remoteJid;
    const send = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    if (!isOwner(extra, msg)) return send('❌ Owner only.');
    try {
      await safeModify(sock, { mute: null }, jid);
      try { setMuted(jid, null); } catch {}
      return send('🔊 Chat unmuted.');
    } catch (e) {
      return send(`❌ Unmute failed: ${e.message}`);
    }
  },
};
