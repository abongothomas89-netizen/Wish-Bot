import { sendNsfw } from '../../lib/animeReaction.js';

export default {
  name: "bj",
  alias: ["head", "oral"],
  desc: "NSFW bj reaction (DM only)",
  category: "NSFW",
  usage: ".bj @user",
  nsfw: true,
  async execute(sock, m) {
    return sendNsfw(sock, m, 'bj', ({ target, tag }) =>
      `💋 *NSFW Bj* 💋\n${tag(target)} is getting some oral action! 🤖🔥`);
  },
};
