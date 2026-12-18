import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "cry",
  alias: ["sad"],
  desc: "Anime crying reaction",
  category: "Anime",
  usage: ".cry",
  async execute(sock, m) {
    return sendAnime(sock, m, "cry", ({ sender, target, tag }) => `😢 *CRY* 😢\nSometimes even Wish-Bot feels sad… 🤖💔`);
  },
};
