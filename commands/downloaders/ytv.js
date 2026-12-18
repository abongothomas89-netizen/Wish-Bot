// commands/downloaders/ytv.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'ytv',
  aliases: ['ytvideo'],
  description: 'Download YouTube videos (Wish-Bot API)',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'video', document: false, label: 'YTV' }),
};
