import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "nom",
  alias: ["nibble", "bite"],
  desc: "Anime nom reaction",
  category: "Anime",
  usage: ".nom @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "nom", ({ sender, target, tag }) => `🍪 *NOM* 🍪\n${tag(target)} got nommed by ${tag(sender)}! 🤖`);
  },
};
