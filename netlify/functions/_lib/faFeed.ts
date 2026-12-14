/**
 * Tự động lấy dữ liệu cơ bản (FA) mới nhất cho cổ phiếu VN từ nguồn công khai miễn phí:
 * - Nguồn chính: Vietcap IQ (`iq.vietcap.com.vn/.../statistics-financial`) — đầy đủ ROE, P/E, P/E TB 5 năm, P/B, Nợ/VCSH, cổ tức, NPL (ngân hàng), CFO & LNST TTM.
 * - Nguồn dự phòng: Simplize (`api.simplize.vn/api/company/summary/...`) — ROE, P/E, P/B, cổ tức.
 * Quy tắc an toàn: chỉ số nào không có => `null`, tuyệt đối không bịa số liệu.
 */
import type { Fundamentals } from "../../../src/types/investment";
import { isLiveMarketEnabled } from "./marketFeed";

export const FA_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 ngày
const FETCH_TIMEOUT_MS = 6500;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

const memCache = new Map<string, { value: Fundamentals; fetchedAt: number }>();

const numOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const round2 = (v: number): number => Math.round(v * 100) / 100;

interface VietcapRatioRow {
  year?: string | number;
  quarter?: number;
  marketCap?: number;
  dividendYield?: number;
  pe?: number;
  pb?: number;
  priceToCashFlow?: number;
  debtToEquity?: number;
  roe?: number;
  npl?: number;
}

async function fetchVietcapFa(ticker: string): Promise<Fundamentals | null> {
  const url = `https://iq.vietcap.com.vn/api/iq-insight-service/v1/company/${encodeURIComponent(ticker)}/statistics-financial`;
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) return null;
  const json = (await res.json()) as { successful?: boolean; data?: VietcapRatioRow[] };
  const rows = Array.isArray(json.data) ? json.data : [];
  if (rows.length === 0) return null;

  const last = rows[rows.length - 1]!;
  const period = last.year && last.quarter ? `${last.year}Q${last.quarter}` : new Date().toISOString().slice(0, 7);

  const peRaw = numOrNull(last.pe);
  const pe = peRaw !== null && peRaw > 0 ? round2(peRaw) : null;
  const peHistory = rows
    .slice(-20)
    .map((r) => numOrNull(r.pe))
    .filter((x): x is number => x !== null && x > 0 && x < 200);
  const pe_5y_avg = peHistory.length > 0 ? round2(peHistory.reduce((a, b) => a + b, 0) / peHistory.length) : null;

  const pbRaw = numOrNull(last.pb);
  const pb = pbRaw !== null && pbRaw > 0 ? round2(pbRaw) : null;

  const roeRaw = numOrNull(last.roe);
  const roe = roeRaw !== null ? round2(roeRaw * 100) : null;

  const deRaw = numOrNull(last.debtToEquity);
  const debt_to_equity = deRaw !== null && deRaw >= 0 ? round2(deRaw) : null;

  const divRaw = numOrNull(last.dividendYield);
  const div_yield = divRaw !== null && divRaw >= 0 ? round2(divRaw * 100) : null;

  const nplRaw = numOrNull(last.npl);
  const npl = nplRaw !== null && nplRaw > 0 ? round2(nplRaw * 100) : null;

  const mcap = numOrNull(last.marketCap);
  const ptcf = numOrNull(last.priceToCashFlow);
  const cfo = mcap !== null && mcap > 0 && ptcf !== null && ptcf !== 0 ? Math.round(mcap / ptcf / 1e9) : null;
  const net_profit = mcap !== null && mcap > 0 && peRaw !== null && peRaw !== 0 ? Math.round(mcap / peRaw / 1e9) : null;
  const cfo_to_profit = cfo !== null && net_profit !== null && net_profit > 0 ? round2(cfo / net_profit) : null;

  return {
    ticker,
    period,
    cfo,
    net_profit,
    cfo_to_profit,
    roe,
    debt_to_equity,
    pe,
    pe_5y_avg,
    pb,
    div_yield,
    npl,
    updated_at: new Date().toISOString(),
  };
}

