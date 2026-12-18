// lib/wolfApi.js
// WOLF TECH / Apix API helper — put your key below.
// API credentials are provided only through WOLF_API_KEY.

import axios from 'axios';

export const WOLF_KEY = (process.env.WOLF_API_KEY || '').trim(); // env override; bundled key verified working
export const WOLF_BASE = 'https://apix.wolvarex.com/api/music';

// Browser-like headers — the proxy URLs 403 without these
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer': 'https://apix.wolvarex.com/',
  'Origin': 'https://apix.wolvarex.com',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'same-origin',
  'Upgrade-Insecure-Requests': '1'
};

// ─────────────────────────────────────────────────────────────
// MP4 (video)
// ─────────────────────────────────────────────────────────────

/**
 * Resolve a YouTube video ID to a direct MP4 download URL.
 * Response shape:
 * {
 *   success: true, provider: "WOLF TECH", format: "mp4",
 *   id, title, quality: 480,
 *   downloadURL, proxyURL, powered_by: "Apix"
 * }
 */
export async function wolfResolve(videoId, quality = 480) {
  if (!WOLF_KEY) throw new Error("Set WOLF_API_KEY to enable Wish-Bot downloads.");
  const { data } = await axios.get(`${WOLF_BASE}/ytmp4-download`, {
    params: {
      id: videoId,
      quality,
      provider: 'ytmp4',
      key: WOLF_KEY
    },
    timeout: 30000,
    headers: BROWSER_HEADERS
  });
  if (!data?.success || !data?.downloadURL) {
    throw new Error(data?.message || 'Wish-Bot API: no MP4 downloadURL');
  }
  return {
    downloadURL: data.downloadURL,
    proxyURL:    data.proxyURL || data.downloadURL,
    title:       data.title || 'Video',
    quality:     Number(data.quality) || quality,
    format:      data.format || 'mp4',
    id:          data.id || videoId
  };
}

/**
 * Fetch the MP4 buffer from a resolved WOLF result.
 * Tries direct URL, then proxy URL. Validates MP4 signature.
 */
export async function wolfDownload(info) {
  for (const url of [info.downloadURL, info.proxyURL]) {
    try {
      const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 180000,
        maxContentLength: 300 * 1024 * 1024,
        maxRedirects: 5,
        headers: {
          ...BROWSER_HEADERS,
          Accept: 'video/mp4,video/*;q=0.9,*/*;q=0.8'
        }
      });
      const buf = Buffer.from(res.data);
      if (!buf || buf.length < 10_000) continue;
      const head = buf.slice(0, 100).toString('utf8').toLowerCase();
      if (head.includes('<!doctype') || head.includes('<html')) continue;
      const sig = buf.slice(4, 8).toString('ascii');
      if (!['ftyp', 'free', 'moov', 'mdat'].includes(sig)) continue;
      return buf;
    } catch (e) {
      console.log(`[wolfApi/mp4] ${e.message} (${url.slice(0, 60)}...)`);
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────
// MP3 (audio)
// ─────────────────────────────────────────────────────────────

/**
 * Resolve a YouTube video ID to a direct MP3 download URL.
 * Response shape:
 * {
 *   success: true, provider: "WOLF TECH", format: "mp3",
 *   id, title, bitrate: "128",
 *   downloadURL, proxyURL, powered_by: "Apix"
 * }
 */
export async function wolfResolveMp3(videoId, bitrate = 128) {
  if (!WOLF_KEY) throw new Error("Set WOLF_API_KEY to enable Wish-Bot downloads.");
  const { data } = await axios.get(`${WOLF_BASE}/ytmp3-download`, {
    params: {
      id: videoId,
      bitrate,
      provider: 'ytmp3',
      key: WOLF_KEY
    },
    timeout: 30000,
    headers: BROWSER_HEADERS
  });
  if (!data?.success || !data?.downloadURL) {
    throw new Error(data?.message || 'Wish-Bot API: no MP3 downloadURL');
  }
  return {
    downloadURL: data.downloadURL,
    proxyURL:    data.proxyURL || data.downloadURL,
    title:       data.title || 'Audio',
    bitrate:     Number(data.bitrate) || bitrate,   // API returns string → normalise
    format:      data.format || 'mp3',
    id:          data.id || videoId
  };
}

/**
 * Fetch the MP3 buffer from a resolved WOLF result.
 * Tries direct URL, then proxy URL. Validates MP3 magic bytes.
 */
export async function wolfDownloadMp3(info) {
  for (const url of [info.downloadURL, info.proxyURL]) {
    try {
      const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 120000,
        maxContentLength: 60 * 1024 * 1024,
        maxRedirects: 5,
        headers: {
          ...BROWSER_HEADERS,
          Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8'
        }
      });
      const buf = Buffer.from(res.data);
      if (!buf || buf.length < 1000) continue;
      const head = buf.slice(0, 100).toString('utf8').toLowerCase();
      if (head.includes('<!doctype') || head.includes('<html')) continue;
      const isMp3 = buf.slice(0, 3).toString() === 'ID3' ||
        (buf[0] === 0xFF && (buf[1] & 0xE0) === 0xE0);
      if (!isMp3) continue;
      return buf;
    } catch (e) {
      console.log(`[wolfApi/mp3] ${e.message} (${url.slice(0, 60)}...)`);
    }
  }
  return null;
}
