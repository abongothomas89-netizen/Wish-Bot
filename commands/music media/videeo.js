// commands/music media/videeo.js — code-typing lyric video via videeo API.
// Rendering happens on https://videeo.litfoxy.space (Vercel, wakes on
// request), NOT on this panel: prepare -> chunks in parallel (each chunk
// its own function) -> stitch the fMP4 chunks locally (pure JS box
// surgery, no re-encode, light on RAM). Clip = 30s, full = whole song.
import { stitchFmp4 } from '../../lib/videeoStitch.js';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

// WhatsApp rejects fragmented MP4 (moof boxes) as "video unavailable".
// Remux stitched fMP4 -> regular MP4, moov first (faststart), stream copy.
async function ffmpegBin() {
  try { const m = await import('ffmpeg-static'); const p = m.default || m; if (p && fs.existsSync(p)) return p; } catch {}
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    const cand = path.join(dir, 'node_modules', 'ffmpeg-static', 'ffmpeg');
    if (fs.existsSync(cand)) return cand;
    const up = path.dirname(dir); if (up === dir) break; dir = up;
  }
  return 'ffmpeg';
}
async function remuxFaststart(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'videeo-'));
  const inp = path.join(dir, 'in.mp4'), out = path.join(dir, 'out.mp4');
  try {
    fs.writeFileSync(inp, buf);
    const bin = await ffmpegBin();
    await new Promise((res, rej) => {
      const ff = spawn(bin, ['-y', '-i', inp, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', out], { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = ''; ff.stderr.on('data', d => err += d);
      ff.on('error', rej); ff.on('close', c => c === 0 ? res() : rej(new Error('remux failed: ' + err.slice(-200))));
    });
    const outBuf = fs.readFileSync(out);
    if (outBuf.length < 10000) throw new Error('remux output too small');
    return outBuf;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Resolve the song's audio URL with the bot's own downloader key, so the
// videeo API doesn't burn its shared resolve quota (5/day) per request.
// Falls back to query-only (API resolves it) if anything here fails.
async function resolveAudioUrl(query) {
  try {
    let videoId = String(query).match(/(?:v=|youtu\.be\/|\/shorts\/|\/live\/)([^&?\/\s]{11})/i)?.[1];
    if (!videoId) {
      const { default: yts } = await import('yt-search');
      const { videos } = await yts(query.replace(/\s+by\s+/i, ' '));
      if (!videos?.length) return null;
      const bad = /live|cover|remix|karaoke|sped|slowed|instrumental|reaction|tutorial|kidz bop|kids version|children/i;
      const qn = query.replace(/\s+by\s+/i, ' ').toLowerCase();
      const vscore = v => {
        let sc = 0; const t = (v.title || '').toLowerCase();
        const author = (v.author?.name || '').toLowerCase();
        if (bad.test(t) || bad.test(author)) sc -= 60;
        sc += Math.min(28, Math.log10(Math.max(10, v.views || 0)) * 3); // popularity -> real original
        if (author && t.startsWith(author)) sc += 12;
        if (/official audio/.test(t)) sc += 30;
        else if (/official (music )?video/.test(t)) sc += 18;
        else if (/lyric/.test(t)) sc += 6;
        if (/- topic$/i.test(v.author?.name || '')) sc += 25;
        for (const w of qn.split(/\s+/)) if (w.length > 2 && t.includes(w)) sc += 2;
        const d = v.duration?.seconds || 0;
        if (d && (d < 60 || d > 1200)) sc -= 20; // long worship songs are legit
        return sc;
      };
      videoId = [...videos].sort((a, b) => vscore(b) - vscore(a))[0].videoId;
    }
    const { wolfResolveMp3 } = await import('../../lib/wolfApi.js');
    const w = await wolfResolveMp3(videoId, 128);
    const url = w.proxyURL || w.downloadURL || null;
    return url ? { url, title: w.title || '' } : null;
  } catch (e) {
    console.log('[videeo] audio resolve fallback:', e.message);
    return null;
  }
}

const API = (process.env.VIDEEO_API_URL || 'https://videeo.litfoxy.space').replace(/\/$/, '');
const CONCURRENCY = 12; // parallel chunk renders, same as the web UI
let rendering = false;
const cooldown = new Map();
const COOLDOWN_MS = 2 * 60 * 1000;

async function apiJson(path, body, timeoutMs) {
  const r = await fetch(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `${path} failed HTTP ${r.status}`);
  return data;
}

async function apiChunkOnce(body, audioSlice) {
  let r;
  if (audioSlice) {
    // Upload only this chunk's audio slice (~240KB) instead of making
    // every Vercel chunk re-download the full song from the proxy in
    // parallel — that throttling was the "audio file too small" error
    // and most of the full-song slowness.
    const fd = new FormData();
    fd.set('plan', JSON.stringify({ ...body, audioStart: 0 }));
    fd.set('audio', new Blob([audioSlice], { type: 'audio/mpeg' }), 'chunk.mp3');
    r = await fetch(API + '/api/chunk', { method: 'POST', body: fd, signal: AbortSignal.timeout(240000) });
  } else {
    r = await fetch(API + '/api/chunk', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(240000),
    });
  }
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || `chunk failed HTTP ${r.status}`);
  }
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 10000 || buf.toString('ascii', 4, 8) !== 'ftyp') {
    throw new Error('chunk returned invalid video');
  }
  return buf;
}
async function apiChunk(body, audioSlice) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await apiChunkOnce(body, audioSlice); }
    catch (e) {
      last = e;
      console.log(`[videeo] chunk ${body.index} attempt ${attempt + 1} failed:`, e.message);
      if (attempt < 2) await new Promise(r => setTimeout(r, 1000 * (attempt + 1) ** 2));
    }
  }
  throw last;
}

