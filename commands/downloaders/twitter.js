import { resolveTwitter, downloadBuffer } from '../../lib/socialDownloader.js';
import { getBotName } from '../../lib/botname.js';
export async function fetchTwitterMeta(url){return resolveTwitter(url);}
export default{name:'twitter',aliases:['twdl','xdl','twdown'],description:'Download Twitter/X videos',category:'downloaders',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const url=(args[0]||'').trim();
  if(!url)return sock.sendMessage(jid,{text:`🐦 *TWITTER/X*\n${PREFIX}twitter <url>\n> *Powered by Wish-Bot*`},{quoted:m});
  await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});
  try{const meta=await resolveTwitter(url);
   if(meta.photo){const buf=await downloadBuffer(meta.photo);await sock.sendMessage(jid,{image:buf,caption:`🐦 ${meta.desc||'X Photo'} | 🤖 ${getBotName()}`},{quoted:m});}
   else{const buf=await downloadBuffer(meta.video_hd||meta.video_sd);const mb=(buf.length/1048576).toFixed(1);
    await sock.sendMessage(jid,{video:buf,mimetype:'video/mp4',caption:`🐦 ${(meta.desc||'X Video').slice(0,200)}\n📦 ${mb}MB | 🤖 ${getBotName()}`},{quoted:m});}
   await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});
  }catch(e){await sock.sendMessage(jid,{react:{text:'❌',key:m.key}}).catch(()=>{});return sock.sendMessage(jid,{text:`❌ *Twitter/X failed:* ${e.message}`},{quoted:m});}
 }};
