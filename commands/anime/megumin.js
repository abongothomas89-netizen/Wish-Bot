import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "megumin",
  alias: ["explosion"],
  desc: "Get a random anime waifu image (Megumin source unavailable)",
  category: "Anime",
  usage: ".megumin",
  async execute(sock, m) {
    return sendAnime(sock, m, "megumin", ({ sender, target, tag }) => `💥 *EXPLOSION* 💥\nMegumin source is down — random waifu instead! 🔥🤖`);
  },
};
