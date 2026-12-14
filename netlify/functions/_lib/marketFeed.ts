/**
 * Tự động lấy giá cổ phiếu VN (HOSE/HNX/UPCoM), VN-Index, Vàng (SJC & XAU/USD),
 * chỉ số vĩ mô (DXY, US10Y, USD/VND) và biểu đồ nến OHLC từ các nguồn công khai miễn phí:
 * - VNDirect dchart API (cổ phiếu VN + VNINDEX)
 * - CafeF Gold History + PNJ API (vàng SJC trong nước)
 * - Yahoo Finance Chart API (XAU/USD, DXY, US10Y, USD/VND)
 * Mọi chỉ báo TA (MA20/50/200, RSI14, MACD, ATR14, avg_vol_20) được tính bằng code thuần trong src/core/indicators.ts.
 */
import { computeMarketFromBars, type OhlcvBar } from "../../../src/core/indicators";
import type { Candle, MarketData } from "../../../src/types/investment";

const TTL_MS = 5 * 60 * 1000; // 5 phút
const FETCH_TIMEOUT_MS = 6000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const barCache = new Map<string, CacheEntry<OhlcvBar[]>>();
const mdCache = new Map<string, CacheEntry<MarketData>>();

export const isLiveMarketEnabled = (): boolean => (process.env.LIVE_MARKET_ENABLED ?? "true").toLowerCase() !== "false";

function getFresh<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = map.get(key);
  if (!hit || hit.expiresAt < Date.now()) return null;
  return hit.value;
}

function setFresh<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttl = TTL_MS): void {
  map.set(key, { value, expiresAt: Date.now() + ttl });
}

const toIsoDate = (unixSec: number): string => new Date(unixSec * 1000).toISOString().slice(0, 10);

const YAHOO_SYMBOLS: Record<string, string> = {
  XAUUSD: "GC=F",
  DXY: "DX-Y.NYB",
  US10Y: "^TNX",
  USDVND: "VND=X",
};

const INDEX_TICKERS = new Set(["VNINDEX", "HNXINDEX", "UPCOM", "VN30"]);

/** Lấy chuỗi nến OHLCV ngày từ VNDirect dchart (~380 ngày lịch => đủ tính MA200). */
async function fetchVnDirectBars(ticker: string): Promise<OhlcvBar[]> {
  const cached = getFresh(barCache, `vnd:${ticker}`);
  if (cached) return cached;

  const to = Math.floor(Date.now() / 1000);
  const from = to - 380 * 86400;
  const url = `https://dchart-api.vndirect.com.vn/dchart/history?symbol=${encodeURIComponent(ticker)}&resolution=D&from=${from}&to=${to}`;
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) return [];
  const data = (await res.json()) as { s?: string; t?: number[]; o?: number[]; h?: number[]; l?: number[]; c?: number[]; v?: number[] };
  if (data.s !== "ok" || !Array.isArray(data.t) || !Array.isArray(data.c) || data.t.length === 0) return [];

  // Cổ phiếu VN trên VNDirect dchart tính theo nghìn đồng (vd 27.5 => 27,500 VNĐ); chỉ số giữ nguyên.
  const mult = INDEX_TICKERS.has(ticker) ? 1 : 1000;
  const bars: OhlcvBar[] = [];
  for (let i = 0; i < data.t.length; i++) {
    const t = data.t[i];
    const o = data.o?.[i];
    const h = data.h?.[i];
    const l = data.l?.[i];
    const c = data.c[i];
    const v = data.v?.[i] ?? 0;
    if (typeof t !== "number" || typeof c !== "number" || !Number.isFinite(c)) continue;
    const close = Math.round(c * mult * 100) / 100;
    const open = typeof o === "number" && Number.isFinite(o) ? Math.round(o * mult * 100) / 100 : close;
    const high = typeof h === "number" && Number.isFinite(h) ? Math.round(h * mult * 100) / 100 : Math.max(open, close);
    const low = typeof l === "number" && Number.isFinite(l) ? Math.round(l * mult * 100) / 100 : Math.min(open, close);
    bars.push({ time: toIsoDate(t), open, high, low, close, volume: Number.isFinite(v) ? v : 0 });
  }
  // Khử trùng ngày nếu có, giữ bản ghi sau cùng
  const byDate = new Map<string, OhlcvBar>();
  for (const b of bars) byDate.set(b.time, b);
  const clean = [...byDate.values()].sort((a, b) => a.time.localeCompare(b.time));
  if (clean.length > 0) setFresh(barCache, `vnd:${ticker}`, clean);
  return clean;
}

