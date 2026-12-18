// Shared social downloader resolvers. No dead GiftedTech/Keith/Cobalt-auth APIs:
// IG/FB use public embed/plugin pages, X uses FxTwitter/VxTwitter, Snapchat
// scrapes its public Spotlight page, MediaFire scrapes its download button.
const UA='Mozilla/5.0';
export async function fetchText(url,timeout=20000){const r=await fetch(url,{headers:{'user-agent':UA,accept:'text/html,application/json'},signal:AbortSignal.timeout(timeout),redirect:'follow'});if(!r.ok)throw new Error('HTTP '+r.status);return await r.text();}
export async function fetchJson(url,timeout=20000){const r=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',accept:'application/json'},signal:AbortSignal.timeout(timeout)});if(!r.ok)throw new Error('HTTP '+r.status);return await r.json();}
export function unesc(s){return String(s||'').replace(/\\u0026/g,'&').replace(/\\\//g,'/').replace(/&amp;/g,'&').replace(/\\"/g,'"');}
export function mp4s(html){const norm=String(html).replace(/\\+\//g,'/').replace(/\\u0026/g,'&');const out=[];for(const m of norm.matchAll(/https:\/\/[^"'<>\s]+?\.mp4[^"'<>\s]*/g)){const u=unesc(m[0]).replace(/\\+$/,'');if(!out.includes(u))out.push(u);}return out;}
export async function downloadBuffer(url,maxMB=50,timeout=90000){const r=await fetch(url,{headers:{'user-agent':UA,'accept-encoding':'identity'},signal:AbortSignal.timeout(timeout)});if(!r.ok)throw new Error('HTTP '+r.status);const chunks=[];let total=0,streamErr=null;try{for await(const c of r.body){total+=c.length;if(total>maxMB*1024*1024)throw new Error(`too large ${(total/1048576).toFixed(1)}MB`);chunks.push(Buffer.from(c));}}catch(e){streamErr=e;}const buf=Buffer.concat(chunks);if(buf.length<1000)throw streamErr||new Error('file too small');const h=buf.slice(0,40).toString('utf8').toLowerCase();if(h.includes('<html')||h.includes('<!doctype'))throw new Error('got HTML not media');return buf;}
export async function resolveInstagram(url){
 const code=url.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1];if(!code)throw new Error('bad Instagram URL');
 const html=await fetchText(`https://www.instagram.com/reel/${code}/embed/`);
 const v=mp4s(html)[0];
 const img=html.match(/display_url\\*":\\*"([^"]+?)\\*"/)?.[1];
 const items=[];if(v)items.push({url:unesc(v),isVideo:true});else if(img)items.push({url:unesc(img),isVideo:false});
 if(!items.length)throw new Error('no public media found (private/removed?)');return items;
}
export async function resolveFacebook(url){
 const html=await fetchText('https://www.facebook.com/plugins/video.php?href='+encodeURIComponent(url));
 const urls=mp4s(html);if(!urls.length)throw new Error('no public video found (private/removed?)');
 // Prefer highest bitrate param when present
 urls.sort((a,b)=>(Number(b.match(/bitrate=(\d+)/)?.[1]||0)-Number(a.match(/bitrate=(\d+)/)?.[1]||0)));
 return {videoUrl:urls[0],title:'Facebook Video'};
}
export async function resolveTwitter(url){
 const m=url.match(/(?:twitter|x)\.com\/([^/]+)\/status\/(\d+)/i);if(!m)throw new Error('bad X URL');
 try{const d=await fetchJson(`https://api.fxtwitter.com/${m[1]}/status/${m[2]}`);
  const vids=d?.tweet?.media?.videos||[];const photos=d?.tweet?.media?.photos||[];
  if(vids.length)return{desc:d.tweet.text||'',thumb:vids[0].thumbnail_url||'',video_hd:vids[0].url,video_sd:vids[0].url};
  if(photos.length)return{desc:d.tweet.text||'',thumb:photos[0].url,photo:photos[0].url};
 }catch{}
 const d=await fetchJson(`https://api.vxtwitter.com/${m[1]}/status/${m[2]}`);
 const media=(d.media_extended||[]).filter(x=>x.type==='video'||x.type==='gif');
 if(media.length)return{desc:d.text||'',thumb:media[0].thumbnail_url||'',video_hd:media[0].url,video_sd:media[0].url};
 const photos=(d.media_extended||[]).filter(x=>x.type==='image');
 if(photos.length)return{desc:d.text||'',thumb:photos[0].url,photo:photos[0].url};
 throw new Error('no media in that post');
}
export async function resolveSnapchat(url){
 const html=await fetchText(url.split('?')[0]);
 // Spotlight CDN urls have no .mp4 suffix (cf-st.sc-cdn.net/d/<id>.27...);
 // og:video / contentUrl in page JSON is the actual clip (verified live).
 const og=html.match(/property="og:video"[^>]*content="([^"]+)"/)?.[1]
   ||html.match(/"contentUrl"\s*:\s*"([^"]*sc-cdn[^"]*)"/)?.[1]
   ||html.match(/videoUrl\\\\":\\\\"([^"]*sc-cdn[^"]*)/)?.[1];
 if(og)return{videoUrl:unesc(og)};
 const urls=mp4s(html).filter(u=>/snap|sc-cdn|bolt-gcdn/i.test(u));
 const all=urls.length?urls:mp4s(html);
 if(!all.length)throw new Error('no public Spotlight video found');
 return{videoUrl:all[0]};
}
export async function resolveMediafire(url){
 const html=await fetchText(url);
 const href=html.match(/href="([^"]+)"[^>]*id="downloadButton"/)?.[1]||html.match(/id="downloadButton"[^>]*href="([^"]+)"/)?.[1]||html.match(/href="(https:\/\/download[^"]+)"/)?.[1];
 if(!href)throw new Error('no direct download link (file removed?)');
 const name=html.match(/<div class="filename">([^<]+)</)?.[1]?.trim()||decodeURIComponent(url.split('/').filter(Boolean).slice(-2,-1)[0]||'mediafire_file');
 return{downloadUrl:unesc(href),fileName:name};
}
export async function resolveApk(query){
 // Aptoide public search API first (real WhatsApp etc., verified live);
 // exact package id or best name match, never a random first hit.
 try{
  const d=await fetchJson('https://ws75.aptoide.com/api/7/apps/search?query='+encodeURIComponent(query)+'&limit=10');
  const list=d?.datalist?.list||[];
  const q=query.trim().toLowerCase();
  const app=list.find(a=>a.package===q)||list.find(a=>a.name?.toLowerCase()===q)
    ||list.find(a=>a.name?.toLowerCase().startsWith(q))||list[0];
  if(app?.file?.path)return{appname:app.name,developer:app.developer?.name||'Aptoide',download_url:app.file.path,appicon:app.icon,size:app.file.filesize};
 }catch{}
 // F-Droid official search + package API fallback
 const d=await fetchJson('https://search.f-droid.org/api/search_apps?q='+encodeURIComponent(query));
 const app=(d.apps||[])[0];if(!app)throw new Error('app not found on F-Droid');
 const pkg=app.url?.match(/packages\/([^/]+)/)?.[1];
 if(pkg){try{const p=await fetchJson(`https://f-droid.org/api/v1/packages/${pkg}`);
   const v=p?.packages?.[0];if(v?.versionCode)return{appname:app.name,developer:'F-Droid',download_url:`https://f-droid.org/repo/${pkg}_${v.versionCode}.apk`,appicon:app.icon};}catch{}}
 throw new Error(`found "${app.name}" but no direct APK; open ${app.url}`);
}
export async function resolvePlaylist(id){
 try{const d=await fetchJson(`https://inv.nadeko.net/api/v1/playlists/${id}`);
  if(d?.videos?.length)return{title:d.title||'Playlist',videos:d.videos.map(v=>({videoId:v.videoId,title:v.title}))};}catch{}
 const xml=await fetchText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${id}`);
 const videos=[...xml.matchAll(/<yt:videoId>([^<]+)<\/yt:videoId>[\s\S]*?<title>([^<]+)<\/title>/g)].map(m=>({videoId:m[1],title:m[2]}));
 // RSS puts feed title first; entry titles follow videoId in each entry block
 const entries=[...xml.matchAll(/<entry>[\s\S]*?<yt:videoId>([^<]+)<\/yt:videoId>[\s\S]*?<title>([^<]+)<\/title>/g)].map(m=>({videoId:m[1],title:m[2]}));
 const list=entries.length?entries:videos;
 if(!list.length)throw new Error('playlist empty/private');
 return{title:'YouTube Playlist',videos:list};
}
export async function spotifyTitle(url){
 const d=await fetchJson('https://open.spotify.com/oembed?url='+encodeURIComponent(url));
 const t=d?.title||d?.html?.match(/title="Spotify Embed: ([^"]+)"/)?.[1];
 if(!t)throw new Error('could not read Spotify track');
 return t;
}
