import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "kiss",
  alias: ["kisses", "smooch"],
  desc: "Anime kiss reaction",
  category: "Anime",
  usage: ".kiss @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "kiss", ({ sender, target, tag }) => `💋 *KISS* 💋\n${tag(target)} got a kiss from ${tag(sender)}! 💘`);
  },
};