/** Lấy dữ liệu từ Yahoo Finance chart API (XAUUSD, DXY, US10Y, USDVND). */
async function fetchYahooBars(ticker: string, range = "6mo"): Promise<OhlcvBar[]> {
  const symbol = YAHOO_SYMBOLS[ticker];
  if (!symbol) return [];
  const cached = getFresh(barCache, `yf:${ticker}`);
  if (cached) return cached;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) return [];
  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: { quote?: Array<{ open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }> };
      }>;
    };
  };
  const r = json.chart?.result?.[0];
  const ts = r?.timestamp ?? [];
  const q = r?.indicators?.quote?.[0];
  if (!q || ts.length === 0) return [];

  const byDate = new Map<string, OhlcvBar>();
  for (let i = 0; i < ts.length; i++) {
    const close = q.close?.[i];
    if (typeof close !== "number" || !Number.isFinite(close)) continue;
    const open = typeof q.open?.[i] === "number" ? q.open[i]! : close;
    const high = typeof q.high?.[i] === "number" ? q.high[i]! : Math.max(open, close);
    const low = typeof q.low?.[i] === "number" ? q.low[i]! : Math.min(open, close);
    const vol = typeof q.volume?.[i] === "number" ? q.volume[i]! : 0;
    const time = toIsoDate(ts[i]!);
    byDate.set(time, { time, open, high, low, close, volume: vol });
  }
  const clean = [...byDate.values()].sort((a, b) => a.time.localeCompare(b.time));
  if (clean.length > 0) setFresh(barCache, `yf:${ticker}`, clean);
  return clean;
}

