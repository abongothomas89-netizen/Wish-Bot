import { THEME_COLORS, isGroupAdmin, isOwner } from '../../lib/wolfFeatures.js';
import { setChatColorScheme, clearChatTheme } from '../../lib/chatTheme.js';

export default {
  name: 'theme',
  aliases: ['chatheme', 'colorscheme'],
  description: 'Set chat colour theme for everyone',
  category: 'group',
  usage: 'theme <royal-blue|red|emerald|green|pink|purple|default|reset>',
  async execute(sock, msg, args = [], PREFIX = '.', extra = {}) {
    const jid = msg.key.remoteJid;
    const send = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    const isGroup = jid.endsWith('@g.us');
    if (isGroup && !(await isGroupAdmin(sock, jid, msg, extra))) return send('❌ Admins/owner only.');
    if (!isGroup && !isOwner(extra, msg)) return send('❌ Owner only in DM.');
    const choice = String(args[0] || '').toLowerCase();
    if (!choice || choice === 'list') return send(`🎨 *Chat theme*\nUsage: ${PREFIX}theme <${THEME_COLORS.join('|')}|reset>`);
    try {
      if (choice === 'reset' || choice === 'clear') {
        await clearChatTheme(sock, jid);
        return send('🎨 Chat theme cleared for everyone.');
      }
      if (!THEME_COLORS.includes(choice)) return send(`❌ Unknown colour. Choose: ${THEME_COLORS.join(', ')}`);
      await setChatColorScheme(sock, jid, choice);
      return send(`🎨 Theme set to *${choice}* for everyone — check the chat appearance.`);
    } catch (e) {
      return send(`❌ Theme failed: ${e.message}`);
    }
  },
};
