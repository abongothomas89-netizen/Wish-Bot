import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "glomp",
  alias: ["tacklehug", "pounce", "flyinghug"],
  desc: "Anime glomp reaction - enthusiastic tackle hug",
  category: "Anime",
  usage: ".glomp @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "glomp", ({ sender, target, tag }) => `💥 *GLOMP* 💥\n${tag(target)} got glomped by ${tag(sender)}! 🤖`);
  },
};
