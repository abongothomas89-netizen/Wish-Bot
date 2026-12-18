import { isArchived, setArchived } from '../../lib/chat-state.js';
import { safeModify } from '../../lib/safe-modify.js';
import { isOwner } from '../../lib/wolfFeatures.js';

export default {
  name: 'archive',
  alias: ['archivechat', 'archivegroup', 'unarchive', 'unarchivechat', 'unarchivegroup'],
  description: 'Archive or unarchive the current chat',
  category: 'group',

  async execute(sock, msg, args, PREFIX = '.', extra = {}) {
    const jid = msg.key.remoteJid;

    if (!isOwner(extra, msg)) {
      return sock.sendMessage(jid, { text: '❌ Owner only (app-state).' }, { quoted: msg });
    }
    try {
      await sock.sendMessage(jid, { react: { text: '⏳', key: msg.key } });

      const currently = isArchived(jid);
      const arg = String(args?.[0] || '').toLowerCase();
      if (['help','usage','status'].includes(arg)) {
        return sock.sendMessage(jid, { text: `📦 Chat is currently *${currently ? 'archived' : 'not archived'}*.\nUsage: ${PREFIX}archive | ${PREFIX}archive on | ${PREFIX}archive off | ${PREFIX}unarchive` }, { quoted: msg });
      }
      const invoked = String(msg.message?.conversation || msg.message?.extendedTextMessage?.text || '');
      const shouldArchive = ['off','unarchive','false'].includes(arg) || invoked.includes('unarchive') ? false
        : ['on','archive','true'].includes(arg) ? true : !currently;

      const lastMessages = [{
        key: msg.key,
        messageTimestamp: msg.messageTimestamp
      }];

      if (typeof sock.archiveChat === 'function') {
        try { await sock.archiveChat(jid, shouldArchive, lastMessages); }
        catch { await safeModify(sock, { archive: shouldArchive, lastMessages }, jid); }
      } else {
        await safeModify(sock, { archive: shouldArchive, lastMessages }, jid);
      }

      setArchived(jid, shouldArchive); // only after app-state success
      await sock.sendMessage(jid, { react: { text: shouldArchive ? '📦' : '📂', key: msg.key } });
      await sock.sendMessage(jid, {
        text: shouldArchive
          ? '📦 *Chat archived!*\nThis group has been moved to archived chats.'
          : '📂 *Chat unarchived!*\nThis group has been restored from archived chats.'
      }, { quoted: msg });

    } catch (err) {
      console.error('[archive]', err.message);
      await sock.sendMessage(jid, { react: { text: '❌', key: msg.key } });
      await sock.sendMessage(jid, { text: `❌ Failed: ${err.message}` }, { quoted: msg });
    }
  }
};
