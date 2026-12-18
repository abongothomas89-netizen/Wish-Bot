// commands/downloaders/dlmp3.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

import { statfsSync } from 'fs';
import { tmpdir } from 'os';

const handler = createYtHandler({ mode: 'audio', label: 'DLMP3' });

export default {
  name: 'dlmp3',
  aliases: ['wolfmp3', 'wdl'],
  description: 'Download MP3 audio (Wish-Bot API)',
  category: 'Downloader',
  async execute(sock, m, args, prefix) {
    if (args?.join(' ').trim() === 'disk') {
      let free = -1;
      try { const s = statfsSync(tmpdir()); free = Math.floor((s.bavail * s.bsize) / (1024 * 1024)); } catch {}
      return sock.sendMessage(m.key.remoteJid, { text: `💾 Free: ${free >= 0 ? `${free}MB` : 'unknown'}\nMP3 needs ~2× file size + 10MB` }, { quoted: m });
    }
    return handler(sock, m, args, prefix);
  },
};
