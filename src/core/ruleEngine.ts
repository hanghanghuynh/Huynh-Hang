/**
 * Rule Engine — logic định lượng thuần (pure functions, không side-effect, không I/O).
 * Mọi phép tính tài chính của ứng dụng nằm ở đây. AI KHÔNG được tính toán hay ghi đè kết quả.
 */
import { rsiSeries, smaSeries } from "./indicators";
import type {
  ActionItem,
  AdjustmentKind,
  AlertItem,
  AllocationRow,
  AppConfig,
  AveragingScenario,
  Candle,
  Evaluation,
  FaAssessment,
  FaRecommendation,
  FaValuationLabel,
  Fundamentals,
  MarketData,
  MarketRegime,
  MorningBrief,
  NavPoint,
  NewsItem,
  Position,
  PositionSizeResult,
  RadarPick,
  ScreenerRow,
  Sentiment,
  StatusColor,
  Strategy,
  TaSignal,
  TaSignalType,
  TakeProfitScenario,
  TradePlan,
  Transaction,
  WatchEvaluation,
  WatchItem,
} from "../types/investment";

/** Ngưỡng định lượng (có thể chỉnh tại một nơi). */
export const THRESHOLDS = {
  swingHardStopPct: -8, // Lướt sóng: lỗ >= 8% => RED (kể cả khi chưa thủng stop_loss)
  nearStopPct: 3, // cách stop-loss <= 3% => ORANGE
  rsiOverbought: 75,
  ltMinCfoToProfit: 0.8, // CFO/LNST < 0.8 => gãy FA => RED
  ltMinRoe: 10,
  ltCriticalRoe: 7, // ROE < 7% => suy giảm mạnh => RED (tích sản)
  ltCriticalDebt: 3, // Nợ/VCSH > 3 => tăng đột biến => RED (tích sản)
  ltMaxDebtToEquity: 2,
  ltExpensivePeRatio: 1.3, // PE > 1.3 x PE trung bình 5 năm => BLUE (cân nhắc chốt/tái cân bằng)
  takeProfitPct: 20, // không có target_price: lãi >= 20% => BLUE
  breakoutVolRatio: 1.5,
  lotSize: 100,
} as const;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const round = (v: number, d = 2): number => {
  const k = 10 ** d;
  return Math.round(v * k) / k;
};
const safeDiv = (a: number, b: number): number | null => (b === 0 ? null : a / b);

/* ------------------------------------------------------------------ */
/* P&L                                                                  */
/* ------------------------------------------------------------------ */

export function computePnL(
  avgPrice: number,
  qty: number,
  price: number | null | undefined,
): { cost: number; market_value: number | null; pnl_vnd: number | null; pnl_pct: number | null } {
  const cost = isNum(avgPrice) && isNum(qty) ? avgPrice * qty : 0;
  if (!isNum(price)) return { cost, market_value: null, pnl_vnd: null, pnl_pct: null };
  const mv = price * qty;
  const pnl = mv - cost;
  const pct = safeDiv(pnl, cost);
  return { cost, market_value: mv, pnl_vnd: pnl, pnl_pct: pct === null ? null : round(pct * 100) };
}

/** Tính lãi/lỗ thực hiện khi đóng (một phần) vị thế. */
export function computeClose(
  position: Pick<Position, "avg_price" | "qty">,
  sellPrice: number,
  sellQty?: number,
): { qty: number; remaining_qty: number; pnl_vnd: number; pnl_pct: number; fully_closed: boolean } | null {
  if (!isNum(sellPrice) || sellPrice <= 0 || !isNum(position.avg_price) || position.avg_price <= 0) return null;
  const qty = sellQty ?? position.qty;
  if (!isNum(qty) || qty <= 0 || qty > position.qty) return null;
  const remaining = position.qty - qty;
  return {
    qty,
    remaining_qty: remaining,
    pnl_vnd: round((sellPrice - position.avg_price) * qty, 0),
    pnl_pct: round((sellPrice / position.avg_price - 1) * 100),
    fully_closed: remaining === 0,
  };
}

/* ------------------------------------------------------------------ */
/* Đánh giá trạng thái màu cho từng vị thế                              */
/* ------------------------------------------------------------------ */

interface Acc {
  status: StatusColor;
  codes: string[];
  reasons: string[];
  actions: string[];
}

const RANK: Record<StatusColor, number> = { GRAY: 0, GREEN: 1, BLUE: 2, ORANGE: 3, RED: 4 };

/** Chỉ nâng mức nghiêm trọng, RED không bao giờ bị hạ. */
function raise(acc: Acc, status: StatusColor, code: string, reason: string, action?: string): void {
  if (RANK[status] > RANK[acc.status]) acc.status = status;
  acc.codes.push(code);
  acc.reasons.push(reason);
  if (action) acc.actions.push(action);
}

const fmt = (n: number): string => n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Bối cảnh bổ sung (tính ở tầng model từ phân bổ tài sản & tin tức) — evaluatePosition vẫn là hàm thuần. */
export interface EvalContext {
  /** Độ lệch tỷ trọng (thực tế − mục tiêu, %) của lớp tài sản mà vị thế thuộc về (chỉ dùng cho Vàng/Trái phiếu). */
  assetDriftPct?: number | null;
  driftThresholdPct?: number;
  /** Có tin xấu trọng yếu (7 ngày gần nhất) liên quan mã này. */
  hasNegativeNews?: boolean;
}

export function evaluatePosition(
  position: Position,
  market: MarketData | null | undefined,
  fundamentals: Fundamentals | null | undefined,
  ctx: EvalContext = {},
): Evaluation {
  const price = market && isNum(market.price) ? market.price : null;
  const { cost, market_value, pnl_vnd, pnl_pct } = computePnL(position.avg_price, position.qty, price);
  const missing: string[] = [];
  const acc: Acc = { status: "GRAY", codes: [], reasons: [], actions: [] };

  const sl = isNum(position.stop_loss) ? position.stop_loss : null;
  const tp = isNum(position.target_price) ? position.target_price : null;
  const dist = price !== null && sl !== null && price > 0 ? round(((price - sl) / price) * 100) : null;
  const fin = () => finalize(position, acc, { cost, market_value, pnl_vnd, pnl_pct, dist, missing });

  if (price === null) {
    missing.push("price");
    acc.codes.push("NO_PRICE");
    acc.reasons.push("Chưa có dữ liệu giá thị trường.");
    return fin();
  }

  // ---- A) Vàng & Trái phiếu/Quỹ TP: KHÔNG áp cắt lỗ ngắn hạn. Chỉ "Nắm giữ" hoặc "Cần tái cân bằng". ----
  if (position.asset_type !== "STOCK") {
    const thr = ctx.driftThresholdPct ?? 5;
    const d = ctx.assetDriftPct;
    if (isNum(d) && Math.abs(d) > thr) {
      raise(
        acc,
        "BLUE",
        "REBALANCE",
        `Tỷ trọng nhóm ${position.asset_type === "GOLD" ? "Vàng" : "Trái phiếu/Tiền mặt"} lệch ${d > 0 ? "+" : ""}${fmt(d)}% so với mục tiêu (ngưỡng ±${thr}%).`,
        d > 0 ? "CẦN TÁI CÂN BẰNG: giảm bớt tỷ trọng nhóm này về mục tiêu." : "CẦN TÁI CÂN BẰNG: bổ sung tỷ trọng nhóm này về mục tiêu.",
      );
    } else {
      raise(acc, "GREEN", "HOLD", "Nắm giữ: tỷ trọng trong biên cho phép, không áp cắt lỗ ngắn hạn.", "Nắm giữ theo kế hoạch phân bổ.");
    }
    return fin();
  }

  const isSwing = position.strategy === "SWING";

  if (isSwing) {
    // ---- B) Lướt sóng: kỷ luật cắt lỗ cứng ----
    if (sl !== null && price <= sl) {
      raise(
        acc,
        "RED",
        "STOP_LOSS_HIT",
        `Giá ${fmt(price)} đã chạm/thủng mức cắt lỗ ${fmt(sl)}.`,
        `CẮT LỖ KHẨN CẤP: bán toàn bộ ${fmt(position.qty)} ${position.ticker} theo kỷ luật stop-loss ${fmt(sl)}.`,
      );
    }
    if (pnl_pct !== null && pnl_pct <= THRESHOLDS.swingHardStopPct) {
      raise(
        acc,
        "RED",
        "HARD_STOP_LOSS",
        `Lỗ ${fmt(pnl_pct)}% đã vượt ngưỡng cắt lỗ cứng ${THRESHOLDS.swingHardStopPct}%.`,
        `CẮT LỖ KHẨN CẤP: bán toàn bộ ${fmt(position.qty)} ${position.ticker} — lỗ vượt ${Math.abs(THRESHOLDS.swingHardStopPct)}%.`,
      );
    }
    if (sl === null) missing.push("stop_loss");
    else if (acc.status !== "RED" && dist !== null && dist <= THRESHOLDS.nearStopPct) {
      raise(acc, "ORANGE", "NEAR_STOP", `Giá cách stop-loss chỉ ${fmt(dist)}%.`, `Chuẩn bị sẵn lệnh bán nếu giá chạm ${fmt(sl)}; không nới stop-loss.`);
    }
    evalSwing(position, market!, price, acc, missing);
  } else {
    // ---- C) Tích sản: KHÔNG đỏ vì giá giảm ngắn hạn; đỏ khi gãy FA hoặc gãy xu hướng dài hạn + tin xấu ----
    if (sl !== null && price <= sl) {
      raise(
        acc,
        "ORANGE",
        "STOP_REF_HIT",
        `Giá ${fmt(price)} chạm mức tham chiếu ${fmt(sl)} (không tự động bán với tích sản).`,
        "Rà soát lại luận điểm & FA; chỉ thoát khi luận điểm gãy, không bán vì nhiễu giá ngắn hạn.",
      );
    } else if (sl === null) missing.push("stop_loss");
    else if (dist !== null && dist <= THRESHOLDS.nearStopPct) {
      raise(acc, "ORANGE", "NEAR_STOP", `Giá cách mức tham chiếu ${fmt(sl)} chỉ ${fmt(dist)}%.`, "Theo dõi sát tin tức & báo cáo tài chính kỳ tới.");
    }
    evalLongTerm(position, market!, fundamentals ?? null, price, acc, missing, ctx);
  }

  // ---- D) Chốt lời (cổ phiếu) ----
  if (tp !== null && price >= tp) {
    raise(acc, "BLUE", "TARGET_HIT", `Giá ${fmt(price)} đạt mục tiêu ${fmt(tp)}.`, "Cân nhắc chốt lời một phần/toàn bộ hoặc nâng stop-loss lên vùng hòa vốn.");
  } else if (tp === null && pnl_pct !== null && pnl_pct >= THRESHOLDS.takeProfitPct) {
    raise(acc, "BLUE", "PROFIT_ZONE", `Lãi ${fmt(pnl_pct)}% (≥ ${THRESHOLDS.takeProfitPct}%) và chưa đặt giá mục tiêu.`, "Cân nhắc chốt lời một phần và đặt giá mục tiêu/trailing stop.");
  }

  // ---- E) Xanh lá nếu không có cảnh báo ----
  if (acc.status === "GRAY") {
    const healthy = isSwing
      ? isNum(market!.ma20) && price > market!.ma20 && (pnl_pct ?? 0) >= 0
      : isNum(market!.ma200) && price > market!.ma200 && fundamentalsPass(fundamentals ?? null);
    if (healthy) raise(acc, "GREEN", "HEALTHY", isSwing ? "Giá nằm trên MA20, xu hướng ngắn hạn tốt." : "FA đạt chuẩn và giá trên MA200.", "Tiếp tục nắm giữ theo kế hoạch.");
  }

  return fin();
}

