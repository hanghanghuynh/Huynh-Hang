/**
 * Tự động tổng hợp tin tức kinh tế, tài chính, chứng khoán & vĩ mô từ các nguồn RSS công khai uy tín:
 * CafeF, VnEconomy, Vietstock, Federal Reserve (Fed).
 * Tự động gắn thẻ related_tickers khớp với danh mục & watchlist. Cache 10 phút trong bộ nhớ.
 */
import type { NewsItem } from "../../../src/types/investment";

const NEWS_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

interface FeedSpec {
  source: string;
  url: string;
  category: string;
}

const FEEDS: FeedSpec[] = [
  { source: "CafeF", url: "https://cafef.vn/thi-truong-chung-khoan.rss", category: "Chứng khoán" },
  { source: "CafeF", url: "https://cafef.vn/vi-mo-dau-tu.rss", category: "Vĩ mô" },
  { source: "VnEconomy", url: "https://vneconomy.vn/chung-khoan.rss", category: "Chứng khoán" },
  { source: "VnEconomy", url: "https://vneconomy.vn/tai-chinh.rss", category: "Vĩ mô" },
  { source: "Vietstock", url: "https://vietstock.vn/830/chung-khoan/co-phieu.rss", category: "Doanh nghiệp" },
  { source: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml", category: "Vĩ mô" },
];

let cache: { items: Omit<NewsItem, "related_tickers">[]; expiresAt: number } | null = null;

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tagText(block: string, tag: string): string {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(block);
  return m ? decodeEntities(m[1]!) : "";
}

function parseIsoDate(raw: string): string {
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date().toISOString();
}

export function parseRssItems(xml: string, feed: FeedSpec): Omit<NewsItem, "related_tickers">[] {
  const out: Omit<NewsItem, "related_tickers">[] = [];
  const matches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  for (const block of matches.slice(0, 15)) {
    const title = tagText(block, "title");
    const url = tagText(block, "link");
    const pub = tagText(block, "pubDate") || tagText(block, "dc:date");
    if (!title || !url || !/^https?:\/\//i.test(url)) continue;
    out.push({ published_at: parseIsoDate(pub), source: feed.source, title, url, category: feed.category });
  }
  return out;
}

async function loadRawFeeds(): Promise<Omit<NewsItem, "related_tickers">[]> {
  if (cache && cache.expiresAt > Date.now()) return cache.items;
  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const res = await fetch(feed.url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) return [];
      return parseRssItems(await res.text(), feed);
    }),
  );
  const seen = new Set<string>();
  const items: Omit<NewsItem, "related_tickers">[] = [];
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const item of r.value) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      items.push(item);
    }
  }
  items.sort((a, b) => b.published_at.localeCompare(a.published_at));
  if (items.length > 0) cache = { items, expiresAt: Date.now() + NEWS_TTL_MS };
  return items;
}

const GOLD_RE = /\b(vàng|sjc|xau|kim loại quý|gold)\b/i;

/** Lấy tin tức mới nhất và tự động gắn related_tickers theo danh sách mã đang nắm/theo dõi. */
export async function fetchLiveNews(trackedTickers: string[]): Promise<NewsItem[]> {
  if ((process.env.LIVE_MARKET_ENABLED ?? "true").toLowerCase() === "false") return [];
  const raw = await loadRawFeeds();
  const cleanTickers = [...new Set(trackedTickers.map((t) => t.toUpperCase()).filter((t) => /^[A-Z]{3}$/.test(t)))];
  const regexes = cleanTickers.map((t) => [t, new RegExp(`(?<![A-Z0-9])${t}(?![A-Z0-9])`)] as const);

  return raw.slice(0, 80).map((item) => {
    const related: string[] = [];
    for (const [t, re] of regexes) if (re.test(item.title)) related.push(t);
    if (GOLD_RE.test(item.title) && !related.includes("SJC")) related.push("SJC");
    return { ...item, related_tickers: related };
  });
}
