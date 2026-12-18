// commands/downloaders/ytmp4.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'ytmp4',
  description: 'Download YouTube videos as MP4 (Wish-Bot API)',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'video', document: false, label: 'YTMP4' }),
};