function evalSwing(position: Position, m: MarketData, price: number, acc: Acc, missing: string[]): void {
  if (isNum(m.rsi14)) {
    if (m.rsi14 >= THRESHOLDS.rsiOverbought) {
      raise(acc, "ORANGE", "RSI_OVERBOUGHT", `RSI14 = ${fmt(m.rsi14)} (quá mua ≥ ${THRESHOLDS.rsiOverbought}).`, "Hạn chế mua đuổi; cân nhắc chốt bớt hoặc siết stop-loss.");
    }
  } else missing.push("rsi14");

  if (isNum(m.ma20)) {
    const belowMa20 = price < m.ma20;
    const heavyVol = isNum(m.volume) && isNum(m.avg_vol_20) && m.avg_vol_20 > 0 && m.volume >= m.avg_vol_20 * THRESHOLDS.breakoutVolRatio;
    if (belowMa20 && heavyVol) {
      raise(acc, "ORANGE", "BREAK_MA20_VOLUME", "Thủng MA20 kèm khối lượng lớn (phân phối).", "Theo dõi sát; thoát bớt nếu không lấy lại MA20 trong 1–2 phiên.");
    }
  } else missing.push("ma20");
  void position;
}

function fundamentalsPass(f: Fundamentals | null): boolean {
  if (!f) return false;
  if (!isNum(f.cfo_to_profit) || f.cfo_to_profit < THRESHOLDS.ltMinCfoToProfit) return false;
  if (isNum(f.roe) && f.roe < THRESHOLDS.ltMinRoe) return false;
  if (isNum(f.debt_to_equity) && f.debt_to_equity > THRESHOLDS.ltMaxDebtToEquity) return false;
  return true;
}

function evalLongTerm(position: Position, m: MarketData, f: Fundamentals | null, price: number, acc: Acc, missing: string[], ctx: EvalContext): void {
  const breakAction = `RÀ SOÁT & GIẢM TỶ TRỌNG: luận điểm tích sản của ${position.ticker} bị phá vỡ; thực thi kế hoạch thoát theo kỷ luật.`;
  if (!f) {
    missing.push("fundamentals");
    acc.codes.push("NO_FA");
    acc.reasons.push("Chưa có dữ liệu cơ bản (FA).");
  } else {
    // Gãy FA: dòng tiền kinh doanh không đủ hỗ trợ lợi nhuận
    if (isNum(f.cfo_to_profit)) {
      if (f.cfo_to_profit < THRESHOLDS.ltMinCfoToProfit) {
        raise(acc, "RED", "FA_BREAK_CFO", `Gãy FA: CFO/LNST = ${fmt(f.cfo_to_profit)} < ${THRESHOLDS.ltMinCfoToProfit} (chất lượng lợi nhuận kém).`, breakAction);
      }
    } else missing.push("cfo_to_profit");

    if (isNum(f.roe)) {
      if (f.roe < THRESHOLDS.ltCriticalRoe) {
        raise(acc, "RED", "FA_BREAK_ROE", `Gãy FA: ROE chỉ ${fmt(f.roe)}% (< ${THRESHOLDS.ltCriticalRoe}%) — suy giảm mạnh.`, breakAction);
      } else if (f.roe < THRESHOLDS.ltMinRoe) {
        raise(acc, "ORANGE", "LOW_ROE", `ROE ${fmt(f.roe)}% < ${THRESHOLDS.ltMinRoe}%.`, "Xem lại luận điểm đầu tư dài hạn.");
      }
    } else missing.push("roe");

    if (isNum(f.debt_to_equity)) {
      if (f.debt_to_equity > THRESHOLDS.ltCriticalDebt) {
        raise(acc, "RED", "FA_BREAK_DEBT", `Gãy FA: Nợ/Vốn chủ tăng đột biến ${fmt(f.debt_to_equity)} (> ${THRESHOLDS.ltCriticalDebt}).`, breakAction);
      } else if (f.debt_to_equity > THRESHOLDS.ltMaxDebtToEquity) {
        raise(acc, "ORANGE", "HIGH_LEVERAGE", `Nợ/Vốn chủ ${fmt(f.debt_to_equity)} > ${THRESHOLDS.ltMaxDebtToEquity}.`, "Theo dõi rủi ro đòn bẩy tài chính.");
      }
    } else missing.push("debt_to_equity");

    if (isNum(f.pe) && isNum(f.pe_5y_avg) && f.pe_5y_avg > 0 && f.pe > f.pe_5y_avg * THRESHOLDS.ltExpensivePeRatio) {
      raise(acc, "BLUE", "PE_EXPENSIVE", `P/E ${fmt(f.pe)} cao hơn ${Math.round((THRESHOLDS.ltExpensivePeRatio - 1) * 100)}% so với trung bình 5 năm (${fmt(f.pe_5y_avg)}).`, "Cân nhắc tái cân bằng/chốt bớt phần định giá cao.");
    }
  }
  if (isNum(m.ma200) && price < m.ma200) {
    if (ctx.hasNegativeNews) {
      raise(acc, "RED", "TREND_BREAK_BAD_NEWS", "Gãy xu hướng dài hạn (giá dưới MA200) kèm tin xấu trọng yếu.", breakAction);
    } else {
      raise(acc, "ORANGE", "BELOW_MA200", "Giá nằm dưới MA200 (xu hướng dài hạn suy yếu) — chưa có tin xấu trọng yếu.", "Xem lại luận điểm; không mua thêm cho đến khi lấy lại MA200.");
    }
  }
}

function finalize(
  position: Position,
  acc: Acc,
  v: { cost: number; market_value: number | null; pnl_vnd: number | null; pnl_pct: number | null; dist: number | null; missing: string[] },
): Evaluation {
  const action = acc.actions.length > 0 ? acc.actions[0]! : acc.status === "GRAY" ? "Chưa có hành động; theo dõi." : "Tiếp tục nắm giữ.";
  return {
    ticker: position.ticker,
    status: acc.status,
    reason_codes: acc.codes,
    reasons: acc.reasons,
    action,
    market_value: v.market_value,
    cost: v.cost,
    pnl_vnd: v.pnl_vnd,
    pnl_pct: v.pnl_pct,
    dist_to_stop_pct: v.dist,
    missing: v.missing,
  };
}

/* ------------------------------------------------------------------ */
/* Watchlist                                                            */
/* ------------------------------------------------------------------ */

export function evaluateWatch(item: WatchItem, market: MarketData | null | undefined): WatchEvaluation {
  if (!market || !isNum(market.price)) {
    return { ticker: item.ticker, signal: "NO_DATA", highlight: false, reasons: ["Chưa có dữ liệu giá."] };
  }
  const reasons: string[] = [];
  const inZone = market.price >= item.buy_zone_low && market.price <= item.buy_zone_high;
  const breakout =
    isNum(market.volume) &&
    isNum(market.avg_vol_20) &&
    market.avg_vol_20 > 0 &&
    market.volume >= market.avg_vol_20 * THRESHOLDS.breakoutVolRatio &&
    (isNum(market.ma20) ? market.price > market.ma20 : true) &&
    (isNum(market.change_pct) ? market.change_pct > 0 : true);
  if (inZone) reasons.push(`Giá ${fmt(market.price)} nằm trong vùng mua ${fmt(item.buy_zone_low)}–${fmt(item.buy_zone_high)}.`);
  if (breakout) reasons.push(`Breakout: khối lượng ≥ ${THRESHOLDS.breakoutVolRatio}x TB20 phiên.`);
  const signal = inZone ? "BUY_ZONE" : breakout ? "BREAKOUT" : "NONE";
  return { ticker: item.ticker, signal, highlight: inZone || breakout, reasons };
}

