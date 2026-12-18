/**
 * ravenApi.js — ravenn.site downloader integration.
 *
 * Single source of truth for all Raven endpoints used across the bot's
 * music/video/TikTok downloaders. Kept intentionally simple (one file,
 * flat functions) so it's easy to debug — check console logs prefixed
 * with `[raven/...]` to see exactly which endpoint/step failed.
 *
 * Endpoints (tested manually against https://ravenn.site):
 *   - /download/audio     — YouTube audio (savetube CDN)   ✅ reliable, ~1-2s
 *   - /download/ytmp3     — YouTube audio (123tokyo CDN)   ⚠️ URLs 404 quickly, kept as 2nd try
 *   - /download/video     — YouTube video (savetube CDN)   ✅ reliable, ~15-17s
 *   - /download/mp4       — YouTube video (alt pipeline)   ⚠️ flaky (502s), kept as last resort
 *   - /download/tiktokdl3 — TikTok no-watermark video       ✅ reliable, redirects to CDN
 *
 * All functions return a validated Buffer on success, or null on failure.
 * They never throw — callers can chain them with other providers safely.
 */

import axios from 'axios';
import { wolvarexDownloadAudio } from './wolvarexApi.js';

const BASE = 'https://ravenn.site/download';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ── Step 1: ask Raven for the real media URL ───────────────────────────────
async function ravenResolve(endpoint, url, timeout = 20000) {
    try {
        const res = await axios.get(`${BASE}/${endpoint}`, {
            params: { url },
            timeout
        });
        const d = res.data;
        if (!d?.status || typeof d?.result !== 'string' || !d.result.startsWith('http')) {
            console.log(`[raven/${endpoint}] no result URL: ${d?.error || JSON.stringify(d).slice(0, 100)}`);
            return null;
        }
        return d.result;
    } catch (e) {
        console.log(`[raven/${endpoint}] request error: ${e.message}`);
        return null;
    }
}

// ── Step 2: download + validate the resolved media URL ─────────────────────
async function ravenDownload(dlUrl, timeout = 120000) {
    const res = await axios({
        url: dlUrl,
        method: 'GET',
        responseType: 'arraybuffer',
        timeout,
        maxRedirects: 5,
        maxContentLength: 200 * 1024 * 1024,
        headers: { 'User-Agent': UA },
        validateStatus: s => s >= 200 && s < 400
    });
    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 10000) throw new Error(`file too small (${buf?.length || 0} bytes)`);
    const hdr = buf.slice(0, 60).toString('utf8').toLowerCase();
    if (hdr.includes('<!doctype') || hdr.includes('<html') || hdr.includes('bad gateway')) {
        throw new Error('received HTML instead of media');
    }
    return buf;
}

async function tryEndpoint(endpoint, url, resolveTimeout, downloadTimeout) {
    const dlUrl = await ravenResolve(endpoint, url, resolveTimeout);
    if (!dlUrl) return null;
    try {
        console.log(`[raven/${endpoint}] got URL, downloading...`);
        const buf = await ravenDownload(dlUrl, downloadTimeout);
        console.log(`[raven/${endpoint}] ✅ ${(buf.length / 1024 / 1024).toFixed(1)}MB`);
        return buf;
    } catch (e) {
        console.log(`[raven/${endpoint}] download failed: ${e.message}`);
        return null;
    }
}

/**
 * Download YouTube audio via Raven. Chain: audio → ytmp3.
 * Returns Buffer or null.
 */
export async function ravenAudio(ytUrl) {
    // Use WOLVAREX API as primary source
    const result = await wolvarexDownloadAudio(ytUrl);
    if (result?.buffer) return result.buffer;
    // Fallback to legacy Raven endpoints
    for (const ep of ['audio', 'ytmp3']) {
        const buf = await tryEndpoint(ep, ytUrl, 20000, 90000);
        if (buf) return buf;
    }
    console.log(`[ravenAudio] ❌ all endpoints failed`);
    return null;
}

/**
 * Download YouTube video via Raven. Chain: video → mp4.
 * Returns Buffer or null.
 */
export async function ravenVideo(ytUrl) {
    for (const ep of ['video', 'mp4']) {
        const buf = await tryEndpoint(ep, ytUrl, 25000, 150000);
        if (buf) return buf;
    }
    console.log(`[ravenVideo] ❌ all endpoints failed`);
    return null;
}

/**
 * Download a TikTok video (no watermark) via Raven's tiktokdl3 endpoint.
 * Returns Buffer or null.
 */
export async function ravenTiktok(ttUrl) {
    const buf = await tryEndpoint('tiktokdl3', ttUrl, 20000, 90000);
    if (!buf) console.log(`[ravenTiktok] ❌ failed`);
    return buf;
}
