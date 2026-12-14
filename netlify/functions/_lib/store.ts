/**
 * Lớp dữ liệu: Mock (bộ nhớ) hoặc Google Sheets. Chỉ chứa I/O — KHÔNG có logic tài chính
 * (ngoại trừ gọi computeClose từ ruleEngine).
 */
import { google, type sheets_v4 } from "googleapis";
import { z } from "zod";
import { computeClose, computePositionAdjustment } from "../../../src/core/ruleEngine";
import {
  mockCandles,
  mockConfig,
  mockFundamentals,
  mockMarketData,
  mockNews,
  mockPortfolio,
  mockScreener,
  mockTransactions,
  mockWatchlist,
} from "../../../src/data/mockData";
import {
  MACRO_TICKERS,
  type AICacheRow,
  type AppConfig,
  type AppData,
  type Candle,
  type Fundamentals,
  type MarketData,
  type NavPoint,
  type NewsItem,
  type Position,
  type ScreenerRow,
  type AdjustmentKind,
  type Transaction,
  type WatchItem,
} from "../../../src/types/investment";
import { getDataMode, isMock } from "./common";
import { fetchStaleFundamentals } from "./faFeed";
import { fetchLiveCandles, fetchLiveMarketBatch } from "./marketFeed";
import { fetchLiveNews } from "./newsFeed";
import type { SheetAction } from "./schemas";

export interface Store {
  loadAll(forceRefresh?: boolean): Promise<AppData>;
  upsertPosition(p: Omit<Position, "id"> & { id?: string }): Promise<Position>;
  deletePosition(id: string): Promise<void>;
  closePosition(id: string, price: number, qty: number | undefined, reason: string, date: string): Promise<Transaction>;
  upsertWatch(w: WatchItem): Promise<WatchItem>;
  deleteWatch(ticker: string): Promise<void>;
  setConfig(patch: Partial<Omit<AppConfig, "nav_history">>): Promise<AppConfig>;
  snapshotNav(date: string, nav: number): Promise<void>;
  getCache(ticker: string, hash: string, maxAgeMs: number): Promise<AICacheRow | null>;
  putCache(row: AICacheRow): Promise<void>;
  getCandles(ticker: string): Promise<Candle[]>;
  loadScreener(): Promise<{ pool: ScreenerRow[]; marketdata: MarketData[] }>;
  adjustPosition(id: string, kind: AdjustmentKind, value: number): Promise<Position>;
  upsertFundamentals(rows: Fundamentals[]): Promise<void>;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const newId = (prefix: string): string => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const today = (): string => new Date().toISOString().slice(0, 10);
const MAX_NAV_POINTS = 400;

async function fetchExternalCandles(ticker: string): Promise<Candle[]> {
  const tpl = process.env.CANDLES_API_URL;
  if (tpl) {
    try {
      const res = await fetch(tpl.replace("{ticker}", encodeURIComponent(ticker)), { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const schema = z.array(z.object({ time: z.string(), open: z.number(), high: z.number(), low: z.number(), close: z.number() }));
        const parsed = schema.safeParse(await res.json());
        if (parsed.success && parsed.data.length > 0) return parsed.data.slice(-120);
      }
    } catch {
      /* rơi về nguồn công khai */
    }
  }
  return fetchLiveCandles(ticker);
}

/** Gộp giá cổ phiếu/vàng/vĩ mô, FA cổ phiếu & tin tức RSS mới nhất lên trên dữ liệu gốc (không ghi đè khi lỗi mạng). */
async function enrichWithLiveData(
  data: AppData,
  opts: { forceRefresh?: boolean; persistFa?: (rows: Fundamentals[]) => Promise<void> } = {},
): Promise<AppData> {
  const stockTickers = [
    ...data.portfolio.filter((p) => p.status === "OPEN" && p.asset_type === "STOCK").map((p) => p.ticker),
    ...data.watchlist.map((w) => w.ticker),
  ];
  const tracked = [
    ...data.portfolio.filter((p) => p.status === "OPEN").map((p) => p.ticker),
    ...data.watchlist.map((w) => w.ticker),
  ];
  const allTickers = [...tracked, ...MACRO_TICKERS.map((m) => m.ticker)];
  const [liveMd, liveNews, liveFa] = await Promise.all([
    fetchLiveMarketBatch(allTickers).catch(() => []),
    fetchLiveNews(tracked).catch(() => []),
    fetchStaleFundamentals(stockTickers, data.fundamentals, Boolean(opts.forceRefresh)).catch(() => []),
  ]);

  if (liveFa.length > 0 && opts.persistFa) {
    await opts.persistFa(liveFa).catch((e) => console.error("persistFa error", e));
  }

  const mdMap = new Map<string, MarketData>(data.marketdata.map((m) => [m.ticker.toUpperCase(), m]));
  for (const m of liveMd) if (m.price !== null) mdMap.set(m.ticker.toUpperCase(), m);

  const faMap = new Map<string, Fundamentals>(data.fundamentals.map((f) => [f.ticker.toUpperCase(), f]));
  for (const f of liveFa) faMap.set(f.ticker.toUpperCase(), f);

  const newsByUrl = new Map<string, NewsItem>();
  for (const n of liveNews) newsByUrl.set(n.url, n);
  for (const n of data.news) if (!newsByUrl.has(n.url)) newsByUrl.set(n.url, n);
  const mergedNews = [...newsByUrl.values()].sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, 120);

  return { ...data, marketdata: [...mdMap.values()], fundamentals: [...faMap.values()], news: mergedNews };
}

/* ============================== MOCK ============================== */

class MockStore implements Store {
  portfolio: Position[] = structuredClone(mockPortfolio);
  watchlist: WatchItem[] = structuredClone(mockWatchlist);
  fundamentals: Fundamentals[] = structuredClone(mockFundamentals);
  transactions: Transaction[] = structuredClone(mockTransactions);
  config: AppConfig = structuredClone(mockConfig);
  cache: AICacheRow[] = [];