/* ------------------------------------------------------------------ */
/* NAV, phân bổ tài sản, drawdown, lợi suất                             */
/* ------------------------------------------------------------------ */

export interface NavSummary {
  invested_cost: number;
  market_value: number;
  cash: number;
  realized_pnl: number;
  nav: number;
  unrealized_pnl: number;
  unrealized_pct: number | null;
  total_pnl: number;
  total_pnl_pct: number | null;
}

/**
 * Quy ước: config.total_nav = vốn nạp ròng. Tiền mặt = vốn − giá vốn đang nắm + lãi lỗ đã chốt.
 * NAV = tiền mặt + giá trị thị trường các vị thế đang mở.
 */
export function computeNav(
  positions: Position[],
  marketByTicker: Record<string, MarketData | undefined>,
  transactions: Transaction[],
  config: Pick<AppConfig, "total_nav">,
): NavSummary {
  let cost = 0;
  let mv = 0;
  for (const p of positions) {
    if (p.status !== "OPEN") continue;
    const price = marketByTicker[p.ticker]?.price;
    const c = p.avg_price * p.qty;
    cost += c;
    mv += isNum(price) ? price * p.qty : c; // thiếu giá => tạm tính theo giá vốn, không tính sai lãi/lỗ
  }
  const realized = transactions.reduce((s, t) => s + (t.action === "SELL" && isNum(t.pnl_vnd) ? t.pnl_vnd : 0), 0);
  const cash = config.total_nav - cost + realized;
  const nav = cash + mv;
  const unreal = mv - cost;
  const total = nav - config.total_nav;
  return {
    invested_cost: cost,
    market_value: mv,
    cash,
    realized_pnl: realized,
    nav,
    unrealized_pnl: unreal,
    unrealized_pct: cost > 0 ? round((unreal / cost) * 100) : null,
    total_pnl: total,
    total_pnl_pct: config.total_nav > 0 ? round((total / config.total_nav) * 100) : null,
  };
}

export function computeAllocation(
  positions: Position[],
  marketByTicker: Record<string, MarketData | undefined>,
  nav: NavSummary,
  config: Pick<AppConfig, "target_stock" | "target_bond" | "target_gold" | "drift_threshold_pct">,
): AllocationRow[] {
  const val = { STOCK: 0, BOND: 0, GOLD: 0 };
  for (const p of positions) {
    if (p.status !== "OPEN") continue;
    const price = marketByTicker[p.ticker]?.price;
    val[p.asset_type] += (isNum(price) ? price : p.avg_price) * p.qty;
  }
  const bondCash = val.BOND + Math.max(0, nav.cash);
  const total = val.STOCK + bondCash + val.GOLD;
  const rows: [AllocationRow["key"], string, number, number][] = [
    ["STOCK", "Cổ phiếu", val.STOCK, config.target_stock],
    ["BOND_CASH", "Trái phiếu/Tiền mặt", bondCash, config.target_bond],
    ["GOLD", "Vàng", val.GOLD, config.target_gold],
  ];
  return rows.map(([key, label, value, target]) => {
    const actual = total > 0 ? round((value / total) * 100) : 0;
    const drift = round(actual - target);
    return { key, label, value, actual_pct: actual, target_pct: target, drift_pct: drift, alert: Math.abs(drift) > config.drift_threshold_pct };
  });
}

/** Max drawdown (%) trên chuỗi NAV theo thời gian. Trả về số dương (vd 8.5 = giảm 8.5%). */
export function computeMaxDrawdown(series: NavPoint[]): { max_dd_pct: number; current_dd_pct: number; peak: number } {
  let peak = 0;
  let maxDd = 0;
  let last = 0;
  for (const p of series) {
    if (!isNum(p.nav) || p.nav <= 0) continue;
    if (p.nav > peak) peak = p.nav;
    const dd = peak > 0 ? ((peak - p.nav) / peak) * 100 : 0;
    if (dd > maxDd) maxDd = dd;
    last = peak > 0 ? dd : 0;
  }
  return { max_dd_pct: round(maxDd), current_dd_pct: round(last), peak };
}

/** Lợi suất lũy kế và quy năm so với mục tiêu. */
export function computeReturnVsTarget(
  totalPnlPct: number | null,
  startDate: string,
  today: string,
  targetLow: number,
  targetHigh: number,
): { cumulative_pct: number | null; annualized_pct: number | null; status: "BELOW" | "ON_TRACK" | "ABOVE" | "UNKNOWN"; days: number } {
  const days = Math.max(0, Math.round((Date.parse(today) - Date.parse(startDate)) / 86_400_000));
  if (totalPnlPct === null || !Number.isFinite(days) || days <= 0) return { cumulative_pct: totalPnlPct, annualized_pct: null, status: "UNKNOWN", days: Number.isFinite(days) ? days : 0 };
  const growth = 1 + totalPnlPct / 100;
  const annual = days >= 30 && growth > 0 ? round((growth ** (365 / days) - 1) * 100) : null;
  const basis = annual ?? null;
  const status = basis === null ? "UNKNOWN" : basis < targetLow ? "BELOW" : basis > targetHigh ? "ABOVE" : "ON_TRACK";
  return { cumulative_pct: totalPnlPct, annualized_pct: annual, status, days };
}

/* ------------------------------------------------------------------ */
/* Position sizing                                                      */
/* ------------------------------------------------------------------ */

