import { sendSubMenu, getBotName } from '../../lib/menuHelper.js';

export default {
  name: "animemenu",
  alias: ["anime", "amenu"],
  desc: "Shows anime reaction commands",
  category: "Anime",
  usage: ".animemenu",

  async execute(sock, m, args, PREFIX) {
    const jid = m.key.remoteJid;
    getBotName();

    const commandsText = `╭─⊷ *💖 AFFECTION & LOVE*
│
│  • hug
│  • cuddle
│  • kiss
│  • pat
│  • lick
│  • glomp
│  • wink
│  • highfive
│  • nom
│
└─⧭⊷ ╭─⊷ *😂 FUN & REACTIONS*
│
│  • awoo
│  • bully
│  • cringe
│  • cry
│  • dance
│  • yeet
│
╰─⊷

╭─⊷ *🔥 SPECIAL CHARACTERS*
│
│  • waifu
│  • neko
│  • megumin
│  • shinobu
│
╰─⊷

╭─⊷ *⚠️ MISC & ACTION*
│
│  • kill
│  • trap
│  • trap2
│
╰─⊷

╭─⊷ *🔞 NSFW (DM only)*
│
│  • bj
│  • trap2 nsfw
│
╰─⊷`;

    await sendSubMenu(sock, jid, '🌸 Anime Menu', commandsText, m, PREFIX);
  }
};
