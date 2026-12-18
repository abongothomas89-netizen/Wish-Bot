// Safe fetching of remote auto-follow / auto-join lists.
//
// The list endpoint is a third-party static host. When it is paused or
// unpaid it returns plain text ("Payment required...") with a non-JSON
// content type, which used to blow up JSON.parse on every reconnect.
// This helper never throws: non-2xx, non-JSON, malformed JSON and
// timeouts all come back as { ok: false, items: [], reason } so the
// caller can skip auto-follow quietly.
//
// Note: auto-following channels / auto-joining groups from a remote list
// carries WhatsApp ban risk. Set AUTO_FOLLOW=false to opt out entirely.

export function isAutoFollowEnabled(env = process.env) {
    const v = String(env.AUTO_FOLLOW ?? '').trim().toLowerCase();
    return !['false', '0', 'no', 'off'].includes(v);
}

export async function fetchRemoteJsonList(url, {
    fetchImpl = globalThis.fetch,
    timeoutMs = 10000,
    keys = [],
    filter = null,
} = {}) {
    let res;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(
        Object.assign(new Error('timed out'), { name: 'TimeoutError' })
    ), timeoutMs);
    try {
        res = await fetchImpl(url, {
            signal: controller.signal,
            headers: { accept: 'application/json' },
        });
    } catch (err) {
        const reason = err?.name === 'TimeoutError' || err?.name === 'AbortError'
            ? `timed out after ${timeoutMs}ms`
            : (err?.message || 'network error');
        return { ok: false, items: [], status: null, reason };
    } finally {
        clearTimeout(timer);
    }

    if (!res || !res.ok) {
        // Drain best-effort so the socket can be reused; ignore errors.
        try { await res?.text?.(); } catch {}
        return { ok: false, items: [], status: res?.status ?? null, reason: `HTTP ${res?.status ?? 'error'}` };
    }

    const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
    let text;
    try {
        text = await res.text();
    } catch (err) {
        return { ok: false, items: [], status: res.status, reason: err?.message || 'read error' };
    }

    // A paused/unpaid static host returns an HTML/text notice with 200.
    // Only attempt JSON when it plausibly is JSON.
    const trimmed = String(text || '').trim();
    if (!contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
        return { ok: false, items: [], status: res.status, reason: 'non-JSON response (endpoint paused?)' };
    }

    let data;
    try {
        // Tolerate trailing commas, as the original endpoint emitted them.
        data = JSON.parse(trimmed.replace(/,(\s*[\]\}])/g, '$1'));
    } catch {
        return { ok: false, items: [], status: res.status, reason: 'invalid JSON response' };
    }

    let list = [];
    if (Array.isArray(data)) {
        list = data;
    } else if (data && typeof data === 'object') {
        for (const key of keys) {
            if (Array.isArray(data[key])) { list = data[key]; break; }
        }
    }
    const items = [...new Set(list.filter(
        (item) => typeof item === 'string' && item.length > 0 && (!filter || filter(item))
    ))];
    return { ok: true, items, status: res.status, reason: null };
}

// Caching wrapper: successful lists are reused for ttlMs, failures back
// off for failureBackoffMs, so reconnect flaps don't refetch (or re-log)
// every time.
export function createRemoteListFetcher({
    fetchImpl = globalThis.fetch,
    ttlMs = 6 * 60 * 60 * 1000,
    failureBackoffMs = 60 * 60 * 1000,
    now = () => Date.now(),
} = {}) {
    const cache = new Map(); // url -> { at, result }
    return async function fetchList(url, options = {}) {
        const hit = cache.get(url);
        if (hit) {
            const age = now() - hit.at;
            const limit = hit.result.ok ? ttlMs : failureBackoffMs;
            if (age < limit) return { ...hit.result, cached: true };
        }
        const result = await fetchRemoteJsonList(url, { ...options, fetchImpl });
        cache.set(url, { at: now(), result });
        return { ...result, cached: false };
    };
}