  async upsertFundamentals(rows: Fundamentals[]): Promise<void> {
    const map = new Map(this.fundamentals.map((f) => [f.ticker.toUpperCase(), f]));
    for (const r of rows) map.set(r.ticker.toUpperCase(), r);
    this.fundamentals = [...map.values()];
  }
  async loadAll(forceRefresh = false): Promise<AppData> {
    const base = structuredClone({
      portfolio: this.portfolio,
      watchlist: this.watchlist,
      marketdata: mockMarketData,
      fundamentals: this.fundamentals,
      news: mockNews,
      transactions: this.transactions,
      config: this.config,
      mock: true,
      sync: getDataMode(),
    });
    return enrichWithLiveData(base, {
      forceRefresh,
      persistFa: (rows) => this.upsertFundamentals(rows),
    });
  }
  async loadScreener(): Promise<{ pool: ScreenerRow[]; marketdata: MarketData[] }> {
    const pool = structuredClone(mockScreener);
    const live = await fetchLiveMarketBatch(pool.map((p) => p.ticker)).catch(() => []);
    const map = new Map<string, MarketData>(mockMarketData.map((m) => [m.ticker.toUpperCase(), structuredClone(m)]));
    for (const m of live) if (m.price !== null) map.set(m.ticker.toUpperCase(), m);
    const tickers = new Set(pool.map((p) => p.ticker.toUpperCase()));
    return { pool, marketdata: [...map.values()].filter((m) => tickers.has(m.ticker.toUpperCase())) };
  }
  async adjustPosition(id: string, kind: AdjustmentKind, value: number): Promise<Position> {
    const p = this.portfolio.find((x) => x.id === id);
    if (!p) throw new HttpError(404, "Không tìm thấy vị thế.");
    const adj = computePositionAdjustment(p, kind, value);
    if (!adj) throw new HttpError(400, "Thông số điều chỉnh không hợp lệ.");
    p.avg_price = adj.avg_price;
    p.qty = adj.qty;
    return p;
  }
  async upsertPosition(p: Omit<Position, "id"> & { id?: string }): Promise<Position> {
    const idx = p.id ? this.portfolio.findIndex((x) => x.id === p.id) : -1;
    if (idx >= 0) {
      this.portfolio[idx] = { ...p, id: p.id! };
      return this.portfolio[idx]!;
    }
    const created: Position = { ...p, id: newId("p") };
    this.portfolio.push(created);
    this.transactions.push({ id: newId("t"), ticker: created.ticker, strategy: created.strategy, action: "BUY", date: created.buy_date, price: created.avg_price, qty: created.qty, pnl_vnd: null, pnl_pct: null, reason: "Mở vị thế" });
    return created;
  }
  async deletePosition(id: string): Promise<void> {
    this.portfolio = this.portfolio.filter((p) => p.id !== id);
  }
  async closePosition(id: string, price: number, qty: number | undefined, reason: string, date: string): Promise<Transaction> {
    const p = this.portfolio.find((x) => x.id === id);
    if (!p) throw new HttpError(404, "Không tìm thấy vị thế.");
    const c = computeClose(p, price, qty);
    if (!c) throw new HttpError(400, "Giá/khối lượng đóng lệnh không hợp lệ.");
    const tx: Transaction = { id: newId("t"), ticker: p.ticker, strategy: p.strategy, action: "SELL", date, price, qty: c.qty, pnl_vnd: c.pnl_vnd, pnl_pct: c.pnl_pct, reason: reason || "Đóng lệnh" };
    this.transactions.push(tx);
    if (c.fully_closed) p.status = "CLOSED";
    else p.qty = c.remaining_qty;
    return tx;
  }
  async upsertWatch(w: WatchItem): Promise<WatchItem> {
    const i = this.watchlist.findIndex((x) => x.ticker === w.ticker);
    if (i >= 0) this.watchlist[i] = w;
    else this.watchlist.push(w);
    return w;
  }
  async deleteWatch(ticker: string): Promise<void> {
    this.watchlist = this.watchlist.filter((w) => w.ticker !== ticker);
  }
  async setConfig(patch: Partial<Omit<AppConfig, "nav_history">>): Promise<AppConfig> {
    this.config = { ...this.config, ...patch };
    return this.config;
  }
  async snapshotNav(date: string, nav: number): Promise<void> {
    const h = this.config.nav_history.filter((p) => p.date !== date);
    h.push({ date, nav });
    this.config.nav_history = h.slice(-MAX_NAV_POINTS);
  }
  async getCache(ticker: string, hash: string, maxAgeMs: number): Promise<AICacheRow | null> {
    return findFreshCache(this.cache, ticker, hash, maxAgeMs);
  }
  async putCache(row: AICacheRow): Promise<void> {
    this.cache.push(row);
  }
  async getCandles(ticker: string): Promise<Candle[]> {
    const live = await fetchExternalCandles(ticker);
    if (live.length > 0) return live;
    const m = mockMarketData.find((x) => x.ticker === ticker);
    return m?.price ? mockCandles(ticker, m.price) : [];
  }
}

function findFreshCache(rows: AICacheRow[], ticker: string, hash: string, maxAgeMs: number): AICacheRow | null {
  let best: AICacheRow | null = null;
  for (const r of rows) {
    if (r.ticker !== ticker || r.signal_hash !== hash) continue;
    const age = Date.now() - Date.parse(r.created_at);
    if (!Number.isFinite(age) || age > maxAgeMs || age < 0) continue;
    if (!best || r.created_at > best.created_at) best = r;
  }
  return best;
}

/* ========================== GOOGLE SHEETS ========================== */

type ColType = "s" | "d" | "n" | "nn" | "list";
type Spec = readonly (readonly [string, ColType])[];

const SPECS = {
  Portfolio: [["id", "s"], ["ticker", "s"], ["asset_type", "s"], ["strategy", "s"], ["exchange", "s"], ["buy_date", "d"], ["avg_price", "n"], ["qty", "n"], ["stop_loss", "nn"], ["target_price", "nn"], ["thesis", "s"], ["status", "s"]],
  Watchlist: [["ticker", "s"], ["strategy", "s"], ["buy_zone_low", "n"], ["buy_zone_high", "n"], ["notes", "s"], ["added_date", "d"]],
  MarketData: [["ticker", "s"], ["price", "nn"], ["change_pct", "nn"], ["volume", "nn"], ["avg_vol_20", "nn"], ["ma20", "nn"], ["ma50", "nn"], ["ma200", "nn"], ["rsi14", "nn"], ["macd", "nn"], ["atr14", "nn"], ["updated_at", "s"]],
  Fundamentals: [["ticker", "s"], ["period", "s"], ["cfo", "nn"], ["net_profit", "nn"], ["cfo_to_profit", "nn"], ["roe", "nn"], ["debt_to_equity", "nn"], ["pe", "nn"], ["pe_5y_avg", "nn"], ["pb", "nn"], ["div_yield", "nn"], ["npl", "nn"], ["updated_at", "s"]],
  News_Macro: [["published_at", "s"], ["source", "s"], ["title", "s"], ["related_tickers", "list"], ["url", "s"], ["category", "s"]],
  Transactions: [["id", "s"], ["ticker", "s"], ["strategy", "s"], ["action", "s"], ["date", "d"], ["price", "n"], ["qty", "n"], ["pnl_vnd", "nn"], ["pnl_pct", "nn"], ["reason", "s"]],
  ScreenerPool: [["ticker", "s"], ["sector_type", "s"], ["name", "s"], ["roe", "nn"], ["cfo_to_profit", "nn"], ["debt_to_equity", "nn"], ["pe", "nn"], ["pe_5y_avg", "nn"], ["pb", "nn"], ["pb_5y_avg", "nn"], ["npl", "nn"], ["profit_growth", "nn"], ["updated_at", "s"]],
} as const satisfies Record<string, Spec>;

type TabName = keyof typeof SPECS;
const CONFIG_TAB = "Config_AICache";

const serialToIso = (n: number): string => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000).toISOString().slice(0, 10);

