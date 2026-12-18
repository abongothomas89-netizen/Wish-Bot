let regularSynced = false;
let syncAttempts = 0;
const MAX_SYNC_ATTEMPTS = 3;

async function ensureRegularSync(sock) {
  if (regularSynced || syncAttempts >= MAX_SYNC_ATTEMPTS) return regularSynced;
  syncAttempts++;

  try {
    await sock.resyncAppState(['regular_low','regular_high','regular'], true);
    await new Promise(r => setTimeout(r, 2000));
    regularSynced = true;
    return true;
  } catch (e1) {
    try {
      await sock.resyncAppState(['critical_block', 'critical_unblock_to_single'], true);
      await new Promise(r => setTimeout(r, 1500));
      await sock.resyncAppState(['regular_low','regular_high','regular'], true);
      await new Promise(r => setTimeout(r, 2000));
      regularSynced = true;
      return true;
    } catch {
      return false;
    }
  }
}

export async function safeModify(sock, mod, jid) {
  await ensureRegularSync(sock);

  try {
    return await sock.chatModify(mod, jid);
  } catch (e) {
    const errMsg = (e.message || '').toLowerCase();
    const isKeyError = /app.?state|sync key|could not find|bad-request|lthash|not available|no key|missing.*key/.test(errMsg);

    if (!isKeyError) throw e;

    regularSynced = false;
    syncAttempts = Math.max(0, syncAttempts - 1);
    const synced = await ensureRegularSync(sock);

    if (synced) {
      try {
        return await sock.chatModify(mod, jid);
      } catch (e2) {
        throw new Error('App state sync incomplete — try again after reconnecting the bot. If this persists, clear the session and re-pair.');
      }
    }

    throw new Error('App state sync not available — reconnect the bot or clear the session and re-pair to enable this feature.');
  }
}

export function resetAppStateSync() {
  regularSynced = false;
  syncAttempts = 0;
}
