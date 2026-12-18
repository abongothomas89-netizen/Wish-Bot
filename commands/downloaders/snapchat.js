import { resolveSnapchat, downloadBuffer } from '../../lib/socialDownloader.js';
import { getBotName } from '../../lib/botname.js';
export default{name:'snapchat',aliases:['snap','sc'],description:'Download Snapchat Spotlight videos',category:'downloaders',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const url=(args[0]||'').trim();
  if(!url)return sock.sendMessage(jid,{text:`👻 *SNAPCHAT*\n${PREFIX}snapchat <spotlight url>\n> *Powered by Wish-Bot*`},{quoted:m});
  await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});
  try{const{videoUrl}=await resolveSnapchat(url);const buf=await downloadBuffer(videoUrl);
   await sock.sendMessage(jid,{video:buf,mimetype:'video/mp4',caption:`👻 Snapchat Spotlight | 🤖 ${getBotName()}`},{quoted:m});
   await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});
  }catch(e){await sock.sendMessage(jid,{react:{text:'❌',key:m.key}}).catch(()=>{});return sock.sendMessage(jid,{text:`❌ *Snapchat failed:* ${e.message}`},{quoted:m});}
 }};
