// Sending the one-time "connected" message to the owner.
//
// Interactive buttons via wolfbtns (native-flow, built for wolfsocket).
// Any failure falls back to a plain text send via sock.sendMessage.
// This helper never throws.

async function withTimeout(promise, timeoutMs) {
    let timer;
    try {
        return await Promise.race([
            promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

export async function sendConnectionMessage({
    sock,
    targetJid,
    text,
    footer,
    interactiveButtons,
    wolfBtns = null,
    giftedBtns = null, // legacy alias
    sendPlain,
    useButtons = false,
    timeoutMs = 10000,
} = {}) {
    const plain = sendPlain || ((jid, content) => sock.sendMessage(jid, content));

    const btnLib = wolfBtns || giftedBtns;
    const sendBtns = btnLib?.sendButtons || btnLib?.sendInteractiveMessage;
    if (useButtons && typeof sendBtns === 'function') {
        try {
            await withTimeout(
                sendBtns(sock, targetJid, {
                    text,
                    footer,
                    interactiveButtons,
                }),
                timeoutMs
            );
            return { ok: true, via: 'interactive' };
        } catch (err) {
            if (err?.message === 'timeout') {
                // The interactive send may still land; a plain retry could
                // double-send, so report instead of falling back.
                return { ok: false, via: 'interactive', error: err };
            }
            // button send failed — fall through
            // to the plain send below.
        }
    }

    try {
        await withTimeout(plain(targetJid, { text }), timeoutMs);
        return { ok: true, via: 'plain' };
    } catch (err) {
        return { ok: false, via: 'plain', error: err };
    }
}
