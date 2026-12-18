// commands/downloaders/ytplaydoc.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'ytplaydoc',
  aliases: ['wolfdoc', 'ytpdoc'],
  description: 'Download audio as document (Wish-Bot API)',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'audio', document: true, label: 'YTPLAYDOC' }),
};
