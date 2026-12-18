import { resolveApk, downloadBuffer } from '../../lib/socialDownloader.js';
import { getBotName } from '../../lib/botname.js';
export default{name:'apk',aliases:['app','apkdownload','apkdl'],description:'Download APK files',category:'Downloader',
 async execute(sock,m,args,prefix='.'){const jid=m.key.remoteJid;
  if(!args?.[0])return sock.sendMessage(jid,{text:`📱 *APK*\n${prefix}apk <app name>\n> *Powered by Wish-Bot*`},{quoted:m});
  await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});
  try{const r=await resolveApk(args.join(' '));if(r.size&&r.size>95*1048576){await sock.sendMessage(jid,{text:`📱 *${r.appname}* (${(r.size/1048576).toFixed(1)}MB — too big to send here)\n⬇️ ${r.download_url}`},{quoted:m});await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});return;}const buf=await downloadBuffer(r.download_url,100,120000);const mb=(buf.length/1048576).toFixed(1);
   await sock.sendMessage(jid,{document:buf,fileName:`${r.appname.replace(/[^a-zA-Z0-9]/g,'_')}.apk`,mimetype:'application/vnd.android.package-archive',caption:`📱 *${r.appname}*\n📦 ${mb}MB | 🤖 ${getBotName()}`},{quoted:m});
   await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});
  }catch(e){await sock.sendMessage(jid,{react:{text:'❌',key:m.key}}).catch(()=>{});return sock.sendMessage(jid,{text:`❌ *APK failed:* ${e.message}`},{quoted:m});}
 }};
