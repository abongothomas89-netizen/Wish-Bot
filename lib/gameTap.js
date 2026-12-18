// lib/gameTap.js — tappable game screens via wolfbtns (optional dep).
// Tap ids are full command invocations (e.g. ".ttt move 5"); index.js
// dispatch extracts native-flow/list ids as message text, so taps route
// through the normal command pipeline. Missing wolfbtns or any send
// failure falls back to plain text with the same choices listed.
let wolfBtns = null;
try { if (['0','false','off','no'].includes(String(process.env.WOLFBTNS || '').toLowerCase())) throw new Error('WOLFBTNS=0'); wolfBtns = await import('wolfbtns'); } catch { wolfBtns = null; }

export function _setWolfBtnsForTest(v) { wolfBtns = v; }
export function tapAvailable() { return !!wolfBtns?.sendButtons; }

// choices: [{label, id, description?}] ; sections optional grouping for list
export async function sendTapScreen(sock, jid, { text, footer = '🤖 Wish-Bot Bot', choices = [], sections = null, listTitle = '🎮 Tap to play', mentions, quoted } = {}) {
  const fallback = async () => {
    const all = [...(sections ? sections.flatMap(sec => sec.rows || []) : []), ...choices];
    const lines = all.length ? `\n\n👉 ${all.map(c => `\`${c.id}\``).join('  ')}` : '';
    return sock.sendMessage(jid, { text: text + lines, ...(mentions ? { mentions } : {}) }, quoted ? { quoted } : undefined);
  };
  if (!tapAvailable() || (!choices.length && !sections)) return fallback();
  try {
    let buttons;
    if (sections) {
      buttons = [wolfBtns.btn.list(listTitle, sections)];
      // extra quick-reply choices (e.g. surrender) ride alongside the list
      for (const c of choices.slice(0, 2)) buttons.push(wolfBtns.btn.reply(c.label, c.id));
    } else if (choices.length <= 3) {
      buttons = choices.map(c => wolfBtns.btn.reply(c.label, c.id));
    } else {
      buttons = [wolfBtns.btn.list(listTitle, [{ title: 'Choices', rows: choices.map(c => ({ title: c.label, description: c.description || '', id: c.id })) }])];
    }
    const payload = { text, footer, buttons };
    if (mentions) payload.contextInfo = { mentionedJid: mentions };
    if (quoted) payload.quoted = quoted;
    return await wolfBtns.sendButtons(sock, jid, payload);
  } catch {
    return fallback();
  }
}