// Download the song once here and slice it per chunk (exact atrim cuts).
async function downloadSong(url) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { Referer: 'https://apix.wolvarex.com/', Origin: 'https://apix.wolvarex.com', 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(120000),
      });
      if (!r.ok) throw new Error('audio download HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 10000) throw new Error('audio file too small');
      return buf;
    } catch (e) { last = e; if (attempt < 2) await new Promise(r => setTimeout(r, 800 * (attempt + 1))); }
  }
  throw last;
}
async function sliceAudio(songBuf, start, seconds) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'videeo-slice-'));
  const inp = path.join(dir, 'in.audio'), out = path.join(dir, 'out.mp3');
  try {
    fs.writeFileSync(inp, songBuf);
    const bin = await ffmpegBin();
    await new Promise((res, rej) => {
      const ff = spawn(bin, ['-y', '-i', inp, '-af',
        `atrim=start=${start}:end=${start + seconds},asetpts=PTS-STARTPTS`,
        '-c:a', 'libmp3lame', '-b:a', '128k', out], { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = ''; ff.stderr.on('data', d => err += d);
      ff.on('error', rej); ff.on('close', c => c === 0 ? res() : rej(new Error('slice failed: ' + err.slice(-160))));
    });
    const buf = fs.readFileSync(out);
    if (buf.length < 5000) throw new Error('audio slice too small');
    return buf;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function pool(items, size, fn, onDone) {
  // A failed chunk must not surface an error while the rest are still
  // rendering/editing progress: stop launching new chunks, let in-flight
  // ones settle, suppress further progress edits, then throw once.
  const out = new Array(items.length);
  let i = 0, done = 0, failure = null;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length && !failure) {
      const idx = i++;
      try {
        out[idx] = await fn(items[idx], idx);
        done++;
        if (!failure && onDone) await onDone(done, items.length).catch(() => {});
      } catch (e) { failure = failure || e; }
    }
  }));
  if (failure) throw failure;
  return out;
}

// Only a TRAILING full/clip (or explicit --full/--clip/mode=full anywhere)
// is a mode flag, so "full" inside a song title stays in the title:
//   videeo Full Moon by X        -> clip, title kept
//   videeo Heart Full clip       -> clip, title "Heart Full"
//   videeo Shape of You by X full -> full song
function parseArgs(args) {
  let mode = 'clip', startSec = null;
  const tokens = [...args];
  const kept = [];
  for (const a of tokens) {
    const low = a.toLowerCase();
    if (low === '--full' || low === 'mode=full') { mode = 'full'; continue; }
    if (low === '--clip' || low === 'mode=clip') { mode = 'clip'; continue; }
    const m = a.match(/^start=(\d+)$/i);
    if (m) { startSec = +m[1]; continue; }
    kept.push(a);
  }
  const last = kept[kept.length - 1]?.toLowerCase();
  if (kept.length > 1 && (last === 'full' || last === 'clip')) {
    mode = last;
    kept.pop();
  }
  return { mode, startSec, query: kept.join(' ').trim() };
}

