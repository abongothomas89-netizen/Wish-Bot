// FOXY BOT "active" WhatsApp About.
//
// On connect (and every refresh interval while running) the account About
// is set to e.g. "🦊 FOXY BOT active • 18:20". The timestamp is the
// truthfulness mechanism: wolfsocket 1.0.1/1.1.0 updateProfileStatus()
// sends a plain status iq with no expiry attribute, so a server-side
// 1-hour expiry cannot be requested through the library. If the bot
// stops, refreshes stop and the timestamp goes visibly stale (>1h old
// = not active) instead of falsely claiming the bot is still up.
// WhatsApp's own redesigned About may also expire it server-side.
//
// Env:
//   ABOUT_STATUS=false        disable entirely (default: on)
//   ABOUT_STATUS_TEXT=...     custom text; {bot} and {time} placeholders
//   ABOUT_STATUS_REFRESH_MIN  refresh minutes, clamped 5-55 (default 50)
//   ABOUT_STATUS_TZ           timezone for {time} (default BOT_TIMEZONE
//                             or Africa/Nairobi)

let _timer = null;
let _sock = null;

const OFF = ['0', 'false', 'off', 'no'];

export function isAboutStatusEnabled(env = process.env) {
    return !OFF.includes(String(env.ABOUT_STATUS ?? '').trim().toLowerCase());
}

export function aboutRefreshMs(env = process.env) {
    const mins = Number(env.ABOUT_STATUS_REFRESH_MIN);
    const clamped = Number.isFinite(mins) && mins > 0
        ? Math.min(55, Math.max(5, mins))
        : 50;
    return clamped * 60 * 1000;
}

export function buildAboutText({ botName = 'Wish-Bot Bot', env = process.env, now = new Date() } = {}) {
    const tz = env.ABOUT_STATUS_TZ || env.BOT_TIMEZONE || 'Africa/Nairobi';
    let time;
    try {
        time = new Intl.DateTimeFormat('en-GB', {
            hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz,
        }).format(now);
    } catch {
        time = now.toISOString().slice(11, 16);
    }
    const template = env.ABOUT_STATUS_TEXT || '🤖 {bot} active • {time}';
    // WhatsApp About is short (new design: ~50 chars); keep well under.
    return template.replaceAll('{bot}', botName).replaceAll('{time}', time).slice(0, 100);
}

async function setAbout(sock, botName, log) {
    if (typeof sock?.updateProfileStatus !== 'function') {
        log('[ABOUT] updateProfileStatus unavailable on this socket — skipping');
        return false;
    }
    const text = buildAboutText({ botName });
    await sock.updateProfileStatus(text);
    log(`[ABOUT] About set: "${text}" (refreshes while bot runs; timestamp goes stale if bot stops)`);
    // Verify so the console proves it landed. fetchStatus returns
    // [{id,status:{status,setAt}}]; device-suffixed me id can miss, so
    // normalise, retry once after propagation, and log mismatch/failure
    // instead of silently swallowing it.
    try {
        const meRaw = sock.user?.id;
        const me = meRaw ? `${String(meRaw).split('@')[0].split(':')[0]}@s.whatsapp.net` : null;
        if (me && typeof sock.fetchStatus === 'function') {
            let current = null;
            for (let attempt = 0; attempt < 2 && !current; attempt++) {
                if (attempt) await new Promise(r => setTimeout(r, 3000));
                const res = await sock.fetchStatus(me);
                const entry = Array.isArray(res) ? res[0] : res;
                current = entry?.status?.status ?? (typeof entry?.status === 'string' ? entry.status : null);
            }
            if (current === text) log(`[ABOUT] Verified current About: "${current}"`);
            else log(`[ABOUT] Verify mismatch: current=${JSON.stringify(current)} expected=${JSON.stringify(text)}`);
        } else log('[ABOUT] Verify skipped: no user id / fetchStatus');
    } catch (e) { log(`[ABOUT] Verify failed: ${e?.message || e}`); }
    return true;
}

// Log straight to stdout: index.js replaces console.log with a logger
// that drops everything during the startup phase, and this hook fires
// on connection-open — before that phase ends (~2s later) — so a
// console.log here is silently swallowed and the panel shows nothing.
const stdoutLog = (msg) => { try { process.stdout.write(`${msg}\n`); } catch {} };

export function startAboutStatus(sock, { botName = 'Wish-Bot Bot', log = stdoutLog } = {}) {
    log('[ABOUT] Hook fired on connection open');
    // Repeat after startup-phase logger suppression ends so panel shows it.
    setTimeout(() => { try { console.log('[ABOUT] Hook fired on connection open (post-startup)'); } catch {} }, 4000).unref?.();
    if (!isAboutStatusEnabled()) {
        log('[ABOUT] Disabled via ABOUT_STATUS env');
        return false;
    }
    stopAboutStatus();
    _sock = sock;
    setAbout(sock, botName, log).catch((e) => log(`[ABOUT] Failed to set About: ${e?.message || e}`));
    _timer = setInterval(() => {
        if (_sock !== sock) return;
        setAbout(sock, botName, log).catch((e) => log(`[ABOUT] Refresh failed: ${e?.message || e}`));
    }, aboutRefreshMs());
    _timer.unref?.();
    return true;
}

export function stopAboutStatus() {
    if (_timer) clearInterval(_timer);
    _timer = null;
    _sock = null;
}
