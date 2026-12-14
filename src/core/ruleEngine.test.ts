import { describe, expect, it } from "vitest";
import {
  buildAlerts,
  computeAllocation,
  computeMaxDrawdown,
  computeNav,
  computePnL,
  computePositionSize,
  computeReturnVsTarget,
  evaluatePosition,
  evaluateWatch,
  isMaterialSignal,
  sortByStatus,
} from "./ruleEngine";
import type { Fundamentals, MarketData, Position, WatchItem } from "../types/investment";

const pos = (o: Partial<Position> = {}): Position => ({
  id: "p1", ticker: "AAA", asset_type: "STOCK", strategy: "SWING", exchange: "HOSE", buy_date: "2026-01-01",
  avg_price: 100, qty: 100, stop_loss: 93, target_price: 120, thesis: "", status: "OPEN", ...o,
});
const mkt = (o: Partial<MarketData> = {}): MarketData => ({
  ticker: "AAA", price: 105, change_pct: 1, volume: 1000, avg_vol_20: 1000, ma20: 100, ma50: 98, ma200: 90,
  rsi14: 55, macd: 0.5, atr14: 2, updated_at: "2026-12-14", ...o,
});
const fa = (o: Partial<Fundamentals> = {}): Fundamentals => ({
  ticker: "AAA", period: "2026Q3", cfo: 100, net_profit: 100, cfo_to_profit: 1, roe: 18, debt_to_equity: 0.5,
  pe: 10, pe_5y_avg: 11, pb: 1.5, div_yield: 3, ...o,
});

describe("evaluatePosition — Lướt sóng", () => {
  it("chạm cắt lỗ => RED bắt buộc", () => {
    const e = evaluatePosition(pos(), mkt({ price: 93 }), null);
    expect(e.status).toBe("RED");
    expect(e.reason_codes).toContain("STOP_LOSS_HIT");
    expect(e.action).toMatch(/CẮT LỖ/);
  });
  it("thủng cắt lỗ vẫn RED dù có tín hiệu chốt lời/xanh khác", () => {
    const e = evaluatePosition(pos({ target_price: 50 }), mkt({ price: 90, rsi14: 30 }), null);
    expect(e.status).toBe("RED");
  });
  it("sát stop-loss (<=3%) => ORANGE", () => {
    const e = evaluatePosition(pos(), mkt({ price: 95 }), null);
    expect(e.status).toBe("ORANGE");
    expect(e.reason_codes).toContain("NEAR_STOP");
  });
  it("RSI quá mua => ORANGE", () => {
    const e = evaluatePosition(pos(), mkt({ price: 110, rsi14: 80 }), null);
    expect(e.status).toBe("ORANGE");
  });
  it("đạt giá mục tiêu => BLUE", () => {
    const e = evaluatePosition(pos(), mkt({ price: 121, rsi14: 60 }), null);
    expect(e.status).toBe("BLUE");
  });
  it("khỏe: trên MA20 => GREEN", () => {
    expect(evaluatePosition(pos(), mkt(), null).status).toBe("GREEN");
  });
  it("không stop-loss, lỗ > 7% => RED", () => {
    const e = evaluatePosition(pos({ stop_loss: null }), mkt({ price: 90 }), null);
    expect(e.status).toBe("RED");
  });
  it("RED không bị hạ bởi chốt lời cùng lúc", () => {
    const e = evaluatePosition(pos({ stop_loss: 130, target_price: 110 }), mkt({ price: 120 }), null);
    expect(e.status).toBe("RED");
  });
});

describe("evaluatePosition — Tích sản", () => {
  const lt = (o: Partial<Position> = {}) => pos({ strategy: "LONG_TERM", stop_loss: 70, target_price: 200, ...o });
  it("gãy FA (CFO/LNST < 0.8) => RED", () => {
    const e = evaluatePosition(lt(), mkt(), fa({ cfo_to_profit: 0.5 }));
    expect(e.status).toBe("RED");
    expect(e.reason_codes).toContain("FA_BREAK_CFO");
  });
  it("FA đạt + trên MA200 => GREEN", () => {
    expect(evaluatePosition(lt(), mkt(), fa()).status).toBe("GREEN");
  });
  it("P/E vượt 30% trung bình 5 năm => BLUE", () => {
    expect(evaluatePosition(lt(), mkt(), fa({ pe: 20, pe_5y_avg: 11 })).status).toBe("BLUE");
  });
  it("ROE thấp => ORANGE", () => {
    expect(evaluatePosition(lt(), mkt(), fa({ roe: 9 })).status).toBe("ORANGE");
  });
  it("chạm mức tham chiếu stop-loss dài hạn => KHÔNG đỏ (chỉ cam)", () => {
    expect(evaluatePosition(lt(), mkt({ price: 69 }), fa()).status).toBe("ORANGE");
  });
});

