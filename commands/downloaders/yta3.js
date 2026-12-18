// commands/downloaders/yta3.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'yta3',
  aliases: ['wolfyta3', 'yta2'],
  description: 'Download audio via Wish-Bot API',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'audio', document: false, label: 'YTA3' }),
};
