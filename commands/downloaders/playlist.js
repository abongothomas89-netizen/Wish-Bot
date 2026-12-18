import { resolvePlaylist } from '../../lib/socialDownloader.js';
import { createYtHandler } from '../../lib/ytDownloader.js';
export default{name:'playlist',aliases:['pl','plist','playlists'],description:'Download songs from YouTube playlists',category:'music',
 async execute(sock,m,args,PREFIX='.'){const jid=m.key.remoteJid;const q=args.join(' ').trim();
  if(!q)return sock.sendMessage(jid,{text:`🎵 *PLAYLIST*\n${PREFIX}playlist <playlist url or search>\n> *Powered by Wish-Bot*`},{quoted:m});
  const id=q.match(/list=([A-Za-z0-9_-]+)/)?.[1];
  if(!id){ // search term: download top matches as audio via shared YT core
   return createYtHandler({mode:'audio',label:'playlist'})(sock,m,args,PREFIX);}
  await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});
  try{const pl=await resolvePlaylist(id);
   await sock.sendMessage(jid,{text:`🎵 *${pl.title}*\n${pl.videos.length} tracks — sending first ${Math.min(3,pl.videos.length)}`},{quoted:m});
   const handler=createYtHandler({mode:'audio',label:'playlist'});
   for(const v of pl.videos.slice(0,3)){await handler(sock,m,[`https://youtube.com/watch?v=${v.videoId}`],PREFIX);}
  }catch(e){return sock.sendMessage(jid,{text:`❌ *Playlist failed:* ${e.message}`},{quoted:m});}
 }};
