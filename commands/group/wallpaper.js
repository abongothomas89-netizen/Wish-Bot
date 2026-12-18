import { downloadContentFromMessage } from 'wolfsocket';
import { isGroupAdmin, isOwner, quotedContext } from '../../lib/wolfFeatures.js';
import { setChatWallpaper, resetChatWallpaper } from '../../lib/chatTheme.js';

export default {
  name: 'wallpaper',
  aliases: ['chatwallpaper', 'setwallpaper'],
  description: 'Set chat wallpaper for everyone from replied image',
  category: 'group',
  usage: 'wallpaper (reply to image) | wallpaper <image-url> | wallpaper reset',
  async execute(sock, msg, args = [], PREFIX = '.', extra = {}) {
    const jid = msg.key.remoteJid;
    const send = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    const isGroup = jid.endsWith('@g.us');
    if (isGroup && !(await isGroupAdmin(sock, jid, msg, extra))) return send('❌ Admins/owner only.');
    if (!isGroup && !isOwner(extra, msg)) return send('❌ Owner only in DM.');
    try {
      if (String(args[0] || '').toLowerCase() === 'reset') {
        await resetChatWallpaper(sock, jid);
        return send('🖼️ Wallpaper reset to default for everyone.');
      }
      const quoted = quotedContext(msg)?.quotedMessage;
      const img = quoted?.imageMessage;
      const url = args.find((a) => /^https?:\/\//.test(a));
      if (!img && !url) return send(`🖼️ Reply to an image with ${PREFIX}wallpaper, or ${PREFIX}wallpaper <image-url>, or ${PREFIX}wallpaper reset`);
      let image = url ? { url } : null;
      if (img) {
        const stream = await downloadContentFromMessage(img, 'image');
        const chunks = [];
        for await (const c of stream) chunks.push(c);
        image = Buffer.concat(chunks);
      }
      await setChatWallpaper(sock, jid, image);
      return send('🖼️ Wallpaper set for everyone — check the chat background.');
    } catch (e) {
      return send(`❌ Wallpaper failed: ${e.message}`);
    }
  },
};