export function computePositionSize(input: {
  nav: number;
  entry: number;
  stop: number;
  riskPct: number; // 1 - 1.5
  maxPositionPct: number; // 15
  maxSectorPct: number; // 30
  existingTickerValue?: number;
  existingSectorValue?: number;
}): PositionSizeResult {
  const empty = (error: string): PositionSizeResult => ({ valid: false, error, risk_amount: 0, risk_per_share: 0, max_qty: 0, capped_qty: 0, position_value: 0, weight_pct: 0, warnings: [] });
  const { nav, entry, stop, riskPct } = input;
  if (![nav, entry, stop, riskPct].every(isNum)) return empty("Thiếu dữ liệu đầu vào.");
  if (nav <= 0) return empty("NAV phải > 0.");
  if (entry <= 0 || stop <= 0) return empty("Giá mua và giá cắt lỗ phải > 0.");
  if (stop >= entry) return empty("Giá cắt lỗ phải thấp hơn giá mua dự kiến.");
  if (riskPct <= 0 || riskPct > 5) return empty("Mức rủi ro phải trong (0, 5]% NAV.");

  const riskAmount = nav * (riskPct / 100);
  const riskPerShare = entry - stop;
  const lot = THRESHOLDS.lotSize;
  const floorLot = (q: number) => Math.max(0, Math.floor(q / lot) * lot);
  const maxQty = floorLot(riskAmount / riskPerShare);

  const warnings: string[] = [];
  let capped = maxQty;
  const tickerRoom = nav * (input.maxPositionPct / 100) - (input.existingTickerValue ?? 0);
  const sectorRoom = nav * (input.maxSectorPct / 100) - (input.existingSectorValue ?? 0);
  const byTicker = floorLot(Math.max(0, tickerRoom) / entry);
  const bySector = floorLot(Math.max(0, sectorRoom) / entry);
  if (maxQty > byTicker) {
    warnings.push(`Vượt trần ${input.maxPositionPct}% NAV/mã: khối lượng tối đa theo trần là ${byTicker.toLocaleString("vi-VN")} cp.`);
    capped = Math.min(capped, byTicker);
  }
  if (maxQty > bySector) {
    warnings.push(`Vượt trần ${input.maxSectorPct}% NAV/ngành: khối lượng tối đa theo trần là ${bySector.toLocaleString("vi-VN")} cp.`);
    capped = Math.min(capped, bySector);
  }
  if (maxQty === 0) warnings.push("Khoảng cách cắt lỗ quá rộng so với mức rủi ro cho phép (chưa đủ 1 lô).");
  const positionValue = capped * entry;
  return {
    valid: true,
    risk_amount: round(riskAmount, 0),
    risk_per_share: round(riskPerShare, 2),
    max_qty: maxQty,
    capped_qty: capped,
    position_value: positionValue,
    weight_pct: round((positionValue / nav) * 100),
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Gom cảnh báo & sắp xếp                                              */
/* ------------------------------------------------------------------ */

export function buildAlerts(evals: Evaluation[], watch: WatchEvaluation[]): AlertItem[] {
  const out: AlertItem[] = [];
  for (const e of evals) {
    if (e.status === "RED") out.push({ kind: "STOP_LOSS", severity: "RED", ticker: e.ticker, message: e.action });
    else if (e.status === "ORANGE") out.push({ kind: "WARNING", severity: "ORANGE", ticker: e.ticker, message: e.reasons[0] ?? e.action });
    else if (e.status === "BLUE") out.push({ kind: "TAKE_PROFIT", severity: "BLUE", ticker: e.ticker, message: e.reasons[0] ?? e.action });
  }
  for (const w of watch) {
    if (w.signal === "BUY_ZONE") out.push({ kind: "WATCH_ZONE", severity: "GREEN", ticker: w.ticker, message: w.reasons[0] ?? "Chạm vùng mua." });
    else if (w.signal === "BREAKOUT") out.push({ kind: "WATCH_BREAKOUT", severity: "GREEN", ticker: w.ticker, message: w.reasons[0] ?? "Breakout." });
  }
  return out.sort((a, b) => RANK[b.severity] - RANK[a.severity]);
}

/** Ghim RED lên đầu, sau đó theo độ nghiêm trọng giảm dần. */
export function sortByStatus<T extends { status: StatusColor }>(items: T[]): T[] {
  return [...items].sort((a, b) => RANK[b.status] - RANK[a.status]);
}

/** Tín hiệu có đủ "trọng yếu" để cho phép gọi AI tự động (Cost Guard). */
export function isMaterialSignal(status: StatusColor | "BUY_ZONE" | "BREAKOUT" | "NONE"): boolean {
  return status === "RED" || status === "BLUE" || status === "BUY_ZONE";
}

/* ------------------------------------------------------------------ */
/* Đánh giá ngưỡng FA / TA cho Evidence Card                            */
/* ------------------------------------------------------------------ */

export interface Check {
  key: string;
  label: string;
  value: number | null;
  rule: string;
  /** true = đạt, false = không đạt, null = thiếu dữ liệu / trung tính */
  pass: boolean | null;
}

export function faChecks(f: Fundamentals | null | undefined, isBank = false): Check[] {
  const v = (x: number | null | undefined) => (isNum(x) ? x : null);
  const cfo = v(f?.cfo_to_profit);
  const roe = v(f?.roe);
  const de = v(f?.debt_to_equity);
  const npl = v(f?.npl);
  const pe = v(f?.pe);
  const peAvg = v(f?.pe_5y_avg);
  return [
    { key: "cfo_to_profit", label: "CFO/LNST", value: cfo, rule: `≥ ${THRESHOLDS.ltMinCfoToProfit}`, pass: cfo === null ? null : cfo >= THRESHOLDS.ltMinCfoToProfit },
    { key: "roe", label: "ROE (%)", value: roe, rule: `≥ ${THRESHOLDS.ltMinRoe}`, pass: roe === null ? null : roe >= THRESHOLDS.ltMinRoe },
    isBank
      ? { key: "npl", label: "Nợ xấu NPL (%)", value: npl, rule: "< 2", pass: npl === null ? null : npl < 2 }
      : { key: "debt_to_equity", label: "Nợ/Vốn chủ", value: de, rule: `≤ ${THRESHOLDS.ltMaxDebtToEquity}`, pass: de === null ? null : de <= THRESHOLDS.ltMaxDebtToEquity },
    { key: "pe", label: "P/E", value: pe, rule: `≤ ${THRESHOLDS.ltExpensivePeRatio}x TB 5 năm${peAvg !== null ? ` (${round(peAvg * THRESHOLDS.ltExpensivePeRatio)})` : ""}`, pass: pe === null || peAvg === null ? null : pe <= peAvg * THRESHOLDS.ltExpensivePeRatio },
    { key: "pb", label: "P/B", value: v(f?.pb), rule: "tham khảo", pass: null },
    { key: "div_yield", label: "Cổ tức (%)", value: v(f?.div_yield), rule: "tham khảo", pass: null },
  ];
}

/** Chấm điểm sức khỏe doanh nghiệp & xuất khuyến nghị định lượng từ dữ liệu FA. */
export function evaluateFundamentals(f: Fundamentals | null | undefined, isBankHint = false): FaAssessment {
  const v = (x: number | null | undefined) => (isNum(x) ? x : null);
  const isBank = isBankHint || (v(f?.npl) !== null && (f?.npl ?? 0) > 0);
  if (!f || [f.roe, f.cfo_to_profit, f.pe, f.pb, f.debt_to_equity, f.npl].every((x) => !isNum(x))) {
    return {
      score: 0,
      is_bank: isBank,
      valuation: "Chưa đủ dữ liệu",
      cashflow_quality: "Chưa có dữ liệu",
      leverage_risk: "Chưa có dữ liệu",
      recommendation: "Thiếu dữ liệu FA",
      summary: "Chưa có dữ liệu cơ bản (FA) để chấm điểm.",
    };
  }

  const roe = v(f.roe);
  const cfo = v(f.cfo_to_profit);
  const de = v(f.debt_to_equity);
  const npl = v(f.npl);
  const pe = v(f.pe);
  const peAvg = v(f.pe_5y_avg);
  const pb = v(f.pb);

  let valuation: FaValuationLabel = "Chưa đủ dữ liệu";
  if (pe !== null && peAvg !== null && peAvg > 0) {
    valuation = pe < peAvg * 0.85 ? "Rẻ" : pe > peAvg * THRESHOLDS.ltExpensivePeRatio ? "Đắt" : "Hợp lý";
  } else if (pb !== null && pb > 0) {
    valuation = pb < 1.3 ? "Rẻ" : pb > 3.0 ? "Đắt" : "Hợp lý";
  }

  const cashflow_quality =
    cfo === null
      ? "Chưa có dữ liệu"
      : cfo >= 1
        ? `Tốt (CFO/LNST = ${fmt(cfo)})`
        : cfo >= THRESHOLDS.ltMinCfoToProfit
          ? `Đạt chuẩn (${fmt(cfo)} ≥ 0,8)`
          : `Yếu (${fmt(cfo)} < 0,8)`;

  const leverage_risk = isBank
    ? npl === null
      ? "Chưa có dữ liệu NPL"
      : npl < 1.5
        ? `An toàn (NPL ${fmt(npl)}%)`
        : npl < 2
          ? `Kiểm soát (NPL ${fmt(npl)}%)`
          : `Rủi ro (NPL ${fmt(npl)}% ≥ 2%)`
    : de === null
      ? "Chưa có dữ liệu"
      : de <= 1
        ? `An toàn (Nợ/VCSH ${fmt(de)})`
        : de <= THRESHOLDS.ltMaxDebtToEquity
          ? `Trung bình (${fmt(de)} ≤ 2)`
          : `Cao (${fmt(de)} > 2)`;

  let score = 0;
  if (roe !== null) score += roe >= 15 ? 30 : roe >= THRESHOLDS.ltMinRoe ? 20 : roe >= THRESHOLDS.ltCriticalRoe ? 10 : 0;
  if (cfo !== null) score += cfo >= 1 ? 30 : cfo >= THRESHOLDS.ltMinCfoToProfit ? 22 : 5;
  if (isBank) {
    if (npl !== null) score += npl < 1.5 ? 20 : npl < 2 ? 14 : 0;
  } else if (de !== null) {
    score += de <= 1 ? 20 : de <= THRESHOLDS.ltMaxDebtToEquity ? 12 : 0;
  }
  if (valuation === "Rẻ") score += 20;
  else if (valuation === "Hợp lý") score += 15;
  else if (valuation === "Đắt") score += 5;

  const faBroken =
    (roe !== null && roe < THRESHOLDS.ltCriticalRoe) ||
    (!isBank && cfo !== null && cfo < THRESHOLDS.ltMinCfoToProfit) ||
    (!isBank && de !== null && de > THRESHOLDS.ltCriticalDebt) ||
    (isBank && npl !== null && npl >= 3);

  let recommendation: FaRecommendation;
  if (faBroken) recommendation = "Gãy FA cần hạ tỷ trọng";
  else if (valuation === "Đắt") recommendation = "Cảnh báo định giá cao";
  else if (score >= 70) recommendation = "Tích sản tốt";
  else recommendation = "Nắm giữ";

  return {
    score,
    is_bank: isBank,
    valuation,
    cashflow_quality,
    leverage_risk,
    recommendation,
    summary: `Điểm FA ${score}/100 · Định giá: ${valuation} · Dòng tiền: ${cashflow_quality} · Đòn bẩy: ${leverage_risk} → ${recommendation}.`,
  };
}

export function taChecks(m: MarketData | null | undefined): Check[] {
  const v = (x: number | null | undefined) => (isNum(x) ? x : null);
  const price = v(m?.price);
  const above = (ma: number | null) => (price === null || ma === null ? null : price > ma);
  const rsi = v(m?.rsi14);
  const macd = v(m?.macd);
  const vol = v(m?.volume);
  const avg = v(m?.avg_vol_20);
  const ratio = vol !== null && avg !== null && avg > 0 ? round(vol / avg) : null;
  return [
    { key: "ma20", label: "Giá vs MA20", value: v(m?.ma20), rule: "Giá > MA20", pass: above(v(m?.ma20)) },
    { key: "ma50", label: "Giá vs MA50", value: v(m?.ma50), rule: "Giá > MA50", pass: above(v(m?.ma50)) },
    { key: "ma200", label: "Giá vs MA200", value: v(m?.ma200), rule: "Giá > MA200", pass: above(v(m?.ma200)) },
    { key: "rsi14", label: "RSI14", value: rsi, rule: `< ${THRESHOLDS.rsiOverbought} (quá mua)`, pass: rsi === null ? null : rsi < THRESHOLDS.rsiOverbought },
    { key: "macd", label: "MACD", value: macd, rule: "> 0", pass: macd === null ? null : macd > 0 },
    { key: "vol", label: "KL / TB20", value: ratio, rule: `≥ ${THRESHOLDS.breakoutVolRatio}x = đột biến`, pass: ratio === null ? null : ratio >= THRESHOLDS.breakoutVolRatio },
  ];
}

/* ================================================================== */
/* V2: Market Regime, Checklist, Kịch bản, Tín hiệu TA, Radar, Bản tin  */
/* ================================================================== */

export const fmtMoney = (n: number): string => {
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${round(a / 1e9, 2).toLocaleString("vi-VN")} tỷ`;
  if (a >= 1e6) return `${s}${round(a / 1e6, 1).toLocaleString("vi-VN")} triệu`;
  return `${s}${Math.round(a).toLocaleString("vi-VN")} đ`;
};
const floorLot = (q: number): number => Math.max(0, Math.floor(q / THRESHOLDS.lotSize) * THRESHOLDS.lotSize);

/** Khóa lớp tài sản dùng cho phân bổ (khớp AllocationRow.key). */
export const assetClassKey = (p: Pick<Position, "asset_type">): AllocationRow["key"] =>
  p.asset_type === "GOLD" ? "GOLD" : p.asset_type === "BOND" ? "BOND_CASH" : "STOCK";

/* ---------------- Tin tức: sentiment ---------------- */

const STRONG_NEG = ["giảm sâu", "bán tháo", "thua lỗ", "vi phạm", "xử phạt", "điều tra", "khởi tố", "bắt tạm giam", "nợ xấu", "hủy niêm yết", "chậm thanh toán", "giảm mạnh", "đình chỉ", "cảnh báo", "kiểm soát đặc biệt", "lỗ nặng", "mất vốn"];
const WEAK_NEG = ["giảm", "áp lực", "lo ngại", "rủi ro", "khó khăn", "suy giảm", "tiêu cực", "sụt"];
const STRONG_POS = ["kỷ lục", "trúng thầu", "vượt kế hoạch", "nâng hạng", "tăng trưởng mạnh", "ký hợp đồng", "chia cổ tức", "lãi đột biến"];
const WEAK_POS = ["tăng", "lãi", "tích cực", "phục hồi", "mở rộng", "cải thiện", "hưởng lợi"];

const countHits = (text: string, words: string[]): number => words.reduce((s, w) => s + (text.includes(w) ? 1 : 0), 0);

export function classifySentiment(title: string): Sentiment {
  const t = ` ${title.toLowerCase()} `;
  const score = 2 * countHits(t, STRONG_POS) + countHits(t, WEAK_POS) - 2 * countHits(t, STRONG_NEG) - countHits(t, WEAK_NEG) - (t.includes(" lỗ ") ? 2 : 0);
  return score >= 1 ? "Tích cực" : score <= -1 ? "Tiêu cực" : "Trung tính";
}

/** Tin xấu trọng yếu (từ khóa mạnh) liên quan mã trong `days` ngày gần nhất. */
export function hasMaterialNegativeNews(news: NewsItem[], ticker: string, nowMs: number, days = 7): boolean {
  const cutoff = nowMs - days * 86_400_000;
  return news.some((n) => {
    if (!n.related_tickers.includes(ticker)) return false;
    const ts = Date.parse(n.published_at);
    if (!Number.isFinite(ts) || ts < cutoff) return false;
    const t = ` ${n.title.toLowerCase()} `;
    return countHits(t, STRONG_NEG) > 0 || t.includes(" lỗ ");
  });
}

/* ---------------- Market Regime ---------------- */

export const MACRO_THRESHOLDS = { dxyHigh: 106, us10yHigh: 5.0, fxPremiumPct: 1.5, fxAbsolute: 26500 } as const;

export function computeMarketRegime(input: {
  vnindex?: MarketData | null;
  dxy?: MarketData | null;
  us10y?: MarketData | null;
  usdvnd?: MarketData | null;
}): MarketRegime {
  const { vnindex, dxy, us10y, usdvnd } = input;
  const reasons: string[] = [];

  // Áp lực vĩ mô: >= 2/3 chỉ báo vượt ngưỡng cảnh báo
  let hits = 0;
  if (isNum(dxy?.price) && dxy!.price >= MACRO_THRESHOLDS.dxyHigh) {
    hits++;
    reasons.push(`DXY ${fmt(dxy!.price)} ≥ ${MACRO_THRESHOLDS.dxyHigh} (USD mạnh).`);
  }
  if (isNum(us10y?.price) && us10y!.price >= MACRO_THRESHOLDS.us10yHigh) {
    hits++;
    reasons.push(`US10Y ${fmt(us10y!.price)}% ≥ ${MACRO_THRESHOLDS.us10yHigh}% (lợi suất cao).`);
  }
  if (isNum(usdvnd?.price)) {
    const fxHigh = isNum(usdvnd!.ma50) ? usdvnd!.price > usdvnd!.ma50 * (1 + MACRO_THRESHOLDS.fxPremiumPct / 100) : usdvnd!.price >= MACRO_THRESHOLDS.fxAbsolute;
    if (fxHigh) {
      hits++;
      reasons.push(`USD/VND ${fmt(usdvnd!.price)} tăng nhanh so với nền MA50 (áp lực tỷ giá).`);
    }
  }
  const macroPressure = hits >= 2;

  const p = vnindex?.price;
  const ma50 = vnindex?.ma50;
  const ma200 = vnindex?.ma200;
  let regime: MarketRegime["regime"] = "UNKNOWN";
  if (isNum(p) && isNum(ma50) && isNum(ma200)) {
    if (p < ma50 && p < ma200) {
      regime = "DOWNTREND";
      reasons.unshift(`VN-Index ${fmt(p)} nằm dưới cả MA50 (${fmt(ma50)}) và MA200 (${fmt(ma200)}).`);
    } else if (p > ma50 && ma50 > ma200) {
      regime = "UPTREND";
      reasons.unshift(`VN-Index ${fmt(p)} > MA50 ${fmt(ma50)} > MA200 ${fmt(ma200)}.`);
    } else {
      regime = "SIDEWAY";
      reasons.unshift(`VN-Index ${fmt(p)} dao động giữa MA50 (${fmt(ma50)}) và MA200 (${fmt(ma200)}).`);
    }
    if (macroPressure && regime !== "DOWNTREND") {
      reasons.push("Áp lực vĩ mô tăng cao ⇒ hạ xếp hạng xuống Downtrend.");
      regime = "DOWNTREND";
    }
  } else {
    reasons.unshift("Chưa đủ dữ liệu VN-Index (giá/MA50/MA200) để xác định xu hướng.");
  }

  const playbooks: Record<MarketRegime["regime"], MarketRegime["playbook"]> = {
    UPTREND: {
      cash_bond_range: [10, 25],
      swing: "Giải ngân có chọn lọc: ưu tiên mã breakout kèm volume ≥ 1,5x; trailing stop dưới MA20; không mua đuổi khi RSI ≥ 75.",
      long_term: "Ghim hàng nắm giữ; gom thêm từng phần khi điều chỉnh về MA50 và FA vẫn đạt chuẩn.",
      gold_bond: "Giữ ở tỷ trọng mục tiêu; không tăng thêm, tái cân bằng khi lệch > 5%.",
    },
    SIDEWAY: {
      cash_bond_range: [25, 40],
      swing: "Mua gần hỗ trợ – bán gần kháng cự với khối lượng giảm 30–50%; cắt lỗ chặt, không gồng lỗ.",
      long_term: "Ghim hàng; gom dần từng phần (≈30%/đợt) ở vùng chiết khấu, giữ dưới trần 15%/mã.",
      gold_bond: "Tiếp tục giữ phòng thủ; tái cân bằng nếu tỷ trọng lệch > 5% so với mục tiêu.",
    },
    DOWNTREND: {
      cash_bond_range: [40, 50],
      swing: "Dừng mở mới lướt sóng; cắt lỗ kỷ luật mã thủng stop-loss, hạ tỷ trọng cổ phiếu yếu.",
      long_term: "Ghim hàng FA tốt, không bán vì nhiễu giá; chỉ gom thăm dò (≤ 30% khối lượng dự kiến) ở vùng chiết khấu sâu.",
      gold_bond: "Tăng phòng thủ: giữ vàng & trái phiếu; bổ sung về tỷ trọng mục tiêu nếu đang thiếu.",
    },
    UNKNOWN: {
      cash_bond_range: [30, 40],
      swing: "Thiếu dữ liệu xu hướng: giữ kỷ luật cắt lỗ, mở mới với khối lượng nhỏ.",
      long_term: "Giữ theo luận điểm FA; chưa gom thêm khi chưa rõ xu hướng.",
      gold_bond: "Giữ tỷ trọng mục tiêu.",
    },
  };
  const labels = { UPTREND: "Xu hướng TĂNG (Uptrend)", SIDEWAY: "Đi NGANG (Sideway)", DOWNTREND: "Xu hướng GIẢM (Downtrend)", UNKNOWN: "Chưa xác định" } as const;
  return { regime, label: labels[regime], macro_pressure: macroPressure, reasons, playbook: playbooks[regime] };
}

/* ---------------- Kịch bản chốt lời / gom thêm ---------------- */

export function computeTakeProfitScenario(
  position: Pick<Position, "avg_price" | "qty" | "ticker">,
  price: number | null | undefined,
  atr: number | null | undefined,
  fraction = 0.4,
): TakeProfitScenario | null {
  if (!isNum(price) || price <= 0 || position.qty <= 0 || price <= position.avg_price) return null;
  const sellQty = Math.min(position.qty, floorLot(position.qty * fraction));
  if (sellQty <= 0) return null;
  const proceeds = sellQty * price;
  const locked = (price - position.avg_price) * sellQty;
  const remaining = position.qty - sellQty;
  const trailing = round(Math.max(position.avg_price, isNum(atr) && atr > 0 ? price - 2 * atr : price * 0.93), 0);
  const pct = round(fraction * 100, 0);
  return {
    sell_qty: sellQty, sell_fraction_pct: pct, price, proceeds, locked_profit: locked, remaining_qty: remaining, trailing_stop: trailing,
    text: `Nếu chốt ${pct}% (${sellQty.toLocaleString("vi-VN")} cp) tại ${fmt(price)} → thu về ${fmtMoney(proceeds)}, khóa lãi ${fmtMoney(locked)}, giữ ${remaining.toLocaleString("vi-VN")} cp theo Trailing Stop ${fmt(trailing)}.`,
  };
}

export function computeAveragingScenario(input: {
  position: Pick<Position, "avg_price" | "qty">;
  price: number | null | undefined;
  nav: number;
  maxPositionPct: number;
  /** Tỷ lệ giá trị vị thế hiện tại dùng để gom thêm (mặc định 30%). */
  addFraction?: number;
}): AveragingScenario | null {
  const { position, price, nav, maxPositionPct } = input;
  if (!isNum(price) || price <= 0 || nav <= 0 || price >= position.avg_price) return null;
  const mv = price * position.qty;
  const room = nav * (maxPositionPct / 100) - mv;
  const wish = mv * (input.addFraction ?? 0.3);
  const addQty = floorLot(Math.min(room, wish) / price);
  if (addQty <= 0) {
    return {
      add_qty: 0, add_amount: 0, price, new_avg_price: position.avg_price, new_qty: position.qty,
      new_weight_pct: round((mv / nav) * 100), within_cap: false,
      text: `Không nên gom thêm: tỷ trọng mã đã ${round((mv / nav) * 100)}% NAV, sát/vượt trần ${maxPositionPct}%/mã.`,
    };
  }
  const addAmount = addQty * price;
  const newQty = position.qty + addQty;
  const newAvg = round((position.avg_price * position.qty + addAmount) / newQty, 0);
  const weight = round(((newQty * price) / nav) * 100);
  return {
    add_qty: addQty, add_amount: addAmount, price, new_avg_price: newAvg, new_qty: newQty, new_weight_pct: weight, within_cap: weight <= maxPositionPct,
    text: `Nếu mua thêm ${fmtMoney(addAmount)} (${addQty.toLocaleString("vi-VN")} cp) tại ${fmt(price)} → giá vốn mới hạ xuống ${fmt(newAvg)}, tỷ trọng mã lên ${weight}% NAV (trần ${maxPositionPct}%/mã).`,
  };
}

/* ---------------- Điều chỉnh giá vốn: chia cổ tức / tách cổ phiếu ---------------- */

export function computePositionAdjustment(
  p: Pick<Position, "avg_price" | "qty">,
  kind: AdjustmentKind,
  value: number,
): { avg_price: number; qty: number; note: string } | null {
  if (!isNum(value) || value <= 0 || !isNum(p.avg_price) || p.avg_price <= 0 || !isNum(p.qty) || p.qty <= 0) return null;
  const cost = p.avg_price * p.qty;
  if (kind === "SPLIT" || kind === "STOCK_DIVIDEND") {
    const ratio = kind === "SPLIT" ? value : 1 + value / 100;
    if (ratio <= 0) return null;
    const newQty = Math.floor(p.qty * ratio);
    if (newQty <= 0) return null;
    return {
      qty: newQty,
      avg_price: round(cost / newQty, 2),
      note: kind === "SPLIT" ? `Tách cổ phiếu ${value}:1` : `Cổ phiếu thưởng ${value}%`,
    };
  }
  const newAvg = p.avg_price - value;
  if (newAvg <= 0) return null;
  return { qty: p.qty, avg_price: round(newAvg, 2), note: `Cổ tức tiền mặt ${fmt(value)} đ/cp (hạ giá vốn)` };
}

/* ---------------- Hỗ trợ & tín hiệu TA trên nến ---------------- */

export function computeSupport(candles: Candle[], lookback = 30): number | null {
  if (candles.length < 5) return null;
  const lows = candles.slice(-lookback).map((c) => c.low);
  return Math.min(...lows);
}

const meanVol = (c: Candle[], from: number, to: number): number => {
  let s = 0;
  let n = 0;
  for (let i = Math.max(0, from); i < to; i++) {
    s += c[i]!.volume ?? 0;
    n++;
  }
  return n ? s / n : 0;
};

/** Tối đa 4 tín hiệu độ tin cậy cao (mỗi loại tối đa 1, lấy tín hiệu gần nhất trong 15 phiên). */
export function detectTaSignals(candles: Candle[], opts: { stopLoss?: number | null; recent?: number } = {}): TaSignal[] {
  const n = candles.length;
  if (n < 30) return [];
  const recent = opts.recent ?? 15;
  const closes = candles.map((c) => c.close);
  const ma20 = smaSeries(closes, 20);
  const ma50 = smaSeries(closes, 50);
  const rsi = rsiSeries(closes, 14);
  const found: Partial<Record<TaSignalType, TaSignal>> = {};

  for (let i = n - 1; i >= Math.max(21, n - recent); i--) {
    const c = candles[i]!;
    const prevHigh = Math.max(...candles.slice(i - 20, i).map((x) => x.high));
    const prevLow = Math.min(...candles.slice(i - 20, i).map((x) => x.low));
    const avgVol = meanVol(candles, i - 20, i);
    const vol = c.volume ?? 0;
    const ratio = avgVol > 0 ? vol / avgVol : 0;
    const heavy = ratio >= THRESHOLDS.breakoutVolRatio;

    if (!found.BREAKOUT && c.close > prevHigh && heavy) {
      found.BREAKOUT = { type: "BREAKOUT", time: c.time, side: "BUY", title: "Breakout kèm khối lượng", reason: `Giá đóng cửa ${fmt(c.close)} vượt đỉnh 20 phiên (${fmt(prevHigh)}) với khối lượng ${round(ratio)} lần TB20 → dòng tiền xác nhận, xác suất duy trì đà tăng cao. Mua thăm dò, stop-loss dưới đỉnh cũ.` };
    }
    if (!found.BREAKDOWN) {
      const brokeSupport = c.close < prevLow && heavy;
      const brokeStop = isNum(opts.stopLoss) && c.close < opts.stopLoss && i > 0 && candles[i - 1]!.close >= opts.stopLoss && heavy;
      if (brokeSupport || brokeStop) {
        found.BREAKDOWN = { type: "BREAKDOWN", time: c.time, side: "SELL", title: "Thủng hỗ trợ/Stop-loss kèm volume lớn", reason: brokeStop ? `Giá ${fmt(c.close)} thủng stop-loss ${fmt(opts.stopLoss as number)} kèm khối lượng ${round(ratio)} lần TB20 → tín hiệu phân phối, thực thi cắt lỗ theo kỷ luật.` : `Giá ${fmt(c.close)} thủng đáy 20 phiên (${fmt(prevLow)}) kèm khối lượng ${round(ratio)} lần TB20 → hỗ trợ gãy, không bắt đáy, ưu tiên hạ tỷ trọng.` };
      }
    }
    if (!found.PULLBACK) {
      const range = c.high - c.low;
      if (range > 0) {
        const lowerWick = (Math.min(c.open, c.close) - c.low) / range;
        for (const [ma, name, series] of [[ma20[i], "MA20", ma20], [ma50[i], "MA50", ma50]] as const) {
          const prevMa = series[i - 5];
          if (isNum(ma) && isNum(prevMa) && ma > prevMa && c.low <= ma * 1.005 && c.close > ma && lowerWick >= 0.5) {
            found.PULLBACK = { type: "PULLBACK", time: c.time, side: "BUY", title: `Pullback chạm ${name} rút chân`, reason: `Giá chạm ${name} (${fmt(ma)}) rồi rút chân (bóng dưới ≥ 50% thân nến) và đóng cửa trên ${name} khi ${name} đang dốc lên → lực cầu bảo vệ xu hướng, điểm mua rủi ro thấp với stop-loss dưới ${fmt(c.low)}.` };
            break;
          }
        }
      }
    }
  }

  // Phân kỳ RSI bằng các đỉnh/đáy xoay (pivot 2 nến mỗi bên) trong 40 phiên gần nhất.
  const start = Math.max(16, n - 40);
  const pivLows: number[] = [];
  const pivHighs: number[] = [];
  for (let j = start; j <= n - 3; j++) {
    const lo = candles[j]!.low;
    const hi = candles[j]!.high;
    const around = [j - 2, j - 1, j + 1, j + 2].map((k) => candles[k]!);
    if (around.every((x) => x.low > lo)) pivLows.push(j);
    if (around.every((x) => x.high < hi)) pivHighs.push(j);
  }
  const div: TaSignal[] = [];
  if (pivLows.length >= 2) {
    const [a, b] = pivLows.slice(-2) as [number, number];
    const ra = rsi[a];
    const rb = rsi[b];
    if (isNum(ra) && isNum(rb) && candles[b]!.low < candles[a]!.low && rb > ra + 2 && ra < 45 && b >= n - recent - 2) {
      div.push({ type: "RSI_DIVERGENCE", time: candles[b]!.time, side: "BUY", title: "Phân kỳ dương RSI", reason: `Giá tạo đáy thấp hơn (${fmt(candles[b]!.low)} < ${fmt(candles[a]!.low)}) nhưng RSI tạo đáy cao hơn (${fmt(rb)} > ${fmt(ra)}) → đà giảm suy yếu, khả năng hồi phục; chỉ mua khi có nến xác nhận.` });
    }
  }
  if (pivHighs.length >= 2) {
    const [a, b] = pivHighs.slice(-2) as [number, number];
    const ra = rsi[a];
    const rb = rsi[b];
    if (isNum(ra) && isNum(rb) && candles[b]!.high > candles[a]!.high && rb < ra - 2 && ra > 55 && b >= n - recent - 2) {
      div.push({ type: "RSI_DIVERGENCE", time: candles[b]!.time, side: "SELL", title: "Phân kỳ âm RSI", reason: `Giá tạo đỉnh cao hơn (${fmt(candles[b]!.high)} > ${fmt(candles[a]!.high)}) nhưng RSI tạo đỉnh thấp hơn (${fmt(rb)} < ${fmt(ra)}) → động lượng tăng suy yếu, cân nhắc chốt bớt/siết stop-loss.` });
    }
  }
  if (div.length > 0) found.RSI_DIVERGENCE = div.sort((x, y) => y.time.localeCompare(x.time))[0];

  return (Object.values(found) as TaSignal[]).sort((x, y) => y.time.localeCompare(x.time)).slice(0, 4);
}

/* ---------------- Trade Plan & Radar ---------------- */

export function buildTradePlan(a: {
  market: MarketData;
  zone: { low: number; high: number };
  strategy: Strategy;
  nav: number;
  riskPct: number;
  maxPositionPct: number;
  maxSectorPct: number;
  existingTickerValue?: number;
  existingSectorValue?: number;
}): TradePlan | null {
  const price = a.market.price;
  if (!isNum(price) || price <= 0 || a.zone.low <= 0 || a.zone.high < a.zone.low) return null;
  if (price < a.zone.low) return null; // đã thủng vùng mua: chờ cấu trúc mới
  const atr = isNum(a.market.atr14) && a.market.atr14 > 0 ? a.market.atr14 : price * 0.02;
  const inZone = price <= a.zone.high * 1.01;
  const entry = inZone ? price : a.zone.high;
  const stop = round(a.zone.low - 0.75 * atr, 0);
  if (stop <= 0 || stop >= entry) return null;
  const risk = entry - stop;
  const target = round(entry + 2.5 * risk, 0);
  const size = computePositionSize({
    nav: a.nav, entry, stop, riskPct: a.riskPct, maxPositionPct: a.maxPositionPct, maxSectorPct: a.maxSectorPct,
    existingTickerValue: a.existingTickerValue, existingSectorValue: a.existingSectorValue,
  });
  const maxQty = size.valid ? size.capped_qty : 0;
  const warnings = [...size.warnings, ...(size.valid ? [] : size.error ? [size.error] : [])];
  if (risk / entry > 0.12) warnings.push("Khoảng cách cắt lỗ > 12% giá vào: rủi ro/lệnh lớn, cân nhắc giảm khối lượng.");
  return {
    action: inZone ? "MUA THĂM DÒ" : "CHỜ MUA",
    strategy: a.strategy,
    zone_low: a.zone.low,
    zone_high: a.zone.high,
    entry: round(entry, 0),
    stop_loss: stop,
    target,
    rr: round((target - entry) / risk),
    max_qty: maxQty,
    first_tranche_qty: floorLot(maxQty * 0.3),
    position_value: maxQty * entry,
    warnings,
  };
}

/** Vùng mua theo hỗ trợ MA gần nhất dưới giá (MA20/MA50/MA200) ± 0,5 ATR. */
export function radarZone(m: MarketData): { low: number; high: number } | null {
  const price = m.price;
  if (!isNum(price)) return null;
  const atr = isNum(m.atr14) && m.atr14 > 0 ? m.atr14 : price * 0.02;
  const supports = [m.ma20, m.ma50, m.ma200].filter(isNum).filter((v) => v <= price * 1.02).sort((a, b) => b - a);
  const s = supports[0];
  if (s === undefined) return null;
  return { low: round(s - 0.5 * atr, 0), high: round(s + 0.5 * atr, 0) };
}

export function faChecksForScreener(r: ScreenerRow): { label: string; value: number | null; rule: string; pass: boolean | null }[] {
  const v = (x: number | null | undefined) => (isNum(x) ? x : null);
  const cmp = (val: number | null, ok: (x: number) => boolean) => (val === null ? null : ok(val));
  if (r.sector_type === "BANK") {
    const pbRef = v(r.pb_5y_avg);
    return [
      { label: "ROE (%)", value: v(r.roe), rule: "≥ 15", pass: cmp(v(r.roe), (x) => x >= 15) },
      { label: "P/B", value: v(r.pb), rule: pbRef !== null ? `≤ 1,1x TB5N (${round(pbRef * 1.1)})` : "≤ 1,1x TB 5 năm", pass: v(r.pb) === null || pbRef === null ? null : r.pb! <= pbRef * 1.1 },
      { label: "Nợ xấu NPL (%)", value: v(r.npl), rule: "< 2", pass: cmp(v(r.npl), (x) => x < 2) },
      { label: "Tăng trưởng LNST (%)", value: v(r.profit_growth), rule: "> 0", pass: cmp(v(r.profit_growth), (x) => x > 0) },
    ];
  }
  const peRef = v(r.pe_5y_avg);
  return [
    { label: "ROE (%)", value: v(r.roe), rule: "≥ 15", pass: cmp(v(r.roe), (x) => x >= 15) },
    { label: "CFO/LNST", value: v(r.cfo_to_profit), rule: "≥ 0,8", pass: cmp(v(r.cfo_to_profit), (x) => x >= 0.8) },
    { label: "Nợ vay/VCSH", value: v(r.debt_to_equity), rule: "< 0,8", pass: cmp(v(r.debt_to_equity), (x) => x < 0.8) },
    { label: "P/E", value: v(r.pe), rule: peRef !== null ? `≤ 1,1x TB5N (${round(peRef * 1.1)})` : "≤ 1,1x TB 5 năm", pass: v(r.pe) === null || peRef === null ? null : r.pe! <= peRef * 1.1 },
  ];
}

export function scoreRadarCandidate(
  row: ScreenerRow,
  market: MarketData | null | undefined,
  ctx: { nav: number; riskPct: number; maxPositionPct: number; maxSectorPct: number },
): RadarPick | null {
  if (!market || !isNum(market.price)) return null;
  const zone = radarZone(market);
  if (!zone) return null;
  const checks = faChecksForScreener(row);
  const faPass = checks.filter((c) => c.pass === true).length;
  const strategy: Strategy = faPass === checks.length ? "LONG_TERM" : "SWING";
  const plan = buildTradePlan({ market, zone, strategy, nav: ctx.nav, riskPct: ctx.riskPct, maxPositionPct: ctx.maxPositionPct, maxSectorPct: ctx.maxSectorPct });
  if (!plan || plan.rr < 2) return null;
  const price = market.price;

  let ta = 0;
  const reasons: string[] = [];
  const longTrendOk = !isNum(market.ma200) || price >= market.ma200;
  if (longTrendOk) {
    ta += 12;
    reasons.push(isNum(market.ma200) ? `Giá trên MA200 (${fmt(market.ma200)}): xu hướng dài hạn còn nguyên.` : "Chưa có MA200.");
  }
  const distToZone = price <= plan.zone_high ? 0 : ((price - plan.zone_high) / plan.zone_high) * 100;
  if (distToZone === 0) {
    ta += 16;
    reasons.push(`Giá đang trong vùng hỗ trợ ${fmt(plan.zone_low)}–${fmt(plan.zone_high)}.`);
  } else if (distToZone <= 6) {
    ta += Math.round(8 * (1 - distToZone / 6));
    reasons.push(`Giá cách vùng mua ${round(distToZone)}% — chờ nhịp hồi về hỗ trợ.`);
  }
  if (isNum(market.rsi14) && market.rsi14 >= 30 && market.rsi14 <= 60) {
    ta += 8;
    reasons.push(`RSI14 ${fmt(market.rsi14)}: chưa quá mua.`);
  }
  ta += 4; // R:R >= 2 đã được bảo đảm bởi plan
  const fa = faPass * 15;
  reasons.unshift(`FA đạt ${faPass}/${checks.length} tiêu chí (${row.sector_type === "BANK" ? "nhóm Ngân hàng" : "nhóm phi tài chính"}).`);

  return {
    ticker: row.ticker, name: row.name, sector_type: row.sector_type, score: Math.min(100, fa + ta),
    fa_checks: checks, fa_pass: faPass, fa_total: checks.length, reasons, plan, price,
  };
}

/** Lọc & xếp hạng Top mã Radar (FA đạt tối thiểu n-1 tiêu chí, giá không gãy MA200, gần vùng mua). */
export function pickRadar(
  rows: ScreenerRow[],
  marketBy: Record<string, MarketData | undefined>,
  ctx: { nav: number; riskPct: number; maxPositionPct: number; maxSectorPct: number },
  limit = 10,
): RadarPick[] {
  const picks: RadarPick[] = [];
  for (const r of rows) {
    const p = scoreRadarCandidate(r, marketBy[r.ticker], ctx);
    if (!p) continue;
    const m = marketBy[r.ticker]!;
    if (p.fa_pass < p.fa_total - 1) continue;
    if (isNum(m.ma200) && m.price! < m.ma200 * 0.97) continue;
    if (m.price! > p.plan.zone_high * 1.06) continue;
    picks.push(p);
  }
  return picks.sort((a, b) => b.score - a.score).slice(0, limit);
}

/* ---------------- Việc cần làm hôm nay ---------------- */

export function buildActionChecklist(input: {
  rows: { position: Position; ev: Evaluation; market?: MarketData; fa?: Fundamentals }[];
  watch: { item: WatchItem; ev: WatchEvaluation; market?: MarketData }[];
  radar?: RadarPick[];
  allocation: AllocationRow[];
  nav: NavSummary;
  config: Pick<AppConfig, "risk_per_trade_pct" | "max_position_pct" | "max_sector_pct">;
  regime: MarketRegime;
}): ActionItem[] {
  const { rows, watch, radar = [], allocation, nav, config, regime } = input;
  const out: ActionItem[] = [];

  // Ưu tiên 1 — xử lý rủi ro (Đỏ)
  for (const r of rows) {
    if (r.ev.status !== "RED" || r.position.asset_type !== "STOCK") continue;
    const price = r.market?.price ?? null;
    const proceeds = price !== null ? price * r.position.qty : null;
    const isSwing = r.position.strategy === "SWING";
    out.push({
      priority: 1,
      label: "BÁN CẮT LỖ",
      ticker: r.position.ticker,
      title: isSwing ? `Cắt lỗ ${r.position.ticker} theo kỷ luật` : `Thoát ${r.position.ticker} — gãy luận điểm tích sản`,
      detail: `${r.ev.reasons[0] ?? r.ev.action} Bán ${r.position.qty.toLocaleString("vi-VN")} cp${price !== null ? ` tại ~${fmt(price)}` : ""}${proceeds !== null ? ` → thu về ${fmtMoney(proceeds)} tiền mặt` : ""}${r.ev.pnl_vnd !== null ? `, ${r.ev.pnl_vnd < 0 ? "lỗ" : "lãi"} ${fmtMoney(Math.abs(r.ev.pnl_vnd))}` : ""}.`,
      price,
      qty: r.position.qty,
      amount: proceeds,
    });
  }

  // Ưu tiên 2 — chốt lời / tái cân bằng
  for (const r of rows) {
    if (r.position.asset_type !== "STOCK" || r.ev.status !== "BLUE") continue;
    const sc = computeTakeProfitScenario(r.position, r.market?.price, r.market?.atr14);
    if (!sc) continue;
    out.push({
      priority: 2, label: "CHỐT LỜI 1 PHẦN", ticker: r.position.ticker, title: `Chốt lời một phần ${r.position.ticker}`,
      detail: `${r.ev.reasons[0] ?? ""} ${sc.text}`.trim(), price: sc.price, qty: sc.sell_qty, amount: sc.proceeds,
    });
  }
  const worst = [...allocation].filter((a) => a.alert).sort((a, b) => Math.abs(b.drift_pct) - Math.abs(a.drift_pct))[0];
  if (worst && nav.nav > 0) {
    const amount = (Math.abs(worst.drift_pct) / 100) * nav.nav;
    const over = worst.drift_pct > 0;
    const addsRisk = !over && worst.key === "STOCK";
    const wait = addsRisk && regime.regime === "DOWNTREND";
    out.push({
      priority: 2, label: "TÁI CÂN BẰNG", ticker: null,
      title: `${worst.label}: ${over ? "vượt" : "thiếu"} ${round(Math.abs(worst.drift_pct))}% so với mục tiêu`,
      detail: wait
        ? `Cần bổ sung khoảng ${fmtMoney(amount)} vào ${worst.label} nhưng thị trường đang Downtrend → chờ thị trường ổn định rồi mới giải ngân.`
        : `${over ? "Giảm" : "Bổ sung"} khoảng ${fmtMoney(amount)} ở nhóm ${worst.label} (từ ${worst.actual_pct}% về mục tiêu ${worst.target_pct}%).`,
      price: null, qty: null, amount,
    });
  }

  // Ưu tiên 3 — cơ hội & ghim hàng
  for (const w of watch) {
    if (w.ev.signal !== "BUY_ZONE" || !w.market) continue;
    const plan = buildTradePlan({
      market: w.market, zone: { low: w.item.buy_zone_low, high: w.item.buy_zone_high }, strategy: w.item.strategy,
      nav: nav.nav, riskPct: config.risk_per_trade_pct, maxPositionPct: config.max_position_pct, maxSectorPct: config.max_sector_pct,
    });
    if (!plan) continue;
    const blocked = regime.regime === "DOWNTREND" && w.item.strategy === "SWING";
    out.push({
      priority: 3, label: blocked ? "CHỜ" : "MUA THĂM DÒ", ticker: w.item.ticker,
      title: blocked ? `${w.item.ticker} chạm vùng mua nhưng Downtrend` : `${w.item.ticker} về vùng mua đẹp`,
      detail: blocked
        ? `Thị trường Downtrend: dừng mở mới lướt sóng. Kế hoạch tham khảo: vùng ${fmt(plan.zone_low)}–${fmt(plan.zone_high)}, stop-loss ${fmt(plan.stop_loss)}, target ${fmt(plan.target)}.`
        : `Vùng mua ${fmt(plan.zone_low)}–${fmt(plan.zone_high)} · Stop-loss ${fmt(plan.stop_loss)} · Target ${fmt(plan.target)} (R:R ${plan.rr}:1). Đợt 1 (30%): ${plan.first_tranche_qty.toLocaleString("vi-VN")} cp ≈ ${fmtMoney(plan.first_tranche_qty * plan.entry)}.`,
      price: plan.entry, qty: blocked ? null : plan.first_tranche_qty, amount: blocked ? null : plan.first_tranche_qty * plan.entry,
    });
  }
  const seenTickers = new Set([
    ...rows.map((r) => r.position.ticker),
    ...watch.map((w) => w.item.ticker),
  ]);
  for (const rp of radar) {
    if (rp.plan.action !== "MUA THĂM DÒ" || seenTickers.has(rp.ticker)) continue;
    const blocked = regime.regime === "DOWNTREND" && rp.plan.strategy === "SWING";
    out.push({
      priority: 3,
      label: blocked ? "CHỜ" : "MUA THĂM DÒ",
      ticker: rp.ticker,
      title: blocked ? `Radar ${rp.ticker} về vùng mua nhưng Downtrend` : `Radar: ${rp.ticker} (${rp.score}đ) về vùng mua đẹp`,
      detail: blocked
        ? `Thị trường Downtrend: dừng mở mới lướt sóng. Vùng mua ${fmt(rp.plan.zone_low)}–${fmt(rp.plan.zone_high)}, SL ${fmt(rp.plan.stop_loss)}, Target ${fmt(rp.plan.target)}.`
        : `Vùng mua ${fmt(rp.plan.zone_low)}–${fmt(rp.plan.zone_high)} · Stop-loss ${fmt(rp.plan.stop_loss)} · Target ${fmt(rp.plan.target)} (R:R ${rp.plan.rr}:1). Đợt 1 (30%): ${rp.plan.first_tranche_qty.toLocaleString("vi-VN")} cp ≈ ${fmtMoney(rp.plan.first_tranche_qty * rp.plan.entry)}.`,
      price: rp.plan.entry,
      qty: blocked ? null : rp.plan.first_tranche_qty,
      amount: blocked ? null : rp.plan.first_tranche_qty * rp.plan.entry,
    });
    seenTickers.add(rp.ticker);
  }
  if (regime.regime === "DOWNTREND") {
    const hold = rows.find((r) => r.position.asset_type === "STOCK" && r.position.strategy === "LONG_TERM" && r.ev.status === "GREEN");
    if (hold) {
      out.push({
        priority: 3, label: "GHIM HÀNG", ticker: hold.position.ticker, title: `Ghim hàng ${hold.position.ticker}`,
        detail: "Thị trường Downtrend nhưng FA vẫn đạt chuẩn và giá trên MA200 — không bán theo nhiễu giá ngắn hạn.", price: null, qty: null, amount: null,
      });
    }
  }
  return out.sort((a, b) => a.priority - b.priority).slice(0, 5);
}

/* ---------------- Bản tin 30 giây ---------------- */

export function buildMorningBrief(input: {
  regime: MarketRegime;
  vnindex?: MarketData | null;
  dxy?: MarketData | null;
  us10y?: MarketData | null;
  usdvnd?: MarketData | null;
  xau?: MarketData | null;
  news: NewsItem[];
  holdings: string[];
}): MorningBrief {
  const { regime, vnindex, dxy, us10y, usdvnd, xau } = input;
  const ch = (m?: MarketData | null) => (m && isNum(m.change_pct) ? m.change_pct : 0);

  const stockTone: Sentiment = regime.regime === "UPTREND" ? "Tích cực" : regime.regime === "DOWNTREND" ? "Tiêu cực" : "Trung tính";
  const stockText = `${regime.label}${isNum(vnindex?.price) ? `, VN-Index ${fmt(vnindex!.price)} (${ch(vnindex) >= 0 ? "+" : ""}${fmt(ch(vnindex))}%)` : ""}${regime.macro_pressure ? "; áp lực vĩ mô cao" : ""}.`;

  let g = 0;
  if (ch(xau) > 0.2) g++;
  if (ch(xau) < -0.2) g--;
  if (ch(dxy) > 0.2) g--;
  if (ch(dxy) < -0.2) g++;
  if (ch(us10y) > 1) g--;
  if (ch(us10y) < -1) g++;
  const goldTone: Sentiment = g > 0 ? "Tích cực" : g < 0 ? "Tiêu cực" : "Trung tính";
  const goldText = `XAU/USD ${isNum(xau?.price) ? fmt(xau!.price) : "Chưa có dữ liệu"} (${ch(xau) >= 0 ? "+" : ""}${fmt(ch(xau))}%), DXY ${isNum(dxy?.price) ? fmt(dxy!.price) : "Chưa có dữ liệu"} (${ch(dxy) >= 0 ? "+" : ""}${fmt(ch(dxy))}%).`;

  let b = 0;
  if (ch(us10y) > 0.5) b--;
  if (ch(us10y) < -0.5) b++;
  if (ch(usdvnd) > 0.3) b--;
  const bondTone: Sentiment = b > 0 ? "Tích cực" : b < 0 ? "Tiêu cực" : "Trung tính";
  const bondText = `US10Y ${isNum(us10y?.price) ? fmt(us10y!.price) + "%" : "Chưa có dữ liệu"} (${ch(us10y) >= 0 ? "+" : ""}${fmt(ch(us10y))}%), USD/VND ${isNum(usdvnd?.price) ? fmt(usdvnd!.price) : "Chưa có dữ liệu"} (${ch(usdvnd) >= 0 ? "+" : ""}${fmt(ch(usdvnd))}%).`;

  const set = new Set(input.holdings);
  const holding_news = input.news
    .filter((n) => n.related_tickers.some((t) => set.has(t)))
    .slice(0, 6)
    .map((n) => ({
      ticker: n.related_tickers.find((t) => set.has(t))!, title: n.title, url: n.url, source: n.source,
      sentiment: classifySentiment(n.title), published_at: n.published_at,
    }));

  return {
    impacts: [
      { asset: "Cổ phiếu", tone: stockTone, text: stockText },
      { asset: "Vàng", tone: goldTone, text: goldText },
      { asset: "Trái phiếu", tone: bondTone, text: bondText },
    ],
    holding_news,
  };
}