async function fetchSimplizeFa(ticker: string): Promise<Fundamentals | null> {
  const url = `https://api.simplize.vn/api/company/summary/${encodeURIComponent(ticker)}`;
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    data?: {
      roe?: number;
      peRatio?: number;
      pbRatio?: number;
      dividendYieldCurrent?: number;
      analysisUpdated?: string;
    };
  };
  const d = json.data;
  if (!d) return null;

  const roe = numOrNull(d.roe) !== null ? round2(d.roe!) : null;
  const pe = numOrNull(d.peRatio) !== null && d.peRatio! > 0 ? round2(d.peRatio!) : null;
  const pb = numOrNull(d.pbRatio) !== null && d.pbRatio! > 0 ? round2(d.pbRatio!) : null;
  const div_yield = numOrNull(d.dividendYieldCurrent) !== null && d.dividendYieldCurrent! >= 0 ? round2(d.dividendYieldCurrent!) : null;
  if (roe === null && pe === null && pb === null && div_yield === null) return null;

  return {
    ticker,
    period: typeof d.analysisUpdated === "string" && d.analysisUpdated.length >= 7 ? d.analysisUpdated.slice(0, 7) : new Date().toISOString().slice(0, 7),
    cfo: null,
    net_profit: null,
    cfo_to_profit: null,
    roe,
    debt_to_equity: null,
    pe,
    pe_5y_avg: null,
    pb,
    div_yield,
    npl: null,
    updated_at: new Date().toISOString(),
  };
}

/** Lấy FA cho 1 mã cổ phiếu VN (có cache 7 ngày trong bộ nhớ). */
export async function fetchLiveFundamentals(ticker: string, force = false): Promise<Fundamentals | null> {
  if (!isLiveMarketEnabled()) return null;
  const t = ticker.toUpperCase().trim();
  if (!/^[A-Z]{3}$/.test(t)) return null;

  const hit = memCache.get(t);
  if (!force && hit && Date.now() - hit.fetchedAt < FA_MAX_AGE_MS) return hit.value;

  try {
    const primary = await fetchVietcapFa(t).catch(() => null);
    if (primary) {
      memCache.set(t, { value: primary, fetchedAt: Date.now() });
      return primary;
    }
    const fallback = await fetchSimplizeFa(t).catch(() => null);
    if (fallback) {
      memCache.set(t, { value: fallback, fetchedAt: Date.now() });
      return fallback;
    }
  } catch {
    return null;
  }
  return null;
}

export function isFaStale(f: Fundamentals | undefined, nowMs = Date.now()): boolean {
  if (!f) return true;
  const hasAnyMetric = [f.roe, f.cfo_to_profit, f.pe, f.pb, f.debt_to_equity, f.npl].some((x) => typeof x === "number");
  if (!hasAnyMetric) return true;
  if (!f.updated_at) return true;
  const ts = Date.parse(f.updated_at);
  if (!Number.isFinite(ts)) return true;
  return nowMs - ts > FA_MAX_AGE_MS;
}

/** Chỉ kéo lại FA cho những mã cổ phiếu chưa có trên sheet Fundamentals hoặc đã cũ quá 7 ngày (hoặc khi `force = true`). */
export async function fetchStaleFundamentals(
  stockTickers: string[],
  existing: Fundamentals[],
  force = false,
): Promise<Fundamentals[]> {
  if (!isLiveMarketEnabled()) return [];
  const unique = [...new Set(stockTickers.map((t) => t.toUpperCase().trim()).filter((t) => /^[A-Z]{3}$/.test(t)))];
  if (unique.length === 0) return [];

  const byTicker = new Map<string, Fundamentals>();
  for (const f of existing) byTicker.set(f.ticker.toUpperCase(), f);

  const nowMs = Date.now();
  const need = force ? unique : unique.filter((t) => isFaStale(byTicker.get(t), nowMs));
  if (need.length === 0) return [];

  const results = await Promise.allSettled(need.map((t) => fetchLiveFundamentals(t, force)));
  const fetched: Fundamentals[] = [];
  for (const r of results) if (r.status === "fulfilled" && r.value) fetched.push(r.value);
  return fetched;
}
