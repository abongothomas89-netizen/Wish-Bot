import { getActionSession, deleteActionSession } from '../../lib/actionSession.js';
import { downloadInstagram } from './instagram.js';
import { getBotName } from '../../lib/botname.js';
export default{name:'igdlget',aliases:[],description:'Download Instagram media from preview session',category:'downloaders',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const senderClean=(m.key.participant||m.key.remoteJid).split(':')[0].split('@')[0];
  const key=`ig:${senderClean}:${jid.split('@')[0]}`;const session=getActionSession(key);
  if(!session?.url)return sock.sendMessage(jid,{text:`❌ No session. Send ${PREFIX}ig <url> again`},{quoted:m});
  deleteActionSession(key);const r=await downloadInstagram(session.url);
  if(!r.success)return sock.sendMessage(jid,{text:`❌ Download failed: ${r.error}`},{quoted:m});
  for(const it of r.items)await sock.sendMessage(jid,it.isVideo?{video:it.buffer,mimetype:'video/mp4',caption:`📷 Instagram | 🤖 ${getBotName()}`}:{image:it.buffer,caption:`📷 Instagram | 🤖 ${getBotName()}`},{quoted:m});
 }};
