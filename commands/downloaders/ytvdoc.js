// commands/downloaders/ytvdoc.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'ytvdoc',
  aliases: ['ytvid','wolfvdoc','videodoc'],
  description: 'Download YouTube video as document (Wish-Bot API)',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'video', document: true, label: 'YTVDOC' }),
};