export default {
  name: 'videeo',
  aliases: ['videeolyrics', 'codelyricsvideo'],
  description: 'Code-typing lyric video via videeo (clip or full song)',
  category: 'music media',
  usage: 'videeo <song> by <artist> [full] [start=65]',

  async execute(sock, msg, args, prefix, extra) {
    const jid = msg.key.remoteJid;
    const p = prefix || '.';
    const { mode, startSec, query } = parseArgs(args);
    if (!query || query.toLowerCase() === 'help') {
      return sock.sendMessage(jid, { text:
        `💻🎵 *VIDEEO*\n\n*${p}videeo <song> by <artist>* — 30s clip\n*${p}videeo <song> by <artist> full* — full song\nExample: ${p}videeo Shape of You by Ed Sheeran full\nOptional: add start=65 for clip start second\nNote: put full at the very end. If the song title itself ends with "full", add clip at the end to keep it in the title.\n\nLyrics typed as big JavaScript, word-by-word in sync. Chorus gets its own style.\n> *Powered by Wish-Bot*`,
      }, { quoted: msg });
    }
    const sender = msg.key.participant || jid;
    // Owner and sudo are exempt from the cooldown (fromMe = bot account).
    const flag = v => { try { return !!(typeof v === 'function' ? v() : v); } catch { return false; } };
    const exempt = !!msg.key.fromMe || flag(extra?.isOwner) || flag(extra?.isSudo);
    const last = cooldown.get(sender) || 0;
    if (!exempt && Date.now() - last < COOLDOWN_MS) {
      return sock.sendMessage(jid, { text: '⏳ Videeo cooldown — try again in a bit.' }, { quoted: msg });
    }
    if (rendering) {
      return sock.sendMessage(jid, { text: '⏳ Another videeo is rendering, try again shortly.' }, { quoted: msg });
    }
    rendering = true;
    if (!exempt) cooldown.set(sender, Date.now());
    await sock.sendMessage(jid, { react: { text: '💻', key: msg.key } }).catch(() => {});
    try {
      // 1) Prepare: API fetches the song, matches synced lyrics to the
      //    exact recording duration, returns the chunk plan.
      const resolved = await resolveAudioUrl(query);
      const audioUrl = resolved?.url || null;
      const plan = await apiJson('/api/prepare',
        { query, mode, start: startSec, audioUrl, audioTitle: resolved?.title || '' }, 120000);
      if (!plan.chunks?.length || !plan.lines?.length) throw new Error('no synced lyrics found');
      console.log(`[videeo] ${plan.title} mode=${mode} seconds=${plan.seconds} chunks=${plan.chunks.length} chorus=${plan.chorus?.length || 0}`);
      const head = `🎵 *${plan.title}*${plan.artist ? ` — ${plan.artist}` : ''} · ${Math.round(plan.seconds)}s${plan.clipReason && plan.clipReason !== 'chosen start' ? ` · 🎯 ${plan.clipReason}` : ''}${plan.chorus?.length ? ` · chorus ×${plan.chorus.length}` : ''}`;
      const total = plan.chunks.length;
      const bar = done => '▰'.repeat(Math.round(done / total * 10)) + '▱'.repeat(10 - Math.round(done / total * 10));
      const progressText = done => `${head}\n💻 Rendering chunks… ${done}/${total}\n${bar(done)}`;
      const progressMsg = await sock.sendMessage(jid, { text: progressText(0) }, { quoted: msg }).catch(() => null);
      const editProgress = async text => {
        if (!progressMsg?.key) return;
        await sock.sendMessage(jid, { text, edit: progressMsg.key }).catch(e =>
          console.log('[videeo] progress edit failed:', e.message));
      };

      // 2) Chunks in parallel — each is its own Vercel function.
      //    Progress message is EDITED as each chunk completes.
      // One local download + per-chunk slices; fall back to letting each
      // chunk fetch plan.audioUrl if the local download/slice fails.
      let songBuf = null;
      if (plan.audioUrl) {
        try { songBuf = await downloadSong(plan.audioUrl); }
        catch (e) { console.log('[videeo] local song download failed, chunks will fetch:', e.message); }
      }
      const parts = await pool(plan.chunks, CONCURRENCY, async c => {
        let slice = null;
        if (songBuf) {
          try { slice = await sliceAudio(songBuf, c.start, c.seconds); }
          catch (e) { console.log('[videeo] slice failed, chunk will fetch:', e.message); }
        }
        return apiChunk({ ...plan, ...c, audioUrl: plan.audioUrl, fragmented: plan.chunks.length > 1 }, slice);
      }, done => editProgress(progressText(done)));
      await editProgress(`${head}\n🧵 Chunks done ${total}/${total}, stitching…\n${bar(total)}`);

      // 3) Stitch locally (fMP4 box surgery, no re-encode).
      const stitched = parts.length === 1
        ? parts[0]
        : stitchFmp4(parts, plan.chunks.map(c => c.start - plan.from));
      const video = await remuxFaststart(stitched);
      if (video.length < 10000) throw new Error('stitched video too small');

      await sock.sendMessage(jid, {
        video, mimetype: 'video/mp4',
        caption: `💻🎵 *${plan.title}*${plan.artist ? ` — ${plan.artist}` : ''}\n🤖 *Wish-Bot Bot*`,
      }, { quoted: msg });
      await editProgress(`${head}\n✅ Done — video below\n${bar(total)}`);
      await sock.sendMessage(jid, { react: { text: '✅', key: msg.key } }).catch(() => {});
    } catch (e) {
      console.log('[videeo] failed:', e.message);
      cooldown.delete(sender); // a failed render shouldn't eat the cooldown
      await sock.sendMessage(jid, { react: { text: '❌', key: msg.key } }).catch(() => {});
      const text = /videeo not possible/i.test(e.message)
        ? `❌ ${String(e.message).slice(0, 220)}`
        : /different recordings/i.test(e.message)
        ? `❌ That audio and the synced lyrics look like different recordings, so sync would be off. Try including the artist, or a different song version.`
        : /no synced lyrics/i.test(e.message)
        ? `❌ No synced lyrics found for "${query}". Try including the artist.`
        : `❌ Videeo failed — ${String(e.message).slice(0, 140)}\nTry again in a few minutes.`;
      await sock.sendMessage(jid, { text }, { quoted: msg }).catch(() => {});
    } finally {
      rendering = false;
    }
  },
};
