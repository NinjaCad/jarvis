// YouTube: latest videos + stats for your channels.
// .env:
//   YOUTUBE_CHANNELS="@handle1,@handle2"   (handles, channel URLs, or UC... channel IDs)
//   YOUTUBE_API_KEY=...                     (optional; adds likes, comments, subscribers)
// Without an API key it uses YouTube's public RSS feed (views per video).
import { Router } from "express";

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36", "Accept-Language": "en-US,en;q=0.9" };
const channelsEnv = () =>
  (process.env.YOUTUBE_CHANNELS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const key = () => process.env.YOUTUBE_API_KEY || "";

const idCache = new Map(); // input -> { id, title }
let cache = { at: 0, data: null };

async function resolveChannel(input) {
  if (idCache.has(input)) return idCache.get(input);
  let id = input.match(/(UC[\w-]{22})/)?.[1];
  let title = null;
  if (!id) {
    const handle = input.replace(/^https?:\/\/(www\.)?youtube\.com\//, "").replace(/^@?/, "@").split(/[/?]/)[0];
    if (key()) {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet&forHandle=${encodeURIComponent(handle)}&key=${key()}`).then((x) => x.json());
      id = r.items?.[0]?.id;
      title = r.items?.[0]?.snippet?.title;
    }
    if (!id) {
      const html = await fetch(`https://www.youtube.com/${handle}`, { headers: UA }).then((x) => x.text());
      id =
        html.match(/<meta itemprop="identifier" content="(UC[\w-]{22})"/)?.[1] ||
        html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ||
        html.match(/youtube\.com\/channel\/(UC[\w-]{22})/)?.[1];
      title = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || null;
    }
    if (!id) throw new Error(`Couldn't find the YouTube channel "${input}"`);
  }
  const out = { id, title };
  idCache.set(input, out);
  return out;
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// Subscriber count from the public channel page (no API key needed). Approximate (e.g. "1.2K").
async function scrapeSubs(id) {
  try {
    const html = await fetch(`https://www.youtube.com/channel/${id}`, { headers: UA }).then((r) => r.text());
    const m = html.match(/"(?:simpleText|content)":"([\d.,]+)\s*([KMB]?) subscribers?"/) || html.match(/([\d.,]+)\s*([KMB]?) subscribers?/);
    if (!m) return null;
    return Math.round(parseFloat(m[1].replace(/,/g, "")) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2]] || 1));
  } catch {
    return null;
  }
}

async function viaRss(ch) {
  // YouTube's feed has short outages. Show the subscriber count anyway when it does.
  const subs = scrapeSubs(ch.id);
  try { return await readFeed(ch, subs); } catch (e) {
    const subscribers = await subs;
    if (subscribers == null) throw e;
    return { id: ch.id, title: decode(ch.title || ""), subscribers, videos: [], feedError: e.message, source: "rss" };
  }
}
async function readFeed(ch, subs) {
  const xml = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`, { headers: UA }).then((r) => {
    if (!r.ok) throw new Error(`YouTube feed ${r.status}`);
    return r.text();
  });
  const title = decode(xml.match(/<title>([^<]+)<\/title>/)?.[1] || ch.title || "");
  const videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 5).map(([, e]) => ({
    id: e.match(/<yt:videoId>([^<]+)/)?.[1],
    title: decode(e.match(/<title>([^<]+)/)?.[1] || ""),
    published: e.match(/<published>([^<]+)/)?.[1],
    views: Number(e.match(/<media:statistics views="(\d+)"/)?.[1] ?? NaN),
    likes: Number(e.match(/<media:starRating count="(\d+)"/)?.[1] ?? NaN),
    comments: null,
  }));
  return { id: ch.id, title, subscribers: await subs, totalViews: null, videoCount: null, videos, source: "rss" };
}

async function viaApi(ch) {
  const k = key();
  const c = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&id=${ch.id}&key=${k}`).then((r) => r.json());
  if (c.error) throw new Error(`YouTube API: ${c.error.message}`);
  const info = c.items?.[0];
  if (!info) throw new Error("Channel not found");
  const uploads = info.contentDetails.relatedPlaylists.uploads;
  const pl = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=5&playlistId=${uploads}&key=${k}`).then((r) => r.json());
  const ids = (pl.items || []).map((i) => i.contentDetails.videoId).join(",");
  const v = ids ? await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids}&key=${k}`).then((r) => r.json()) : { items: [] };
  const s = info.statistics;
  return {
    id: ch.id,
    title: info.snippet.title,
    subscribers: s.hiddenSubscriberCount ? null : Number(s.subscriberCount),
    totalViews: Number(s.viewCount),
    videoCount: Number(s.videoCount),
    videos: (v.items || []).map((x) => ({
      id: x.id,
      title: x.snippet.title,
      published: x.snippet.publishedAt,
      views: Number(x.statistics.viewCount ?? NaN),
      likes: Number(x.statistics.likeCount ?? NaN),
      comments: Number(x.statistics.commentCount ?? NaN),
    })),
    source: "api",
  };
}

async function summary(force) {
  if (!force && cache.data && Date.now() - cache.at < (cache.data.channels.some((c) => c.error || c.feedError) ? 1 : key() ? 2 : 10) * 60 * 1000) return cache.data;
  const channels = await Promise.all(
    channelsEnv().map(async (input) => {
      try {
        const ch = await resolveChannel(input);
        return key() ? await viaApi(ch) : await viaRss(ch);
      } catch (e) {
        return { input, error: String(e.message || e) };
      }
    }),
  );
  cache = { at: Date.now(), data: { channels, fetchedAt: Date.now(), hasKey: !!key() } };
  return cache.data;
}

export default {
  id: "youtube",
  name: "YouTube",
  panel: "youtube",
  weight: 1,
  async status() {
    return { configured: channelsEnv().length > 0, channels: channelsEnv(), hasKey: !!key() };
  },
  router() {
    const r = Router();
    r.get("/summary", async (req, res, next) => {
      try {
        if (!channelsEnv().length) return res.status(400).json({ error: "Add YOUTUBE_CHANNELS to .env" });
        res.json(await summary(req.query.refresh === "1"));
      } catch (e) {
        next(e);
      }
    });
    return r;
  },
};
