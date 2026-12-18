import { isOwner, quotedContext } from '../../lib/wolfFeatures.js';

export default {
  name: 'unpin',
  aliases: ['unpinmessage', 'unpinmsg'],
  description: 'Unpin a replied message (owner only, app-state)',
  category: 'group',
  ownerOnly: true,
  usage: 'unpin (reply to pinned message)',
  async execute(sock, msg, args = [], PREFIX = '.', extra = {}) {
    const jid = msg.key.remoteJid;
    const send = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    if (!isOwner(extra, msg)) return send('❌ Owner only.');
    const ctx = quotedContext(msg);
    if (!ctx?.stanzaId) return send(`⚠️ Reply to the pinned message with ${PREFIX}unpin`);
    const botIds = [sock.user?.id, sock.user?.lid].filter(Boolean);
    const key = { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant, fromMe: botIds.includes(ctx.participant) };
    try {
      let done = false;
      if (typeof sock.unpinMessage === 'function') {
        try { await sock.unpinMessage(jid, key); done = true; } catch (e) { console.error('[unpin] native failed, fallback:', e.message); }
      }
      // wolfsocket 1.0.1: { pin: key, type: 2 } (UNPIN_FOR_ALL); { pinInChat } -> Invalid media type
      if (!done) await sock.sendMessage(jid, { pin: key, type: 2 });
      return send('📌 Message unpinned.');
    } catch (e) {
      return send(`❌ Unpin failed: ${e.message}`);
    }
  },
};
