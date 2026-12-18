import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "waifu",
  alias: ["waifupic"],
  desc: "Get a random anime waifu image",
  category: "Anime",
  usage: ".waifu",
  async execute(sock, m) {
    return sendAnime(sock, m, "waifu", ({ sender, target, tag }) => `🤖 *WAIFU* 🤖\nRandom anime waifu for you ✨`);
  },
};
