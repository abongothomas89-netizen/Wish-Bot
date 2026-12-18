import { sendAnime } from '../../lib/animeReaction.js';

const TYPES = ['bear', 'cat', 'dog', 'tight', 'warm', 'gentle'];
const stats = new Map();

export default {
  name: "hug",
  alias: ["hugme", "hugs", "embrace"],
  desc: "Send different hugs to someone!",
  category: "Anime",
  usage: ".hug @user\n.hug [type]\n.hug types\n.hug stats",
  async execute(sock, m, args = []) {
    const jid = m.key.remoteJid;
    const sender = m.key.participant || jid;
    const arg = (args[0] || '').toLowerCase();
    if (arg === 'types') {
      return sock.sendMessage(jid, { text: `🤗 Hug types: ${TYPES.join(', ')}` }, { quoted: m });
    }
    if (arg === 'stats') {
      return sock.sendMessage(jid, { text: `🤗 You've sent ${stats.get(sender) || 0} hugs.` }, { quoted: m });
    }
    const type = TYPES.includes(arg) ? arg : null;
    stats.set(sender, (stats.get(sender) || 0) + 1);
    return sendAnime(sock, m, 'hug', ({ sender: s, target, tag }) =>
      `🤗 *${type ? type.toUpperCase() + ' ' : ''}HUG* 🤗\n${tag(target)} got a hug from ${tag(s)}! 🤖❤️`);
  },
};
