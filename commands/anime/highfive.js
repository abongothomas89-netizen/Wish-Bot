import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "highfive",
  alias: ["high5", "hi5", "hifive"],
  desc: "Anime highfive reaction",
  category: "Anime",
  usage: ".highfive @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "highfive", ({ sender, target, tag }) => `🙌 *HIGHFIVE* 🙌\n${tag(sender)} high-fived ${tag(target)}! 🤖`);
  },
};
