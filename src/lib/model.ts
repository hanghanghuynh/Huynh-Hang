import {
  assetClassKey,
  buildActionChecklist,
  buildAlerts,
  buildMorningBrief,
  computeAllocation,
  computeAveragingScenario,
  computeMarketRegime,
  computeMaxDrawdown,
  computeNav,
  computeReturnVsTarget,
  computeTakeProfitScenario,
  evaluatePosition,
  evaluateWatch,
  hasMaterialNegativeNews,
  pickRadar,
  sortByStatus,
  type NavSummary,
} from "../core/ruleEngine";
import type {
  AIAnalysisRequestPayload,
  ActionItem,
  AlertItem,
  AllocationRow,
  AppData,
  AveragingScenario,
  Evaluation,
  Fundamentals,
  MarketData,
  MarketRegime,
  MorningBrief,
  Position,
  RadarPick,
  ScreenerRow,
  TakeProfitScenario,
  WatchEvaluation,
  WatchItem,
} from "../types/investment";
import { todayIso } from "./format";

export interface PositionRow {
  position: Position;
  ev: Evaluation;
  market: MarketData | undefined;
  fa: Fundamentals | undefined;
  takeProfit: TakeProfitScenario | null;
  averaging: AveragingScenario | null;
}

export interface WatchRow {
  item: WatchItem;
  ev: WatchEvaluation;
  market: MarketData | undefined;
}

export interface ScreenerPayload {
  pool: ScreenerRow[];
  marketdata: MarketData[];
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
  regime: MarketRegime;
  checklist: ActionItem[];
  morningBrief: MorningBrief;
  radarPicks: RadarPick[];
  screenerPoolCount: number;
}

export function buildModel(data: AppData, screener?: ScreenerPayload | null): Model {
  const marketBy: Record<string, MarketData> = Object.fromEntries(data.marketdata.map((m) => [m.ticker, m]));
  // Nếu có nhiều kỳ FA cho một mã, lấy kỳ cuối cùng (sắp theo period).
  const faBy: Record<string, Fundamentals> = {};
  for (const f of [...data.fundamentals].sort((a, b) => a.period.localeCompare(b.period))) faBy[f.ticker] = f;

  const open = data.portfolio.filter((p) => p.status === "OPEN");
  // Tính NAV & phân bổ trước để truyền drift tỷ trọng vào evaluatePosition (Vàng & Trái phiếu).
  const nav = computeNav(open, marketBy, data.transactions, data.config);
  const allocation = computeAllocation(open, marketBy, nav, data.config);
  const driftByClass = Object.fromEntries(allocation.map((a) => [a.key, a.drift_pct])) as Record<AllocationRow["key"], number>;
  const nowMs = Date.now();

  const evaluated = open.map((position) => {
    const market = marketBy[position.ticker];
    const fa = faBy[position.ticker];
    const ev = evaluatePosition(position, market, fa, {
      assetDriftPct: driftByClass[assetClassKey(position)] ?? null,
      driftThresholdPct: data.config.drift_threshold_pct,
      hasNegativeNews: hasMaterialNegativeNews(data.news, position.ticker, nowMs),
    });

    const isStock = position.asset_type === "STOCK";
    const takeProfit =
      isStock && ev.status === "BLUE"
        ? computeTakeProfitScenario(position, market?.price, market?.atr14)
        : null;

    const faHealthy =
      !ev.reason_codes.some(
        (c) => c.startsWith("FA_BREAK") || c === "LOW_ROE" || c === "HIGH_LEVERAGE" || c === "NO_FA",
      );
    const averaging =
      isStock && position.strategy === "LONG_TERM" && ev.status !== "RED" && faHealthy
        ? computeAveragingScenario({
            position,
            price: market?.price,
            nav: nav.nav,
            maxPositionPct: data.config.max_position_pct,
          })
        : null;

    return { position, ev, market, fa, takeProfit, averaging, status: ev.status };
  });

  const rows: PositionRow[] = sortByStatus(evaluated).map(({ status: _s, ...r }) => r);

  const watchRows: WatchRow[] = data.watchlist
    .map((item) => ({ item, ev: evaluateWatch(item, marketBy[item.ticker]), market: marketBy[item.ticker] }))
    .sort((a, b) => Number(b.ev.highlight) - Number(a.ev.highlight));

  const today = todayIso();
  const history = data.config.nav_history.filter((p) => p.date !== today).concat({ date: today, nav: nav.nav });
  const drawdown = computeMaxDrawdown(history);
  const returnVs = computeReturnVsTarget(nav.total_pnl_pct, data.config.start_date, today, data.config.target_return_low, data.config.target_return_high);
  const alerts = buildAlerts(rows.map((r) => r.ev), watchRows.map((w) => w.ev));

  const regime = computeMarketRegime({
    vnindex: marketBy.VNINDEX,
    dxy: marketBy.DXY,
    us10y: marketBy.US10Y,
    usdvnd: marketBy.USDVND,
  });

  const screenerMarketBy: Record<string, MarketData> = { ...marketBy };
  for (const m of screener?.marketdata ?? []) {
    if (m.price !== null) screenerMarketBy[m.ticker] = m;
  }
  const radarPicks = screener
    ? pickRadar(
        screener.pool,
        screenerMarketBy,
        {
          nav: nav.nav,
          riskPct: data.config.risk_per_trade_pct,
          maxPositionPct: data.config.max_position_pct,
          maxSectorPct: data.config.max_sector_pct,
        },
        10,
      )
    : [];

  const checklist = buildActionChecklist({
    rows,
    watch: watchRows,
    radar: radarPicks,
    allocation,
    nav,
    config: data.config,
    regime,
  });

  const morningBrief = buildMorningBrief({
    regime,
    vnindex: marketBy.VNINDEX,
    dxy: marketBy.DXY,
    us10y: marketBy.US10Y,
    usdvnd: marketBy.USDVND,
    xau: marketBy.XAUUSD,
    news: data.news,
    holdings: open.map((p) => p.ticker),
  });

  return {
    data,
    marketBy,
    faBy,
    rows,
    watchRows,
    nav,
    allocation,
    drawdown,
    returnVs,
    alerts,
    regime,
    checklist,
    morningBrief,
    radarPicks,
    screenerPoolCount: screener?.pool.length ?? 0,
  };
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
