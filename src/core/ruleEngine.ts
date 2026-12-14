/**
 * Rule Engine — logic định lượng thuần (pure functions, không side-effect, không I/O).
 * Mọi phép tính tài chính của ứng dụng nằm ở đây. AI KHÔNG được tính toán hay ghi đè kết quả.
 */
import type {
  AlertItem,
  AllocationRow,
  AppConfig,
  Evaluation,
  Fundamentals,
  MarketData,
  NavPoint,
  Position,
  PositionSizeResult,
  StatusColor,
  Transaction,
  WatchEvaluation,
  WatchItem,
} from "../types/investment";

/** Ngưỡng định lượng (có thể chỉnh tại một nơi). */
export const THRESHOLDS = {
  swingHardStopPct: -7, // không có stop_loss => lỗ <= -7% vẫn RED
  nearStopPct: 3, // cách stop-loss <= 3% => ORANGE
  rsiOverbought: 75,
  ltMinCfoToProfit: 0.8, // CFO/LNST < 0.8 => gãy FA => RED
  ltMinRoe: 10,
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

export function evaluatePosition(
  position: Position,
  market: MarketData | null | undefined,
  fundamentals: Fundamentals | null | undefined,
): Evaluation {
  const price = market && isNum(market.price) ? market.price : null;
  const { cost, market_value, pnl_vnd, pnl_pct } = computePnL(position.avg_price, position.qty, price);
  const missing: string[] = [];
  const acc: Acc = { status: "GRAY", codes: [], reasons: [], actions: [] };

  const sl = isNum(position.stop_loss) ? position.stop_loss : null;
  const tp = isNum(position.target_price) ? position.target_price : null;
  const dist = price !== null && sl !== null && price > 0 ? round(((price - sl) / price) * 100) : null;

  if (price === null) {
    missing.push("price");
    acc.codes.push("NO_PRICE");
    acc.reasons.push("Chưa có dữ liệu giá thị trường.");
    return finalize(position, acc, { cost, market_value, pnl_vnd, pnl_pct, dist, missing });
  }

  // ---- 1) Quy tắc cắt lỗ (áp dụng mọi chiến lược/tài sản) — bất biến ----
  if (sl !== null && price <= sl) {
    raise(
      acc,
      "RED",
      "STOP_LOSS_HIT",
      `Giá ${fmt(price)} đã chạm/thủng mức cắt lỗ ${fmt(sl)}.`,
      `CẮT LỖ KHẨN CẤP: bán toàn bộ ${fmt(position.qty)} ${position.ticker} theo kỷ luật stop-loss ${fmt(sl)}.`,
    );
  } else if (sl === null) {
    missing.push("stop_loss");
    if (position.asset_type === "STOCK" && pnl_pct !== null && pnl_pct <= THRESHOLDS.swingHardStopPct && position.strategy === "SWING") {
      raise(
        acc,
        "RED",
        "HARD_STOP_NO_SL",
        `Chưa đặt stop-loss và lỗ ${fmt(pnl_pct)}% (ngưỡng ${THRESHOLDS.swingHardStopPct}%).`,
        `CẮT LỖ: lỗ vượt ${Math.abs(THRESHOLDS.swingHardStopPct)}% khi chưa có stop-loss — bán và đặt kỷ luật stop-loss cho lần sau.`,
      );
    }
  } else if (dist !== null && dist <= THRESHOLDS.nearStopPct) {
    raise(
      acc,
      "ORANGE",
      "NEAR_STOP",
      `Giá cách stop-loss chỉ ${fmt(dist)}%.`,
      `Chuẩn bị sẵn lệnh bán nếu giá chạm ${fmt(sl)}; không nới stop-loss.`,
    );
  }

  // ---- 2) Quy tắc theo loại tài sản/chiến lược ----
  if (position.asset_type === "STOCK") {
    if (position.strategy === "SWING") evalSwing(position, market!, price, acc, missing);
    else evalLongTerm(position, market!, fundamentals ?? null, price, acc, missing);
  }

  // ---- 3) Chốt lời (mọi loại tài sản) ----
  if (tp !== null && price >= tp) {
    raise(acc, "BLUE", "TARGET_HIT", `Giá ${fmt(price)} đạt mục tiêu ${fmt(tp)}.`, "Cân nhắc chốt lời một phần/toàn bộ hoặc nâng stop-loss lên vùng hòa vốn.");
  } else if (tp === null && pnl_pct !== null && pnl_pct >= THRESHOLDS.takeProfitPct) {
    raise(acc, "BLUE", "PROFIT_ZONE", `Lãi ${fmt(pnl_pct)}% (≥ ${THRESHOLDS.takeProfitPct}%) và chưa đặt giá mục tiêu.`, "Cân nhắc chốt lời một phần và đặt giá mục tiêu/trailing stop.");
  }

  // ---- 4) Trạng thái xanh lá nếu không có cảnh báo và đang có lãi/ổn định ----
  if (acc.status === "GRAY") {
    if (position.asset_type === "STOCK") {
      const healthy =
        position.strategy === "SWING"
          ? isNum(market!.ma20) && price > market!.ma20 && (pnl_pct ?? 0) >= 0
          : isNum(market!.ma200) && price > market!.ma200 && fundamentalsPass(fundamentals ?? null);
      if (healthy) raise(acc, "GREEN", "HEALTHY", position.strategy === "SWING" ? "Giá nằm trên MA20, xu hướng ngắn hạn tốt." : "FA đạt chuẩn và giá trên MA200.", "Tiếp tục nắm giữ theo kế hoạch.");
    } else if (pnl_pct !== null && pnl_pct >= 0) {
      raise(acc, "GREEN", "HEALTHY", "Vị thế có lãi, chưa chạm ngưỡng cảnh báo.", "Tiếp tục nắm giữ theo kế hoạch.");
    }
  }

  return finalize(position, acc, { cost, market_value, pnl_vnd, pnl_pct, dist, missing });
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

function evalLongTerm(position: Position, m: MarketData, f: Fundamentals | null, price: number, acc: Acc, missing: string[]): void {
  if (!f) {
    missing.push("fundamentals");
    acc.codes.push("NO_FA");
    acc.reasons.push("Chưa có dữ liệu cơ bản (FA).");
  } else {
    // Gãy FA: dòng tiền kinh doanh không đủ hỗ trợ lợi nhuận
    if (isNum(f.cfo_to_profit)) {
      if (f.cfo_to_profit < THRESHOLDS.ltMinCfoToProfit) {
        raise(
          acc,
          "RED",
          "FA_BREAK_CFO",
          `Gãy FA: CFO/LNST = ${fmt(f.cfo_to_profit)} < ${THRESHOLDS.ltMinCfoToProfit} (chất lượng lợi nhuận kém).`,
          `RÀ SOÁT & GIẢM TỶ TRỌNG: luận điểm tích sản của ${position.ticker} bị phá vỡ; thực thi kế hoạch thoát theo kỷ luật.`,
        );
      }
    } else missing.push("cfo_to_profit");

    if (isNum(f.roe) && f.roe < THRESHOLDS.ltMinRoe) {
      raise(acc, "ORANGE", "LOW_ROE", `ROE ${fmt(f.roe)}% < ${THRESHOLDS.ltMinRoe}%.`, "Xem lại luận điểm đầu tư dài hạn.");
    } else if (!isNum(f.roe)) missing.push("roe");

    if (isNum(f.debt_to_equity) && f.debt_to_equity > THRESHOLDS.ltMaxDebtToEquity) {
      raise(acc, "ORANGE", "HIGH_LEVERAGE", `Nợ/Vốn chủ ${fmt(f.debt_to_equity)} > ${THRESHOLDS.ltMaxDebtToEquity}.`, "Theo dõi rủi ro đòn bẩy tài chính.");
    } else if (!isNum(f.debt_to_equity)) missing.push("debt_to_equity");

    if (isNum(f.pe) && isNum(f.pe_5y_avg) && f.pe_5y_avg > 0 && f.pe > f.pe_5y_avg * THRESHOLDS.ltExpensivePeRatio) {
      raise(acc, "BLUE", "PE_EXPENSIVE", `P/E ${fmt(f.pe)} cao hơn ${Math.round((THRESHOLDS.ltExpensivePeRatio - 1) * 100)}% so với trung bình 5 năm (${fmt(f.pe_5y_avg)}).`, "Cân nhắc tái cân bằng/chốt bớt phần định giá cao.");
    }
  }
  if (isNum(m.ma200) && price < m.ma200 && acc.status !== "RED") {
    raise(acc, "ORANGE", "BELOW_MA200", "Giá nằm dưới MA200 (xu hướng dài hạn suy yếu).", "Xem lại luận điểm; không mua thêm cho đến khi lấy lại MA200.");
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

export function faChecks(f: Fundamentals | null | undefined): Check[] {
  const v = (x: number | null | undefined) => (isNum(x) ? x : null);
  const cfo = v(f?.cfo_to_profit);
  const roe = v(f?.roe);
  const de = v(f?.debt_to_equity);
  const pe = v(f?.pe);
  const peAvg = v(f?.pe_5y_avg);
  return [
    { key: "cfo_to_profit", label: "CFO/LNST", value: cfo, rule: `≥ ${THRESHOLDS.ltMinCfoToProfit}`, pass: cfo === null ? null : cfo >= THRESHOLDS.ltMinCfoToProfit },
    { key: "roe", label: "ROE (%)", value: roe, rule: `≥ ${THRESHOLDS.ltMinRoe}`, pass: roe === null ? null : roe >= THRESHOLDS.ltMinRoe },
    { key: "debt_to_equity", label: "Nợ/Vốn chủ", value: de, rule: `≤ ${THRESHOLDS.ltMaxDebtToEquity}`, pass: de === null ? null : de <= THRESHOLDS.ltMaxDebtToEquity },
    { key: "pe", label: "P/E", value: pe, rule: `≤ ${THRESHOLDS.ltExpensivePeRatio}x TB 5 năm${peAvg !== null ? ` (${round(peAvg * THRESHOLDS.ltExpensivePeRatio)})` : ""}`, pass: pe === null || peAvg === null ? null : pe <= peAvg * THRESHOLDS.ltExpensivePeRatio },
    { key: "pb", label: "P/B", value: v(f?.pb), rule: "tham khảo", pass: null },
    { key: "div_yield", label: "Cổ tức (%)", value: v(f?.div_yield), rule: "tham khảo", pass: null },
  ];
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