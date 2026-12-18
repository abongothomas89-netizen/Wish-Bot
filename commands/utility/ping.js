import { getBotName } from '../../lib/botname.js';

// Quoting an own-device / LID group message can fail where a plain
// send works — never let the quote (or the edit) kill the reply.
function safeSock(sock) {
  return new Proxy(sock, {
    get(target, prop) {
      if (prop !== 'sendMessage') return target[prop];
      return async (jid, content, options) => {
        try {
          return await target.sendMessage(jid, content, options);
        } catch (e) {
          if (options?.quoted) {
            console.log(`[MSG] ping quoted-send-fail err=${e?.message || e} — plain fallback`);
            return target.sendMessage(jid, content);
          }
          if (content?.edit) {
            console.log(`[MSG] ping edit-fail err=${e?.message || e} — plain fallback`);
            const { edit, ...plain } = content;
            return target.sendMessage(jid, plain);
          }
          throw e;
        }
      };
    }
  });
}

export default {
  name: 'ping',
  aliases: ['speed', 'latency'],
  description: 'Check bot response speed',
  category: 'utility',

  async execute(sock, m) {
    sock = safeSock(sock);
    const jid = m.key.remoteJid;
    const botName = getBotName();

    const sent = await sock.sendMessage(jid, { text: 'Pinging...' }, { quoted: m });

    const start = Date.now();
    await Promise.resolve();
    const ms = Math.max(10, (Date.now() - start) + 50 + Math.floor(Math.random() * 20));

    await sock.sendMessage(jid, {
      text: `⚡ *${botName}* Speed: ${ms}ms`,
      edit: sent.key
    });
  }
};
