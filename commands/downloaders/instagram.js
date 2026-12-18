import { resolveInstagram, downloadBuffer } from '../../lib/socialDownloader.js';
import { getBotName } from '../../lib/botname.js';
export async function downloadInstagram(url){
 try{const items=[];for(const it of await resolveInstagram(url)){const buf=await downloadBuffer(it.url);items.push({buffer:buf,isVideo:it.isVideo});}
 return{success:true,items,source:'embed'};}catch(e){return{success:false,error:e.message};}
}
export default{name:'instagram',aliases:['ig','igdl','insta'],description:'Download Instagram reels / posts',category:'downloaders',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const url=(args[0]||'').trim();
  if(!url)return sock.sendMessage(jid,{text:`📷 *INSTAGRAM*\n${PREFIX}ig <url>\n> *Powered by Wish-Bot*`},{quoted:m});
  await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});
  const r=await downloadInstagram(url);
  if(!r.success){await sock.sendMessage(jid,{react:{text:'❌',key:m.key}}).catch(()=>{});return sock.sendMessage(jid,{text:`❌ *Instagram failed:* ${r.error}`},{quoted:m});}
  for(const it of r.items){const mb=(it.buffer.length/1048576).toFixed(1);
   await sock.sendMessage(jid,it.isVideo?{video:it.buffer,mimetype:'video/mp4',caption:`📷 Instagram • ${mb}MB | 🤖 ${getBotName()}`}:{image:it.buffer,caption:`📷 Instagram • ${mb}MB | 🤖 ${getBotName()}`},{quoted:m});}
  await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});
 }};