function parseCell(v: unknown, t: ColType): unknown {
  switch (t) {
    case "n":
    case "nn": {
      if (v === undefined || v === null || v === "") return t === "n" ? 0 : null;
      const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, ""));
      return Number.isFinite(n) ? n : t === "n" ? 0 : null;
    }
    case "list":
      return String(v ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    case "d":
      return typeof v === "number" && v > 20000 && v < 80000 ? serialToIso(v) : String(v ?? "");
    default:
      return String(v ?? "");
  }
}

function rowToObj<T>(spec: Spec, row: unknown[]): T {
  const o: Record<string, unknown> = {};
  spec.forEach(([name, type], i) => (o[name] = parseCell(row[i], type)));
  return o as T;
}

function objToRow(spec: Spec, obj: object): (string | number)[] {
  const rec = obj as Record<string, unknown>;
  return spec.map(([name, type]) => {
    const v = rec[name];
    if (v === null || v === undefined) return "";
    if (type === "list") return Array.isArray(v) ? v.join(",") : String(v);
    return typeof v === "number" ? v : String(v);
  });
}

const CONFIG_DEFAULTS: Omit<AppConfig, "nav_history"> = {
  total_nav: 0, start_date: today(), target_stock: 50, target_bond: 35, target_gold: 15,
  risk_per_trade_pct: 1.25, max_position_pct: 15, max_sector_pct: 30, drift_threshold_pct: 5,
  target_return_low: 10, target_return_high: 12,
};

