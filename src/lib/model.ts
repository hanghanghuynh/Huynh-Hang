import {
  buildAlerts,
  computeAllocation,
  computeMaxDrawdown,
  computeNav,
  computeReturnVsTarget,
  evaluatePosition,
  evaluateWatch,
  sortByStatus,
  type NavSummary,
} from "../core/ruleEngine";
import type {
  AIAnalysisRequestPayload,
  AlertItem,
  AllocationRow,
  AppData,
  Evaluation,
  Fundamentals,
  MarketData,
  Position,
  WatchEvaluation,
  WatchItem,
} from "../types/investment";
import { todayIso } from "./format";

export interface PositionRow {
  position: Position;
  ev: Evaluation;
  market: MarketData | undefined;
  fa: Fundamentals | undefined;
}
export interface WatchRow {
  item: WatchItem;
  ev: WatchEvaluation;
  market: MarketData | undefined;
}

export interface Model {
  data: AppData;
  marketBy: Record<string, MarketData>;
  faBy: Record<string, Fundamentals>;
  rows: PositionRow[]; // đã sắp xếp: RED ghim đầu
  watchRows: WatchRow[];
  nav: NavSummary;
  allocation: AllocationRow[];
  drawdown: ReturnType<typeof computeMaxDrawdown>;
  returnVs: ReturnType<typeof computeReturnVsTarget>;
  alerts: AlertItem[];
}

export function buildModel(data: AppData): Model {
  const marketBy: Record<string, MarketData> = Object.fromEntries(data.marketdata.map((m) => [m.ticker, m]));
  // Nếu có nhiều kỳ FA cho một mã, lấy kỳ cuối cùng (sắp theo period).
  const faBy: Record<string, Fundamentals> = {};
  for (const f of [...data.fundamentals].sort((a, b) => a.period.localeCompare(b.period))) faBy[f.ticker] = f;

  const open = data.portfolio.filter((p) => p.status === "OPEN");
  const rows = sortByStatus(
    open.map((position) => ({ position, ev: evaluatePosition(position, marketBy[position.ticker], faBy[position.ticker]), market: marketBy[position.ticker], fa: faBy[position.ticker] })).map((r) => ({ ...r, status: r.ev.status })),
  ).map(({ status: _s, ...r }) => r);
  const watchRows: WatchRow[] = data.watchlist
    .map((item) => ({ item, ev: evaluateWatch(item, marketBy[item.ticker]), market: marketBy[item.ticker] }))
    .sort((a, b) => Number(b.ev.highlight) - Number(a.ev.highlight));

  const nav = computeNav(open, marketBy, data.transactions, data.config);
  const allocation = computeAllocation(open, marketBy, nav, data.config);
  const today = todayIso();
  const history = data.config.nav_history.filter((p) => p.date !== today).concat({ date: today, nav: nav.nav });
  const drawdown = computeMaxDrawdown(history);
  const returnVs = computeReturnVsTarget(nav.total_pnl_pct, data.config.start_date, today, data.config.target_return_low, data.config.target_return_high);
  const alerts = buildAlerts(rows.map((r) => r.ev), watchRows.map((w) => w.ev));
  return { data, marketBy, faBy, rows, watchRows, nav, allocation, drawdown, returnVs, alerts };
}

export function newsFor(model: Model, ticker: string, limit = 5) {
  return model.data.news.filter((n) => n.related_tickers.includes(ticker)).slice(0, limit);
}

/** Payload gọn gửi AI: trạng thái từ ruleEngine, thiếu dữ liệu giữ nguyên null. */
export function buildAiPayload(model: Model, ticker: string): AIAnalysisRequestPayload {
  const pr = model.rows.find((r) => r.position.ticker === ticker);
  const wr = model.watchRows.find((w) => w.item.ticker === ticker);
  const m = model.marketBy[ticker];
  const f = model.faBy[ticker];
  const { ticker: _t, ...marketRest } = m ?? ({} as MarketData);
  const { ticker: _t2, ...faRest } = f ?? ({} as Fundamentals);
  const status = pr ? pr.ev.status : wr && wr.ev.signal !== "NO_DATA" ? wr.ev.signal : "NONE";
  return {
    ticker,
    strategy: pr?.position.strategy ?? wr?.item.strategy ?? null,
    asset_type: pr?.position.asset_type ?? (wr ? "STOCK" : null),
    rule_status: status,
    rule_reasons: pr?.ev.reasons ?? wr?.ev.reasons ?? [],
    rule_reason_codes: pr?.ev.reason_codes ?? (wr ? [wr.ev.signal] : []),
    rule_action: pr?.ev.action ?? (wr?.ev.highlight ? "Cân nhắc kế hoạch mua theo vùng giá và quản trị rủi ro đã đặt." : "Chưa có hành động."),
    position: pr
      ? { avg_price: pr.position.avg_price, qty: pr.position.qty, stop_loss: pr.position.stop_loss, target_price: pr.position.target_price, pnl_pct: pr.ev.pnl_pct, thesis: pr.position.thesis.slice(0, 500) }
      : null,
    market: m ? marketRest : null,
    fundamentals: f ? faRest : null,
    news: newsFor(model, ticker, 3).map((n) => ({ published_at: n.published_at, source: n.source, title: n.title })),
  };
}
