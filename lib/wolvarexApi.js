/**
 * wolvarexApi.js — Unified WOLVAREX API integration.
 *
 * Base URL: https://apix.wolvarex.com
 * API Key: supplied via environment variable.
 *
 * Endpoints:
 *   AI:     /api/ai/{model}?q={query}&key={key}
 *   Search: /api/search?q={query}&key={key}
 *   Music:  /api/music/search?q={query}&key={key}
 *   Download: /download/{endpoint}?url={url}&key={key}
 *     endpoints: mp3, audio, ytmp3, dlmp3, yta, yta2, yta3
 */

import axios from 'axios';

const BASE_URL = 'https://apix.wolvarex.com';
const API_KEY = (process.env.WOLVAREX_API_KEY || '').trim();

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const AI_TIMEOUT    = 45000;
const SEARCH_TIMEOUT = 15000;
const DL_TIMEOUT    = 30000;
const FETCH_TIMEOUT = 120000;

// ── AI ────────────────────────────────────────────────────────────────────

/**
 * Query an AI model. Returns the text response or null.
 * @param {string} model - e.g. 'gpt', 'claude', 'gemini'
 * @param {string} query - the prompt/question
 */
export async function wolvarexAI(model, query) {
  if (!API_KEY) return null;
  try {
    const res = await axios.get(`${BASE_URL}/api/ai/${model}`, {
      params: { q: query, key: API_KEY },
      timeout: AI_TIMEOUT,
      headers: { 'User-Agent': UA, 'Accept': 'application/json' },
      validateStatus: s => s >= 200 && s < 500
    });
    const d = res.data;
    const text = d?.result || d?.response || d?.answer || d?.text || null;
    if (text && typeof text === 'string' && text.trim().length > 1) return text.trim();
    return null;
  } catch (e) {
    console.log(`[wolvarex/ai/${model}] error: ${e.message}`);
    return null;
  }
}

// ── Search ─────────────────────────────────────────────────────────────────

/**
 * Search for songs/videos. Returns array of items.
 * Item shape: { id, title, duration, thumbnail, channelTitle, youtubeUrl, source }
 */
export async function wolvarexSearch(query, limit = 10) {
  if (!API_KEY) return [];
  try {
    const res = await axios.get(`${BASE_URL}/api/search`, {
      params: { q: query, key: API_KEY },
      timeout: SEARCH_TIMEOUT,
      headers: { 'User-Agent': UA }
    });
    const d = res.data;
    if (d?.success && Array.isArray(d.items)) {
      return d.items.slice(0, limit);
    }
    if (d?.status && Array.isArray(d.items)) {
      return d.items.slice(0, limit);
    }
  } catch (e) {
    console.log(`[wolvarex/search] error: ${e.message}`);
  }
  return [];
}

/**
 * Music search — returns items with direct mp3URL/mp4URL links.
 * Item shape: { id, title, duration, thumbnail, youtubeURL, mp3URL, mp4URL, webmURL, source }
 */
export async function wolvarexMusicSearch(query, limit = 10) {
  if (!API_KEY) return [];
  try {
    const res = await axios.get(`${BASE_URL}/api/music/search`, {
      params: { q: query, key: API_KEY },
      timeout: SEARCH_TIMEOUT,
      headers: { 'User-Agent': UA }
    });
    const d = res.data;
    if (d?.success && Array.isArray(d.youtube)) {
      return d.youtube.slice(0, limit);
    }
  } catch (e) {
    console.log(`[wolvarex/music/search] error: ${e.message}`);
  }
  return [];
}

// ── Download ───────────────────────────────────────────────────────────────

async function downloadBuffer(url, timeout = FETCH_TIMEOUT) {
  const res = await axios({
    url,
    method: 'GET',
    responseType: 'arraybuffer',
    timeout,
    maxRedirects: 5,
    maxContentLength: 200 * 1024 * 1024,
    headers: { 'User-Agent': UA },
    validateStatus: s => s >= 200 && s < 400
  });
  const buf = Buffer.from(res.data);
  if (!buf || buf.length < 500) throw new Error('File too small');
  const hdr = buf.slice(0, 60).toString('utf8').toLowerCase();
  if (hdr.includes('<!doctype') || hdr.includes('<html') || hdr.includes('bad gateway')) {
    throw new Error('Received HTML instead of media');
  }
  return buf;
}

/**
 * Download audio/video via a wolvarex /download/{endpoint}.
 * Returns { buffer, title, thumbnail } or null.
 * @param {string} ytUrl - YouTube URL
 * @param {string} endpoint - one of: mp3, audio, ytmp3, dlmp3, yta, yta2, yta3
 */