describe("dữ liệu thiếu (null) — không crash, không tính sai", () => {
  it("không có market => GRAY, P&L null", () => {
    const e = evaluatePosition(pos(), undefined, undefined);
    expect(e.status).toBe("GRAY");
    expect(e.pnl_pct).toBeNull();
    expect(e.pnl_vnd).toBeNull();
    expect(e.missing).toContain("price");
  });
  it("price null => GRAY", () => {
    expect(evaluatePosition(pos(), mkt({ price: null }), null).status).toBe("GRAY");
  });
  it("tất cả chỉ báo null nhưng có giá => không crash, không RED giả", () => {
    const m = mkt({ ma20: null, ma50: null, ma200: null, rsi14: null, volume: null, avg_vol_20: null, macd: null, atr14: null });
    const e = evaluatePosition(pos(), m, null);
    expect(e.status).not.toBe("RED");
    expect(e.missing).toEqual(expect.arrayContaining(["rsi14", "ma20"]));
  });
  it("FA toàn null cho Tích sản => không RED giả, ghi nhận thiếu", () => {
    const f = fa({ cfo_to_profit: null, roe: null, debt_to_equity: null, pe: null, pe_5y_avg: null });
    const e = evaluatePosition(pos({ strategy: "LONG_TERM", stop_loss: 70 }), mkt(), f);
    expect(e.status).not.toBe("RED");
    expect(e.missing).toContain("cfo_to_profit");
  });
  it("stop_loss null và target null không crash", () => {
    const e = evaluatePosition(pos({ stop_loss: null, target_price: null }), mkt(), null);
    expect(e.dist_to_stop_pct).toBeNull();
  });
  it("computePnL với giá null", () => {
    expect(computePnL(100, 10, null)).toEqual({ cost: 1000, market_value: null, pnl_vnd: null, pnl_pct: null });
  });
});

describe("vàng/trái phiếu", () => {
  it("vàng thủng giá cắt lỗ => vẫn Nắm giữ (không áp cắt lỗ ngắn hạn)", () => {
    const g = pos({ ticker: "SJC", asset_type: "GOLD", stop_loss: 100 });
    const e = evaluatePosition(g, mkt({ ticker: "SJC", price: 99 }), null);
    expect(e.status).toBe("GREEN");
    expect(e.reason_codes).toContain("HOLD");
  });
  it("trái phiếu có lãi => GREEN", () => {
    const b = pos({ ticker: "FUEVFVND", asset_type: "BOND", stop_loss: null, target_price: null });
    expect(evaluatePosition(b, mkt({ price: 101 }), null).status).toBe("GREEN");
  });
});

describe("watchlist", () => {
  const w: WatchItem = { ticker: "AAA", strategy: "SWING", buy_zone_low: 98, buy_zone_high: 102, notes: "", added_date: "2026-01-01" };
  it("giá trong vùng mua => BUY_ZONE highlight", () => {
    const r = evaluateWatch(w, mkt({ price: 100 }));
    expect(r.signal).toBe("BUY_ZONE");
    expect(r.highlight).toBe(true);
  });
  it("volume >= 1.5x TB20 và giá trên MA20 => BREAKOUT", () => {
    expect(evaluateWatch(w, mkt({ price: 110, volume: 1500 })).signal).toBe("BREAKOUT");
  });
  it("không có dữ liệu => NO_DATA", () => {
    expect(evaluateWatch(w, null).signal).toBe("NO_DATA");
    expect(evaluateWatch(w, mkt({ price: null })).highlight).toBe(false);
  });
});