/** Lấy giá vàng SJC trong nước (đơn vị: VNĐ/lượng) từ CafeF (kèm lịch sử nến) và PNJ làm dự phòng. */
async function fetchSjcGold(): Promise<{ market: MarketData | null; bars: OhlcvBar[] }> {
  const cachedBars = getFresh(barCache, "gold:SJC");
  const cachedMd = getFresh(mdCache, "gold:SJC");
  if (cachedBars && cachedMd) return { market: cachedMd, bars: cachedBars };

  // 1) CafeF gold history (trả về cả lịch sử SJC theo ngày — đơn vị triệu VNĐ/lượng)
  try {
    const res = await fetch("https://cafef.vn/du-lieu/Ajax/ajaxgoldpricehistory.ashx?index=1m", {
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.ok) {
      const j = (await res.json()) as {
        Data?: {
          goldPriceWorldHistories?: Array<{ name?: string; buyPrice?: number; sellPrice?: number; createdAt?: string }>;
        };
      };
      const hist = (j.Data?.goldPriceWorldHistories ?? []).filter(
        (x) => typeof x.sellPrice === "number" && x.sellPrice > 0 && typeof x.createdAt === "string",
      );
      if (hist.length > 0) {
        const byDate = new Map<string, OhlcvBar>();
        // hist mới nhất nằm đầu => đảo ngược để giữ giá cuối ngày
        for (const h of [...hist].reverse()) {
          const time = h.createdAt!.slice(0, 10);
          const sell = Math.round(h.sellPrice! * 1_000_000);
          const buy = typeof h.buyPrice === "number" && h.buyPrice > 0 ? Math.round(h.buyPrice * 1_000_000) : sell;
          byDate.set(time, { time, open: buy, high: Math.max(buy, sell), low: Math.min(buy, sell), close: sell, volume: 0 });
        }
        const bars = [...byDate.values()].sort((a, b) => a.time.localeCompare(b.time));
        const md = computeMarketFromBars("SJC", bars, hist[0]!.createdAt ?? new Date().toISOString());
        setFresh(barCache, "gold:SJC", bars);
        setFresh(mdCache, "gold:SJC", md);
        return { market: md, bars };
      }
    }
  } catch {
    /* thử PNJ */
  }

  // 2) Dự phòng: PNJ public gold API (giaban tính theo nghìn VNĐ/chỉ => × 10,000 = VNĐ/lượng)
  try {
    const res = await fetch("https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00", {
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.ok) {
      const j = (await res.json()) as { data?: Array<{ masp?: string; giaban?: number; giamua?: number }> };
      const sjc = j.data?.find((x) => x.masp === "SJC");
      if (sjc && typeof sjc.giaban === "number" && sjc.giaban > 0) {
        const price = Math.round(sjc.giaban * 10_000);
        const md: MarketData = {
          ticker: "SJC",
          price,
          change_pct: null,
          volume: null,
          avg_vol_20: null,
          ma20: null,
          ma50: null,
          ma200: null,
          rsi14: null,
          macd: null,
          atr14: null,
          updated_at: new Date().toISOString(),
        };
        setFresh(mdCache, "gold:SJC", md);
        return { market: md, bars: [] };
      }
    }
  } catch {
    /* bỏ qua */
  }
  return { market: null, bars: [] };
}

/** Lấy MarketData cho một mã cụ thể (có cache 5 phút). */
export async function fetchLiveMarketTicker(ticker: string): Promise<MarketData | null> {
  if (!isLiveMarketEnabled()) return null;
  const t = ticker.toUpperCase();
  const cached = getFresh(mdCache, t);
  if (cached) return cached;

  try {
    if (t === "SJC") return (await fetchSjcGold()).market;
    if (YAHOO_SYMBOLS[t]) {
      const bars = await fetchYahooBars(t);
      if (bars.length === 0) return null;
      const md = computeMarketFromBars(t, bars);
      setFresh(mdCache, t, md);
      return md;
    }
    // Cổ phiếu VN (HOSE/HNX/UPCoM) hoặc chỉ số VN (VNINDEX, VN30...)
    if (/^[A-Z]{3}$/.test(t) || INDEX_TICKERS.has(t)) {
      const bars = await fetchVnDirectBars(t);
      if (bars.length === 0) return null;
      const md = computeMarketFromBars(t, bars);
      setFresh(mdCache, t, md);
      return md;
    }
  } catch {
    return null;
  }
  return null;
}

/** Lấy đồng thời nhiều mã (an toàn, không lỗi dây chuyền). */
export async function fetchLiveMarketBatch(tickers: string[]): Promise<MarketData[]> {
  if (!isLiveMarketEnabled()) return [];
  const unique = [...new Set(tickers.map((t) => t.toUpperCase()))];
  const results = await Promise.allSettled(unique.map((t) => fetchLiveMarketTicker(t)));
  const out: MarketData[] = [];
  for (const r of results) if (r.status === "fulfilled" && r.value) out.push(r.value);
  return out;
}

/** Lấy chuỗi nến OHLC (tối đa 120 phiên gần nhất) cho TradingView Lightweight Charts. */
export async function fetchLiveCandles(ticker: string): Promise<Candle[]> {
  if (!isLiveMarketEnabled()) return [];
  const t = ticker.toUpperCase();
  try {
    let bars: OhlcvBar[] = [];
    if (t === "SJC") bars = (await fetchSjcGold()).bars;
    else if (YAHOO_SYMBOLS[t]) bars = await fetchYahooBars(t, "6mo");
    else if (/^[A-Z]{3}$/.test(t) || INDEX_TICKERS.has(t)) bars = await fetchVnDirectBars(t);
    return bars.slice(-250).map(({ time, open, high, low, close, volume }) => ({ time, open, high, low, close, volume }));
  } catch {
    return [];
  }
}
