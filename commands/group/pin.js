import * as baileys from 'wolfsocket';
import { isGroupAdmin, quotedContext } from '../../lib/wolfFeatures.js';
const { proto } = baileys;

export default {
  name: 'pin',
  alias: ['pinmessage', 'pinmsg'],
  description: 'Pin a replied message in the group',
  category: 'group',

  async execute(sock, msg, args = [], PREFIX = '.', extra = {}) {
    const jid = msg.key.remoteJid;

    if (!jid.endsWith('@g.us')) {
      return sock.sendMessage(jid, { text: '❌ This command only works in groups.' }, { quoted: msg });
    }

    const quotedKey = quotedContext(msg);
    const quoted = quotedKey?.quotedMessage;

    if (!quoted || !quotedKey?.stanzaId) {
      return sock.sendMessage(jid, {
        text: '⚠️ *Reply to a message* to pin it.\nExample: reply to any message with *.pin*'
      }, { quoted: msg });
    }

    if (!(await isGroupAdmin(sock, jid, msg, extra))) {
      return sock.sendMessage(jid, { text: '❌ Admins/owner only.' }, { quoted: msg });
    }
    const durations = { '24h': 86400, '1d': 86400, '7d': 604800, '30d': 2592000 };
    const duration = durations[String(args[0] || '7d').toLowerCase()];
    if (!duration) {
      return sock.sendMessage(jid, { text: `Usage: reply + ${PREFIX}pin [24h|7d|30d]` }, { quoted: msg });
    }
    try {
      await sock.sendMessage(jid, { react: { text: '⏳', key: msg.key } });

      const botId = sock.user?.id?.split(':')[0] + '@s.whatsapp.net';
      const botLid = sock.user?.lid;
      const participant = quotedKey.participant;
      const isFromMe = participant === botId || participant === sock.user?.id || participant === botLid;

      const pinnedMsgKey = {
        remoteJid: jid,
        fromMe: isFromMe,
        id: quotedKey.stanzaId,
        participant: participant
      };

      // Prefer wolfsocket pinMessage (duration-aware); validate quoted
      // message exists first — pinning a non-existent message can flag
      // the account (wolfsocket docs warning).
      let pinned = false;
      if (typeof sock.pinMessage === 'function') {
        try { await sock.pinMessage(jid, pinnedMsgKey, duration); pinned = true; }
        catch (e) { console.error('[pin] native failed, fallback:', e.message); }
      }
      if (!pinned) {
        // wolfsocket 1.0.1 has NO sock.pinMessage (added in 1.1.0, which
        // breaks owner-in-group). Its generateWAMessageContent only
        // recognises { pin: key, type, time }; the old { pinInChat: {...} }
        // shape fell through to media handling -> "Invalid media type".
        await sock.sendMessage(jid, {
          pin: pinnedMsgKey,
          type: proto?.Message?.PinInChatMessage?.Type?.PIN_FOR_ALL ?? 1,
          time: duration
        });
      }

      await sock.sendMessage(jid, { react: { text: '📌', key: msg.key } });
      await sock.sendMessage(jid, {
        text: '📌 *Message pinned!*\nThe message has been pinned for all group members.'
      }, { quoted: msg });

    } catch (err) {
      console.error('[pin]', err.message);
      await sock.sendMessage(jid, { react: { text: '❌', key: msg.key } });
      await sock.sendMessage(jid, { text: `❌ Failed to pin message: ${err.message}` }, { quoted: msg });
    }
  }
};
