// commands/games/emojimix.js — mix two emojis (Google Emoji Kitchen).
//
// Old version called iamtkm.vercel.app/tools/emojimix, which now 404s.
// New source: emoji-mixer (optionalDependency, MIT, audited: tiny code +
// compatibility data, no network/fs/eval) maps a pair to Google's
// gstatic Emoji Kitchen PNG URL locally; we download + validate the PNG.
// Dynamic import so a missing optional dep never breaks boot/command load.
import { downloadMedia, convertToSticker } from '../../lib/animeReaction.js';

let mixerPromise = null;
function loadMixer() {
  if (!mixerPromise) {
    mixerPromise = import('emoji-mixer')
      .then(m => m.default || m)
      .catch(() => null);
  }
  return mixerPromise;
}

// Split args into exactly two emoji graphemes. Accepts:
//   emojimix 😂 😭 | emojimix 😂+😭 | emojimix 😂😭 | sticker/-s variants
export function parseEmojimixArgs(args) {
  const list = [...(args || [])];
  let makeSticker = false;
  if (list.length && /^(sticker|-s)$/i.test(list[0])) {
    makeSticker = true;
    list.shift();
  }
  const joined = list.join('').replace(/\+/g, '');
  const graphemes = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(joined)].map(s => s.segment)
    : [...joined];
  const emojis = graphemes.filter(g => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g));
  return { makeSticker, emoji1: emojis[0] || null, emoji2: emojis[1] || null };
}

export default {
  name: 'emojimix',
  description: 'Mix two emojis together (Emoji Kitchen) or make a sticker',
  category: 'games',
  aliases: ['mixemoji', 'emojifuse', 'emojisticker', 'emix'],
  usage: 'emojimix 😂 😭 | emojimix sticker ❤️ ⭐',

  async execute(sock, m, args, PREFIX) {
    const jid = m.key.remoteJid;
    const P = PREFIX || '.';
    const help =
      `🎭 *EMOJI MIX*\n\n` +
      `• \`${P}emojimix 😂 😭\` — mixed emoji image\n` +
      `• \`${P}emojimix sticker ❤️ ⭐\` — as sticker\n` +
      `• \`${P}emojimix 🐱+🐶\` — plus form works too\n\n` +
      `Not every pair has a mix — try faces, hearts, animals, food.`;

    if (!args?.length || /^help$/i.test(args[0])) {
      return sock.sendMessage(jid, { text: help }, { quoted: m });
    }

    const { makeSticker, emoji1, emoji2 } = parseEmojimixArgs(args);
    if (!emoji1 || !emoji2) {
      return sock.sendMessage(jid, {
        text: `❌ *Need two emojis!*\n\n${help}`,
      }, { quoted: m });
    }

    try {
      const getEmojiMixUrl = await loadMixer();
      if (!getEmojiMixUrl) {
        return sock.sendMessage(jid, {
          text: '⚠️ Emoji mixer is not installed on this host yet. Restart/update the bot so it installs, then try again.',
        }, { quoted: m });
      }

      const url = getEmojiMixUrl(emoji1, emoji2);
      if (!url) {
        return sock.sendMessage(jid, {
          text: `😕 No Emoji Kitchen mix exists for ${emoji1} + ${emoji2}.\n\nTry e.g. \`${P}emojimix 😂 😭\`, \`${P}emojimix ❤️ ⭐\`, \`${P}emojimix 🐱 🐶\`, \`${P}emojimix 🔥 😃\``,
        }, { quoted: m });
      }

      const buffer = await downloadMedia(url);
      const isPng = buffer?.length > 100
        && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
      if (!isPng) {
        return sock.sendMessage(jid, {
          text: `⚠️ Couldn't download the mix for ${emoji1} + ${emoji2}. Try again in a bit.`,
        }, { quoted: m });
      }

      if (makeSticker) {
        const sticker = await convertToSticker(buffer, { fit: 'contain' });
        if (sticker?.length) {
          return sock.sendMessage(jid, { sticker }, { quoted: m });
        }
      }
      return sock.sendMessage(jid, {
        image: buffer,
        caption: `🎭 *Emoji Mix:* ${emoji1} + ${emoji2}\nUse \`${P}emojimix sticker ${emoji1} ${emoji2}\` for a sticker`,
      }, { quoted: m });
    } catch (error) {
      console.error('[EMOJIMIX]', error?.message || error);
      return sock.sendMessage(jid, {
        text: `❌ Failed to mix ${emoji1} + ${emoji2}. Try \`${P}emojimix 😂 😭\``,
      }, { quoted: m });
    }
  },
};