describe("NAV / allocation / drawdown / return", () => {
  const positions = [pos({ avg_price: 100, qty: 100 }), pos({ id: "g", ticker: "SJC", asset_type: "GOLD", avg_price: 100, qty: 10 })];
  const market = { AAA: mkt({ price: 110 }), SJC: mkt({ ticker: "SJC", price: 120 }) };
  it("computeNav", () => {
    const n = computeNav(positions, market, [], { total_nav: 100_000 });
    expect(n.market_value).toBe(12_200);
    expect(n.cash).toBe(100_000 - 11_000);
    expect(n.nav).toBe(101_200);
    expect(n.total_pnl).toBe(1_200);
  });
  it("computeNav thiếu giá dùng giá vốn", () => {
    const n = computeNav(positions, {}, [], { total_nav: 100_000 });
    expect(n.nav).toBe(100_000);
  });
  it("computeAllocation cảnh báo lệch > 5%", () => {
    const n = computeNav(positions, market, [], { total_nav: 20_000 });
    const rows = computeAllocation(positions, market, n, { target_stock: 50, target_bond: 30, target_gold: 20, drift_threshold_pct: 5 });
    expect(rows.reduce((s, r) => s + r.actual_pct, 0)).toBeGreaterThan(99);
    expect(rows.find((r) => r.key === "GOLD")!.alert).toBe(true);
  });
  it("max drawdown", () => {
    const r = computeMaxDrawdown([{ date: "a", nav: 100 }, { date: "b", nav: 120 }, { date: "c", nav: 90 }, { date: "d", nav: 110 }]);
    expect(r.max_dd_pct).toBe(25);
    expect(r.current_dd_pct).toBeCloseTo(8.33, 1);
  });
  it("max drawdown chuỗi rỗng", () => {
    expect(computeMaxDrawdown([]).max_dd_pct).toBe(0);
  });
  it("return vs target", () => {
    const r = computeReturnVsTarget(11, "2026-01-01", "2027-01-01", 10, 12);
    expect(r.status).toBe("ON_TRACK");
    expect(computeReturnVsTarget(null, "2026-01-01", "2027-01-01", 10, 12).status).toBe("UNKNOWN");
  });
});

describe("computePositionSize", () => {
  const base = { nav: 1_000_000_000, entry: 50_000, stop: 46_000, riskPct: 1, maxPositionPct: 15, maxSectorPct: 30 };
  it("tính khối lượng theo rủi ro 1% NAV", () => {
    const r = computePositionSize(base);
    expect(r.valid).toBe(true);
    expect(r.max_qty).toBe(2500); // 10tr / 4000 = 2500
    expect(r.warnings).toHaveLength(0);
  });
  it("cảnh báo vượt 15%/mã và cắt khối lượng", () => {
    const r = computePositionSize({ ...base, stop: 49_000 }); // 10tr/1000 = 10000 cp = 500tr = 50%
    expect(r.max_qty).toBe(10_000);
    expect(r.capped_qty).toBe(3_000);
    expect(r.warnings.some((w) => w.includes("15%"))).toBe(true);
  });
  it("cảnh báo vượt 30%/ngành khi đã nắm sẵn", () => {
    const r = computePositionSize({ ...base, existingSectorValue: 290_000_000 });
    expect(r.warnings.some((w) => w.includes("30%"))).toBe(true);
    expect(r.capped_qty).toBe(200);
  });
  it("đầu vào không hợp lệ không crash", () => {
    expect(computePositionSize({ ...base, stop: 60_000 }).valid).toBe(false);
    expect(computePositionSize({ ...base, nav: NaN }).valid).toBe(false);
    expect(computePositionSize({ ...base, nav: 0 }).valid).toBe(false);
  });
});

describe("alerts & sort", () => {
  it("RED được ghim đầu", () => {
    const a = evaluatePosition(pos({ ticker: "A" }), mkt({ price: 121 }), null); // BLUE
    const b = evaluatePosition(pos({ ticker: "B" }), mkt({ price: 90 }), null); // RED
    const c = evaluatePosition(pos({ ticker: "C" }), mkt(), null); // GREEN
    expect(sortByStatus([c, a, b]).map((x) => x.ticker)).toEqual(["B", "A", "C"]);
    const alerts = buildAlerts([a, b, c], [{ ticker: "W", signal: "BUY_ZONE", highlight: true, reasons: ["x"] }]);
    expect(alerts[0]!.ticker).toBe("B");
    expect(alerts.map((x) => x.kind)).toContain("WATCH_ZONE");
  });
  it("isMaterialSignal", () => {
    expect(isMaterialSignal("RED")).toBe(true);
    expect(isMaterialSignal("GREEN")).toBe(false);
    expect(isMaterialSignal("BUY_ZONE")).toBe(true);
  });
});