export async function wolvarexDownload(ytUrl, endpoint = 'yta3') {
  if (!API_KEY) return null;
  try {
    const res = await axios.get(`${BASE_URL}/download/${endpoint}`, {
      params: { url: ytUrl, key: API_KEY },
      timeout: DL_TIMEOUT,
      headers: { 'User-Agent': UA }
    });
    const d = res.data;
    if (!d?.success) {
      console.log(`[wolvarex/dl/${endpoint}] not success: ${d?.error || JSON.stringify(d).slice(0, 100)}`);
      return null;
    }
    const dlUrl = d.downloadUrl || d.proxyUrl || d.result;
    if (!dlUrl || typeof dlUrl !== 'string' || !dlUrl.startsWith('http')) {
      console.log(`[wolvarex/dl/${endpoint}] no download URL`);
      return null;
    }
    console.log(`[wolvarex/dl/${endpoint}] got URL, downloading...`);
    const buffer = await downloadBuffer(dlUrl);
    console.log(`[wolvarex/dl/${endpoint}] ✅ ${(buffer.length / 1024 / 1024).toFixed(1)}MB`);
    return {
      buffer,
      title: d.title || '',
      thumbnail: d.thumbnail || ''
    };
  } catch (e) {
    console.log(`[wolvarex/dl/${endpoint}] error: ${e.message}`);
    return null;
  }
}

/**
 * Try multiple download endpoints in order, return first success.
 * Returns { buffer, title, thumbnail } or null.
 */
export async function wolvarexDownloadAudio(ytUrl) {
  const endpoints = ['yta3', 'mp3', 'audio', 'ytmp3', 'dlmp3', 'yta', 'yta2'];
  for (const ep of endpoints) {
    const result = await wolvarexDownload(ytUrl, ep);
    if (result) return result;
  }
  console.log(`[wolvarex/audio] ❌ all endpoints failed`);
  return null;
}

// ── YTMP3 Search & Download (dedicated music endpoints) ─────────────────────

const MUSIC_KEY = (process.env.WOLVAREX_MUSIC_KEY || '').trim();

/**
 * Search for music tracks via ytmp3 provider.
 * Returns array of: { id, title, artist, album, duration, thumbnail, youtubeURL, source }
 */
export async function wolvarexYtmp3Search(query, limit = 10) {
  if (!MUSIC_KEY) return [];
  try {
    const res = await axios.get(`${BASE_URL}/api/music/ytmp3-search`, {
      params: { q: query, provider: 'ytmp3', key: MUSIC_KEY },
      timeout: SEARCH_TIMEOUT,
      headers: { 'User-Agent': UA }
    });
    const d = res.data;
    if (d?.success && Array.isArray(d.tracks)) {
      return d.tracks.slice(0, limit);
    }
  } catch (e) {
    console.log(`[wolvarex/ytmp3-search] error: ${e.message}`);
  }
  return [];
}

/**
 * Download audio via ytmp3 provider by video ID.
 * Returns { buffer, title } or null.
 * @param {string} videoId - YouTube video ID
 */
export async function wolvarexYtmp3Download(videoId) {
  if (!MUSIC_KEY) return null;
  try {
    const res = await axios.get(`${BASE_URL}/api/music/ytmp3-download`, {
      params: { id: videoId, provider: 'ytmp3', key: MUSIC_KEY },
      timeout: DL_TIMEOUT,
      headers: { 'User-Agent': UA }
    });
    const d = res.data;
    if (!d?.success) {
      console.log(`[wolvarex/ytmp3-download] not success`);
      return null;
    }
    const dlUrl = d.directURL || d.downloadURL || d.proxyURL;
    if (!dlUrl || typeof dlUrl !== 'string' || !dlUrl.startsWith('http')) {
      console.log(`[wolvarex/ytmp3-download] no download URL`);
      return null;
    }
    console.log(`[wolvarex/ytmp3-download] got URL, downloading...`);
    const buffer = await downloadBuffer(dlUrl);
    console.log(`[wolvarex/ytmp3-download] ✅ ${(buffer.length / 1024 / 1024).toFixed(1)}MB`);
    return { buffer, title: d.title || '' };
  } catch (e) {
    console.log(`[wolvarex/ytmp3-download] error: ${e.message}`);
    return null;
  }
}

/**
 * Download video via wolvarex. Returns { buffer, title, thumbnail } or null.
 */
export async function wolvarexDownloadVideo(ytUrl) {
  if (!API_KEY) return null;
  // Try music search proxy for mp4 format
  try {
    const res = await axios.get(`${BASE_URL}/download/yta3`, {
      params: { url: ytUrl, key: API_KEY, format: 'mp4' },
      timeout: DL_TIMEOUT,
      headers: { 'User-Agent': UA }
    });
    const d = res.data;
    if (d?.success) {
      const dlUrl = d.downloadUrl || d.proxyUrl || d.result;
      if (dlUrl && dlUrl.startsWith('http')) {
        const buffer = await downloadBuffer(dlUrl, 150000);
        return { buffer, title: d.title || '', thumbnail: d.thumbnail || '' };
      }
    }
  } catch (e) {
    console.log(`[wolvarex/video] error: ${e.message}`);
  }
  return null;
}
