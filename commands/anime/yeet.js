import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "yeet",
  alias: ["throw"],
  desc: "Anime yeet / throw reaction",
  category: "Anime",
  usage: ".yeet @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "yeet", ({ sender, target, tag }) => `💨 *YEET!* 💨\n${tag(target)} got yeeted! 🤖🚀`);
  },
};
