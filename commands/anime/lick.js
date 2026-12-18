import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "lick",
  alias: ["licking", "slurp"],
  desc: "Anime lick reaction",
  category: "Anime",
  usage: ".lick @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "lick", ({ sender, target, tag }) => `👅 *LICK* 👅\n${tag(target)} got licked by ${tag(sender)}! 💦`);
  },
};
