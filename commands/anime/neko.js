import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "neko",
  alias: ["nekopic"],
  desc: "Get a random anime neko image",
  category: "Anime",
  usage: ".neko",
  async execute(sock, m) {
    return sendAnime(sock, m, "neko", ({ sender, target, tag }) => `🤖 *NEKO* 🤖\nHere's a cute neko for you 😺✨`);
  },
};
