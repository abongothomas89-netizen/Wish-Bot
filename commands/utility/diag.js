// commands/utility/diag.js — anyone can run; shows how the bot sees
// this sender/chat. Built for the "owner ignored in group" diagnosis:
// if the owner can run this in the group, dispatch is reaching commands;
// the fields show prefix/mode/fromMe/owner detection for that message.
export default {
  name: 'diag',
  aliases: ['diagnose', 'whami'],
  description: 'Show prefix, mode and how the bot sees you in this chat',
  category: 'utility',
  usage: 'diag',

  async execute(sock, m, args, PREFIX, extra) {
    const jid = m.key.remoteJid || '';
    const isGroup = jid.endsWith('@g.us');
    const participant = m.key.participant || '';
    const participantKind = participant.endsWith('@lid')
      ? 'lid'
      : participant ? 'phone' : 'none';
    let isOwner = false;
    let isSudo = false;
    try { isOwner = !!extra?.isOwner?.(); } catch {}
    try { isSudo = !!extra?.isSudo?.(); } catch {}
    const prefix = extra?.isPrefixless ? '(none/prefixless)' : JSON.stringify(PREFIX ?? '.');
    const mode = process.env.BOT_MODE || 'public';
    const text =
      `🩺 *DIAG*\n` +
      `• Prefix: ${prefix}\n` +
      `• Mode: ${mode}\n` +
      `• Chat: ${isGroup ? 'group' : 'dm'}\n` +
      `• FromMe: ${!!m.key.fromMe}\n` +
      `• Participant: ${participantKind}\n` +
      `• Owner detected: ${isOwner ? 'yes ✅' : 'no ❌'}\n` +
      `• Sudo detected: ${isSudo ? 'yes' : 'no'}`;
    return sock.sendMessage(jid, { text }, { quoted: m });
  },
};
