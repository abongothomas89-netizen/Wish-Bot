import { getActionSession, deleteActionSession } from '../../lib/actionSession.js';
import { downloadFacebook, downloadToFile } from './facebook.js';
import { getBotName } from '../../lib/botname.js';
export default{name:'fbdlget',aliases:[],description:'Download Facebook video from preview session',category:'downloaders',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const senderClean=(m.key.participant||m.key.remoteJid).split(':')[0].split('@')[0];
  const key=`fb:${senderClean}:${jid.split('@')[0]}`;const session=getActionSession(key);
  if(!session?.url)return sock.sendMessage(jid,{text:`❌ No session. Send ${PREFIX}fb <url> again`},{quoted:m});
  deleteActionSession(key);const r=await downloadFacebook(session.url);
  if(!r.success)return sock.sendMessage(jid,{text:`❌ Download failed: ${r.error}`},{quoted:m});
  const buf=await downloadToFile(r.videoUrl);
  await sock.sendMessage(jid,{video:buf,mimetype:'video/mp4',caption:`📘 Facebook Video | 🤖 ${getBotName()}`},{quoted:m});
 }};
