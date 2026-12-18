// commands/utility/news.js
// NewsAPI key from env only (NEWS_API_KEY or NEWSAPI_KEY); no key / API
// failure falls back to Google News RSS so the command always works.
function decodeEntities(s='') {
  return s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'");
}
export async function fetchNewsRss(query, fetchImpl = fetch) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-KE&gl=KE&ceid=KE:en`;
  const res = await fetchImpl(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('RSS HTTP ' + res.status);
  const xml = await res.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 5).map(m => ({
    title: decodeEntities(m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g,'') || ''),
    url: decodeEntities(m[1].match(/<link>([\s\S]*?)<\/link>/)?.[1] || ''),
  })).filter(a => a.title && a.url);
}
export default {
  name: "news",
  alias: ["headlines"],
  aliases: ["headlines"],
  description: "Get the latest news headlines in a Wish-Bot-themed style",
  category: "utility",
  async execute(sock, m, args) {
    const chatId = m.key.remoteJid;
    const query = args.length > 0 ? args.join(" ") : "technology";
    try {
      let articles = null;
      const apiKey = process.env.NEWS_API_KEY || process.env.NEWSAPI_KEY || '';
      if (apiKey) {
        try {
          const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}&sortBy=publishedAt&pageSize=5&apiKey=${encodeURIComponent(apiKey)}`;
          const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.articles?.length) articles = data.articles;
        } catch { /* fall through to RSS */ }
      }
      if (!articles) articles = await fetchNewsRss(query);
      if (!articles.length) {
        return sock.sendMessage(chatId, { text: `🤖❌ No news found for *${query}*.` }, { quoted: m });
      }
      let newsList = `\n🌙🤖 *Wish-Bot News* 🤖🌙\n│\n🔎 Topic: *${query.toUpperCase()}*\n\n`;
      articles.slice(0, 5).forEach((article, i) => {
        newsList += `🐾 *${i + 1}. ${article.title}*\n🌐 ${article.url}\n\n`;
      });
      newsList += `│\n⚡ Wish-Bot delivers the freshest headlines\n`;
      await sock.sendMessage(chatId, { text: newsList }, { quoted: m });
    } catch (err) {
      console.error("❌ Error in news command:", err.message);
      await sock.sendMessage(chatId, { text: "🤖⚠️ Wish-Bot couldn't fetch the news... try again later." }, { quoted: m });
    }
  }
};