class GoogleStore implements Store {
  private api: sheets_v4.Sheets;
  private id: string;
  private sheetIds: Map<string, number> | null = null;
  private readyPromise: Promise<void> | null = null;

  constructor() {
    const email = process.env.GOOGLE_CLIENT_EMAIL;
    const key = process.env.GOOGLE_PRIVATE_KEY;
    const id = process.env.GOOGLE_SHEET_ID;
    if (!email || !key || !id) throw new HttpError(500, "Thiếu GOOGLE_CLIENT_EMAIL / GOOGLE_PRIVATE_KEY / GOOGLE_SHEET_ID.");
    const auth = new google.auth.JWT({ email, key: key.replace(/\\n/g, "\n"), scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
    this.api = google.sheets({ version: "v4", auth });
    this.id = id;
  }

  /** Tự tạo các tab còn thiếu (kèm tiêu đề; ScreenerPool được nạp dữ liệu mẫu) — chạy 1 lần mỗi instance. */
  private ready(): Promise<void> {
    return (this.readyPromise ??= this.ensureTabs().catch((e) => {
      this.readyPromise = null;
      throw e;
    }));
  }
  private async ensureTabs(): Promise<void> {
    const r = await this.api.spreadsheets.get({ spreadsheetId: this.id, fields: "sheets.properties(sheetId,title)" });
    const have = new Set((r.data.sheets ?? []).map((s) => s.properties?.title ?? ""));
    const required = [...Object.keys(SPECS), CONFIG_TAB];
    const missing = required.filter((t) => !have.has(t));
    if (missing.length === 0) return;
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.id,
      requestBody: { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) },
    });
    this.sheetIds = null;
    for (const tab of missing) {
      if (tab === CONFIG_TAB) {
        const rows: (string | number)[][] = [["key", "value", "", "ticker", "signal_hash", "ai_response_json", "created_at"]];
        Object.entries({ ...CONFIG_DEFAULTS, total_nav: 500_000_000 }).forEach(([k, v], i) => {
          const row = (rows[i + 1] ??= []);
          row[0] = k;
          row[1] = v as string | number;
        });
        await this.writeRange(`${CONFIG_TAB}!A1:G${rows.length}`, rows);
      } else {
        const spec = SPECS[tab as TabName];
        await this.writeRange(`${tab}!A1`, [spec.map(([n]) => n)]);
        if (tab === "ScreenerPool") {
          await this.writeRange(`ScreenerPool!A2`, mockScreener.map((row) => objToRow(SPECS.ScreenerPool, row)));
        }
      }
    }
  }

  private async read(range: string): Promise<unknown[][]> {
    const r = await this.api.spreadsheets.values.get({ spreadsheetId: this.id, range, valueRenderOption: "UNFORMATTED_VALUE" });
    return (r.data.values ?? []) as unknown[][];
  }
  private async readTab<T>(tab: TabName): Promise<T[]> {
    const rows = await this.read(`${tab}!A2:Z`);
    return rows.filter((r) => r.some((c) => c !== "" && c !== null && c !== undefined)).map((r) => rowToObj<T>(SPECS[tab], r));
  }
  private async writeRange(range: string, values: (string | number)[][]): Promise<void> {
    await this.api.spreadsheets.values.update({ spreadsheetId: this.id, range, valueInputOption: "RAW", requestBody: { values } });
  }
  private async appendRow(tab: TabName, obj: object): Promise<void> {
    await this.api.spreadsheets.values.append({
      spreadsheetId: this.id, range: `${tab}!A1`, valueInputOption: "RAW", insertDataOption: "INSERT_ROWS",
      requestBody: { values: [objToRow(SPECS[tab], obj)] },
    });
  }
  /** Trả về số dòng (1-based) của khóa trong cột đầu/cột chỉ định, hoặc -1. */
  private async findRow(tab: TabName, keyCol: string, value: string): Promise<number> {
    const col = SPECS[tab].findIndex(([n]) => n === keyCol);
    const rows = await this.read(`${tab}!A2:Z`);
    const i = rows.findIndex((r) => String(r[col] ?? "") === value);
    return i < 0 ? -1 : i + 2;
  }
  private async sheetId(tab: string): Promise<number> {
    if (!this.sheetIds) {
      const r = await this.api.spreadsheets.get({ spreadsheetId: this.id, fields: "sheets.properties(sheetId,title)" });
      this.sheetIds = new Map((r.data.sheets ?? []).map((s) => [s.properties?.title ?? "", s.properties?.sheetId ?? 0]));
    }
    const id = this.sheetIds.get(tab);
    if (id === undefined) throw new HttpError(500, `Không tìm thấy tab "${tab}" trong Google Sheet.`);
    return id;
  }
  private async deleteRow(tab: TabName, row: number): Promise<void> {
    const sheetId = await this.sheetId(tab);
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.id,
      requestBody: { requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: row - 1, endIndex: row } } }] },
    });
  }

  private async readConfig(): Promise<AppConfig> {
    const rows = await this.read(`${CONFIG_TAB}!A2:B`);
    const kv = new Map<string, unknown>(rows.filter((r) => r[0]).map((r) => [String(r[0]), r[1]]));
    const cfg: Record<string, unknown> = { ...CONFIG_DEFAULTS };
    for (const k of Object.keys(CONFIG_DEFAULTS) as (keyof typeof CONFIG_DEFAULTS)[]) {
      if (!kv.has(k)) continue;
      cfg[k] = k === "start_date" ? parseCell(kv.get(k), "d") : parseCell(kv.get(k), "n");
    }
    let history: NavPoint[] = [];
    try {
      const raw = kv.get("nav_history");
      if (typeof raw === "string" && raw) history = JSON.parse(raw) as NavPoint[];
    } catch {
      history = [];
    }
    return { ...(cfg as Omit<AppConfig, "nav_history">), nav_history: Array.isArray(history) ? history : [] };
  }
  private async writeConfigKey(key: string, value: string | number): Promise<void> {
    const keys = await this.read(`${CONFIG_TAB}!A2:A`);
    const i = keys.findIndex((r) => String(r[0] ?? "") === key);
    const row = i >= 0 ? i + 2 : keys.length + 2;
    await this.writeRange(`${CONFIG_TAB}!A${row}:B${row}`, [[key, value]]);
  }

  async loadScreener(): Promise<{ pool: ScreenerRow[]; marketdata: MarketData[] }> {
    await this.ready();
    const [pool, storedMd] = await Promise.all([
      this.readTab<ScreenerRow>("ScreenerPool"),
      this.readTab<MarketData>("MarketData"),
    ]);
    const live = await fetchLiveMarketBatch(pool.map((p) => p.ticker)).catch(() => []);
    const map = new Map<string, MarketData>(mockMarketData.map((m) => [m.ticker.toUpperCase(), structuredClone(m)]));
    for (const m of storedMd) if (m.price !== null) map.set(m.ticker.toUpperCase(), m);
    for (const m of live) if (m.price !== null) map.set(m.ticker.toUpperCase(), m);
    const tickers = new Set(pool.map((p) => p.ticker.toUpperCase()));
    return { pool, marketdata: [...map.values()].filter((m) => tickers.has(m.ticker.toUpperCase())) };
  }
  async adjustPosition(id: string, kind: AdjustmentKind, value: number): Promise<Position> {
    await this.ready();
    const all = await this.readTab<Position>("Portfolio");
    const p = all.find((x) => x.id === id);
    if (!p) throw new HttpError(404, "Không tìm thấy vị thế.");
    const adj = computePositionAdjustment(p, kind, value);
    if (!adj) throw new HttpError(400, "Thông số điều chỉnh không hợp lệ.");
    const updated: Position = { ...p, avg_price: adj.avg_price, qty: adj.qty };
    const row = await this.findRow("Portfolio", "id", id);
    await this.writeRange(`Portfolio!A${row}`, [objToRow(SPECS.Portfolio, updated)]);
    return updated;
  }
  async upsertFundamentals(rows: Fundamentals[]): Promise<void> {
    if (rows.length === 0) return;
    await this.ready();
    const existing = await this.read("Fundamentals!A2:A");
    const rowByTicker = new Map<string, number>();
    existing.forEach((r, idx) => {
      const t = String(r[0] ?? "").trim().toUpperCase();
      if (t) rowByTicker.set(t, idx + 2);
    });
    const toAppend: (string | number)[][] = [];
    for (const item of rows) {
      const rowData = objToRow(SPECS.Fundamentals, item);
      const hit = rowByTicker.get(item.ticker.toUpperCase());
      if (hit) {
        await this.writeRange(`Fundamentals!A${hit}:M${hit}`, [rowData]);
      } else {
        toAppend.push(rowData);
      }
    }
    if (toAppend.length > 0) {
      await this.api.spreadsheets.values.append({
        spreadsheetId: this.id,
        range: "Fundamentals!A1",
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: toAppend },
      });
    }
  }
  async loadAll(forceRefresh = false): Promise<AppData> {
    await this.ready();
    const [portfolio, watchlist, marketdata, fundamentals, news, transactions, config] = await Promise.all([
      this.readTab<Position>("Portfolio"),
      this.readTab<WatchItem>("Watchlist"),
      this.readTab<MarketData>("MarketData"),
      this.readTab<Fundamentals>("Fundamentals"),
      this.readTab<NewsItem>("News_Macro"),
      this.readTab<Transaction>("Transactions"),
      this.readConfig(),
    ]);
    news.sort((a, b) => b.published_at.localeCompare(a.published_at));
    return enrichWithLiveData(
      { portfolio, watchlist, marketdata, fundamentals, news: news.slice(0, 200), transactions, config, mock: false, sync: { mode: "sheets" } },
      { forceRefresh, persistFa: (rows) => this.upsertFundamentals(rows) },
    );
  }
  async upsertPosition(p: Omit<Position, "id"> & { id?: string }): Promise<Position> {
    await this.ready();
    if (p.id) {
      const row = await this.findRow("Portfolio", "id", p.id);
      if (row < 0) throw new HttpError(404, "Không tìm thấy vị thế.");
      const full = { ...p, id: p.id } as Position;
      await this.writeRange(`Portfolio!A${row}`, [objToRow(SPECS.Portfolio, full)]);
      return full;
    }
    const created: Position = { ...p, id: newId("p") };
    await this.appendRow("Portfolio", created);
    await this.appendRow("Transactions", { id: newId("t"), ticker: created.ticker, strategy: created.strategy, action: "BUY", date: created.buy_date, price: created.avg_price, qty: created.qty, pnl_vnd: null, pnl_pct: null, reason: "Mở vị thế" });
    return created;
  }
  async deletePosition(id: string): Promise<void> {
    await this.ready();
    const row = await this.findRow("Portfolio", "id", id);
    if (row < 0) throw new HttpError(404, "Không tìm thấy vị thế.");
    await this.deleteRow("Portfolio", row);
  }
  async closePosition(id: string, price: number, qty: number | undefined, reason: string, date: string): Promise<Transaction> {
    await this.ready();
    const all = await this.readTab<Position>("Portfolio");
    const p = all.find((x) => x.id === id);
    if (!p) throw new HttpError(404, "Không tìm thấy vị thế.");
    const c = computeClose(p, price, qty);
    if (!c) throw new HttpError(400, "Giá/khối lượng đóng lệnh không hợp lệ.");
    const tx: Transaction = { id: newId("t"), ticker: p.ticker, strategy: p.strategy, action: "SELL", date, price, qty: c.qty, pnl_vnd: c.pnl_vnd, pnl_pct: c.pnl_pct, reason: reason || "Đóng lệnh" };
    await this.appendRow("Transactions", tx);
    const row = await this.findRow("Portfolio", "id", id);
    const updated: Position = c.fully_closed ? { ...p, status: "CLOSED" } : { ...p, qty: c.remaining_qty };
    await this.writeRange(`Portfolio!A${row}`, [objToRow(SPECS.Portfolio, updated)]);
    return tx;
  }
  async upsertWatch(w: WatchItem): Promise<WatchItem> {
    await this.ready();
    const row = await this.findRow("Watchlist", "ticker", w.ticker);
    if (row >= 0) await this.writeRange(`Watchlist!A${row}`, [objToRow(SPECS.Watchlist, w)]);
    else await this.appendRow("Watchlist", w);
    return w;
  }
  async deleteWatch(ticker: string): Promise<void> {
    await this.ready();
    const row = await this.findRow("Watchlist", "ticker", ticker);
    if (row >= 0) await this.deleteRow("Watchlist", row);
  }
  async setConfig(patch: Partial<Omit<AppConfig, "nav_history">>): Promise<AppConfig> {
    await this.ready();
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) await this.writeConfigKey(k, v as string | number);
    return this.readConfig();
  }
  async snapshotNav(date: string, nav: number): Promise<void> {
    await this.ready();
    const cfg = await this.readConfig();
    const h = cfg.nav_history.filter((p) => p.date !== date);
    h.push({ date, nav: Math.round(nav) });
    await this.writeConfigKey("nav_history", JSON.stringify(h.slice(-MAX_NAV_POINTS)));
  }
  async getCache(ticker: string, hash: string, maxAgeMs: number): Promise<AICacheRow | null> {
    await this.ready();
    const rows = await this.read(`${CONFIG_TAB}!D2:G`);
    const parsed: AICacheRow[] = rows
      .filter((r) => r[0])
      .map((r) => ({ ticker: String(r[0]), signal_hash: String(r[1] ?? ""), ai_response_json: String(r[2] ?? ""), created_at: String(r[3] ?? "") }));
    return findFreshCache(parsed, ticker, hash, maxAgeMs);
  }
  async putCache(row: AICacheRow): Promise<void> {
    await this.ready();
    const col = await this.read(`${CONFIG_TAB}!D2:D`);
    const r = col.length + 2;
    await this.writeRange(`${CONFIG_TAB}!D${r}:G${r}`, [[row.ticker, row.signal_hash, row.ai_response_json, row.created_at]]);
  }
  async getCandles(ticker: string): Promise<Candle[]> {
    return fetchExternalCandles(ticker);
  }
}

/* ============================ Factory ============================ */

let mockSingleton: MockStore | null = null;
let googleSingleton: GoogleStore | null = null;

export function getStore(): Store {
  if (isMock()) return (mockSingleton ??= new MockStore());
  return (googleSingleton ??= new GoogleStore());
}

export const dataSyncInfo = (): { mode: "sheets" | "mock"; reason?: string } => getDataMode();

export async function applyAction(store: Store, a: SheetAction): Promise<unknown> {
  switch (a.action) {
    case "upsert_position":
      return store.upsertPosition(a.data);
    case "delete_position":
      return store.deletePosition(a.id).then(() => ({ ok: true }));
    case "close_position":
      return store.closePosition(a.id, a.price, a.qty, a.reason, a.date ?? today());
    case "adjust_position":
      return store.adjustPosition(a.id, a.kind, a.value);
    case "upsert_watch":
      return store.upsertWatch(a.data);
    case "delete_watch":
      return store.deleteWatch(a.ticker).then(() => ({ ok: true }));
    case "set_config":
      return store.setConfig(a.data);
    case "snapshot_nav":
      return store.snapshotNav(a.date, a.nav).then(() => ({ ok: true }));
  }
}
