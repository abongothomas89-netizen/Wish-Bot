import { isOwner } from '../../lib/wolfFeatures.js';
import { safeModify } from '../../lib/safe-modify.js';
import { setMuted, isMuted } from '../../lib/chat-state.js';

const DURATIONS = { '1h': 3600e3, '8h': 8 * 3600e3, '1d': 86400e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3, always: 365 * 86400e3 };

export default {
  name: 'mutechat',
  aliases: ['chatmute'],
  description: 'Mute this chat in WhatsApp app-state (owner only)',
  category: 'owner',
  ownerOnly: true,
  usage: 'mutechat [1h|8h|1d|7d|30d|always]',
  async execute(sock, msg, args = [], PREFIX = '.', extra = {}) {
    const jid = msg.key.remoteJid;
    const send = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    if (!isOwner(extra, msg)) return send('❌ Owner only.');
    if (String(args[0]||'').toLowerCase()==='status') return send(`🔇 Chat is currently *${isMuted(jid)?'muted':'not muted'}*.`);
    if (!args[0] || ['help','usage'].includes(String(args[0]).toLowerCase())) return send(`🔇 Usage: ${PREFIX}mutechat <${Object.keys(DURATIONS).join('|')}>\nExample: ${PREFIX}mutechat 8h`);
    const label = String(args[0]).toLowerCase();
    const ms = DURATIONS[label];
    if (!ms) return send(`Usage: ${PREFIX}mutechat <${Object.keys(DURATIONS).join('|')}>`);
    try {
      const until = Date.now() + ms;
      await safeModify(sock, { mute: until }, jid);
      try { setMuted(jid, until); } catch {}
      return send(`🔇 Chat muted for ${label} (app-state). ${PREFIX}unmutechat to undo.`);
    } catch (e) {
      return send(`❌ Mute failed: ${e.message}`);
    }
  },
};
