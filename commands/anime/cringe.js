import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "cringe",
  alias: ["cringing", "cringey", "awkward", "facepalm"],
  desc: "Anime cringe reaction",
  category: "Anime",
  usage: ".cringe @user or .cringe",
  async execute(sock, m) {
    return sendAnime(sock, m, "cringe", ({ sender, target, tag }) => `😬 *CRINGE* 😬\n${tag(sender)} is cringing! 🤖`);
  },
};
