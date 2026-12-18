import { sendAnime, sendNsfw } from '../../lib/animeReaction.js';

export default {
  name: "trap2",
  alias: ["trapchar"],
  desc: "Send random anime character images (NSFW in DM only)",
  category: "Anime",
  usage: ".trap2 [sfw/nsfw]",
  async execute(sock, m, args = []) {
    if ((args[0] || '').toLowerCase() === 'nsfw') {
      return sendNsfw(sock, m, 'trap', () => `🔞 *NSFW Trap* 🔞\nHere's a trap character for you! 🤖`);
    }
    return sendAnime(sock, m, 'trap', () => `✨ *TRAP* ✨\nRandom anime character for you! 🤖`);
  },
};
