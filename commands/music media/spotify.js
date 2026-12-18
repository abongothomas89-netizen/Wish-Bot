import { spotifyTitle } from '../../lib/socialDownloader.js';
import { createYtHandler } from '../../lib/ytDownloader.js';
export default{name:'spotify',aliases:['spot','spdl','spotifydl','spotid'],category:'Downloader',description:'Download tracks from Spotify',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const query=(args.join(' ')||m.quoted?.text||'').trim();
  if(!query)return sock.sendMessage(jid,{text:`🎵 *SPOTIFY*\n${PREFIX}spotify <track url or song name>\n> *Powered by Wish-Bot*`},{quoted:m});
  if(/open\.spotify\.com|spotify\.link/i.test(query)){
   try{const title=await spotifyTitle(query);
    return createYtHandler({mode:'audio',label:'spotify'})(sock,m,[title],PREFIX);
   }catch(e){return sock.sendMessage(jid,{text:`❌ *Spotify failed:* ${e.message}`},{quoted:m});}}
  return createYtHandler({mode:'audio',label:'spotify'})(sock,m,args,PREFIX);
 }};
