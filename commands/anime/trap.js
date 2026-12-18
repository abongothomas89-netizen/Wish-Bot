import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "trap",
  alias: ["astolfo", "otokonoko", "femboy"],
  desc: "Send random anime character images",
  category: "Anime",
  usage: ".trap",
  async execute(sock, m) {
    return sendAnime(sock, m, "trap", ({ sender, target, tag }) => `✨ *TRAP* ✨\nRandom anime character for you! 🤖`);
  },
};
