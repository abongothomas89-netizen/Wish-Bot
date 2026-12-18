import { resolveMediafire, downloadBuffer } from '../../lib/socialDownloader.js';
import { getBotName } from '../../lib/botname.js';
export default{name:'mediafire',aliases:['mf','mfdl','mediafiredl'],description:'Download files from MediaFire links',category:'Downloader',
 async execute(sock,m,args,prefix='.'){const jid=m.key.remoteJid;const url=(args.join(' ')||m.quoted?.text||'').trim();
  if(!url.includes('mediafire.com'))return sock.sendMessage(jid,{text:`📁 *MEDIAFIRE*\n${prefix}mediafire <url>\n> *Powered by Wish-Bot*`},{quoted:m});
  await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});
  try{const r=await resolveMediafire(url);const buf=await downloadBuffer(r.downloadUrl,100,120000);const mb=(buf.length/1048576).toFixed(1);
   await sock.sendMessage(jid,{document:buf,fileName:r.fileName,mimetype:'application/octet-stream',caption:`📁 *${r.fileName}*\n📦 ${mb}MB | 🤖 ${getBotName()}`},{quoted:m});
   await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});
  }catch(e){await sock.sendMessage(jid,{react:{text:'❌',key:m.key}}).catch(()=>{});return sock.sendMessage(jid,{text:`❌ *MediaFire failed:* ${e.message}`},{quoted:m});}
 }};
