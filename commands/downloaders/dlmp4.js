// commands/downloaders/dlmp4.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'dlmp4',
  aliases: ['wdlv'],
  description: 'Download MP4 video (Wish-Bot API)',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'video', document: false, label: 'DLMP4' }),
};
