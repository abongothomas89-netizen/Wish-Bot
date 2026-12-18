import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "shinobu",
  alias: ["kochou", "butterfly"],
  desc: "Get a random anime waifu image (Shinobu source unavailable)",
  category: "Anime",
  usage: ".shinobu",
  async execute(sock, m) {
    return sendAnime(sock, m, "shinobu", ({ sender, target, tag }) => `🦋 *SHINOBU* 🦋\nShinobu source is down — random waifu instead! ✨🤖`);
  },
};
