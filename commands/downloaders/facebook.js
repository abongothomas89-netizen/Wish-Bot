import { resolveFacebook, downloadBuffer } from '../../lib/socialDownloader.js';
import { getBotName } from '../../lib/botname.js';
export async function downloadFacebook(url){try{const r=await resolveFacebook(url);return{success:true,...r};}catch(e){return{success:false,error:e.message};}}
export async function downloadToFile(url){return downloadBuffer(url);}
export default{name:'facebook',aliases:['fb','fbdl','fbvideo'],description:'Download Facebook videos and reels',category:'downloaders',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const url=(args[0]||m.quoted?.text||'').trim();
  if(!url)return sock.sendMessage(jid,{text:`📘 *FACEBOOK*\n${PREFIX}fb <url>\n> *Powered by Wish-Bot*`},{quoted:m});
  await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});
  try{const info=await resolveFacebook(url);const buf=await downloadBuffer(info.videoUrl);const mb=(buf.length/1048576).toFixed(1);
   await sock.sendMessage(jid,{video:buf,mimetype:'video/mp4',caption:`📘 Facebook Video • ${mb}MB | 🤖 ${getBotName()}`},{quoted:m});
   await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});
  }catch(e){await sock.sendMessage(jid,{react:{text:'❌',key:m.key}}).catch(()=>{});return sock.sendMessage(jid,{text:`❌ *Facebook failed:* ${e.message}`},{quoted:m});}
 }};
