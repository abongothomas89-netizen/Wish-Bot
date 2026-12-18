import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "cuddle",
  alias: ["snuggle"],
  desc: "Cuddle someone with an anime reaction",
  category: "Anime",
  usage: ".cuddle @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "cuddle", ({ sender, target, tag }) => `🤗 *CUDDLES* 🤗\n${tag(target)} gets a warm cuddle 🤖❤️`);
  },
};
