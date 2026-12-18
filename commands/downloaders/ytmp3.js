// commands/downloaders/ytmp3.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'ytmp3',
  description: 'Download YouTube audio as MP3 (Wish-Bot API)',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'audio', document: false, label: 'YTMP3' }),
};
