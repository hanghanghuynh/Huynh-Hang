import { describe, expect, it } from "vitest";
import {
  buildActionChecklist,
  buildMorningBrief,
  buildTradePlan,
  classifySentiment,
  computeAllocation,
  computeAveragingScenario,
  computeMarketRegime,
  computeNav,
  computePositionAdjustment,
  computeSupport,
  computeTakeProfitScenario,
  detectTaSignals,
  evaluateFundamentals,
  evaluatePosition,
  evaluateWatch,
  faChecks,
  hasMaterialNegativeNews,
  pickRadar,
  scoreRadarCandidate,
} from "./ruleEngine";
import type { AppConfig, Candle, Fundamentals, MarketData, NewsItem, Position, ScreenerRow, WatchItem } from "../types/investment";

const pos = (o: Partial<Position> = {}): Position => ({
  id: "p1", ticker: "AAA", asset_type: "STOCK", strategy: "SWING", exchange: "HOSE", buy_date: "2026-01-01",
  avg_price: 100, qty: 1000, stop_loss: 90, target_price: 140, thesis: "", status: "OPEN", ...o,
});
const mkt = (o: Partial<MarketData> = {}): MarketData => ({
  ticker: "AAA", price: 105, change_pct: 1, volume: 1000, avg_vol_20: 1000, ma20: 100, ma50: 98, ma200: 90,
  rsi14: 55, macd: 0.5, atr14: 2, updated_at: "2026-12-14", ...o,
});
const fa = (o: Partial<Fundamentals> = {}): Fundamentals => ({
  ticker: "AAA", period: "2026Q3", cfo: 100, net_profit: 100, cfo_to_profit: 1, roe: 18, debt_to_equity: 0.5,
  pe: 10, pe_5y_avg: 11, pb: 1.5, div_yield: 3, ...o,
});

describe("V2 rule changes — Lướt sóng", () => {
  it("lỗ >= 8% => RED dù chưa thủng stop_loss", () => {
    const e = evaluatePosition(pos({ stop_loss: 50 }), mkt({ price: 91.5 }), null);
    expect(e.status).toBe("RED");
    expect(e.reason_codes).toContain("HARD_STOP_LOSS");
  });
  it("lỗ 7% và chưa thủng stop_loss => KHÔNG đỏ", () => {
    expect(evaluatePosition(pos({ stop_loss: 80 }), mkt({ price: 93 }), null).status).not.toBe("RED");
  });
});

describe("V2 rule changes — Tích sản", () => {
  const lt = (o: Partial<Position> = {}) => pos({ strategy: "LONG_TERM", stop_loss: 80, target_price: 200, ...o });
  it("giá giảm mạnh ngắn hạn nhưng FA đạt chuẩn => không đỏ", () => {
    const e = evaluatePosition(lt(), mkt({ price: 70, ma200: 60 }), fa());
    expect(e.status).not.toBe("RED");
  });
  it("ROE suy giảm mạnh (< 7%) => RED", () => {
    expect(evaluatePosition(lt(), mkt(), fa({ roe: 5 })).reason_codes).toContain("FA_BREAK_ROE");
    expect(evaluatePosition(lt(), mkt(), fa({ roe: 5 })).status).toBe("RED");
  });
  it("nợ tăng đột biến (D/E > 3) => RED", () => {
    expect(evaluatePosition(lt(), mkt(), fa({ debt_to_equity: 3.5 })).status).toBe("RED");
  });
  it("gãy MA200 + tin xấu trọng yếu => RED; không có tin xấu => ORANGE", () => {
    const m = mkt({ price: 85, ma200: 90 });
    expect(evaluatePosition(lt({ stop_loss: 70 }), m, fa(), { hasNegativeNews: true }).status).toBe("RED");
    expect(evaluatePosition(lt({ stop_loss: 70 }), m, fa(), { hasNegativeNews: false }).status).toBe("ORANGE");
  });
});

describe("V2 rule changes — Vàng & Trái phiếu", () => {
  const gold = pos({ ticker: "SJC", asset_type: "GOLD", stop_loss: 100 });
  it("lệch tỷ trọng > 5% => BLUE 'cần tái cân bằng'", () => {
    const e = evaluatePosition(gold, mkt({ price: 50 }), null, { assetDriftPct: 7 });
    expect(e.status).toBe("BLUE");
    expect(e.reason_codes).toContain("REBALANCE");
    expect(e.action).toMatch(/TÁI CÂN BẰNG/);
  });
  it("lệch <= 5% => Nắm giữ, không bao giờ RED dù lỗ nặng", () => {
    const e = evaluatePosition(gold, mkt({ price: 10 }), null, { assetDriftPct: -3 });
    expect(e.status).toBe("GREEN");
    expect(e.reason_codes).toContain("HOLD");
  });
});

describe("Market Regime", () => {
  const vn = (price: number, ma50: number, ma200: number) => mkt({ ticker: "VNINDEX", price, ma50, ma200 });
  it("Uptrend: VN-Index > MA50 > MA200", () => {
    const r = computeMarketRegime({ vnindex: vn(1700, 1650, 1500) });
    expect(r.regime).toBe("UPTREND");
    expect(r.playbook.cash_bond_range[1]).toBeLessThanOrEqual(25);
  });
  it("Sideway: giữa MA50 và MA200", () => {
    expect(computeMarketRegime({ vnindex: vn(1600, 1650, 1500) }).regime).toBe("SIDEWAY");
  });
  it("Downtrend: dưới cả MA50 và MA200 + khuyến nghị tiền mặt 40-50%", () => {
    const r = computeMarketRegime({ vnindex: vn(1400, 1650, 1500) });
    expect(r.regime).toBe("DOWNTREND");
    expect(r.playbook.cash_bond_range).toEqual([40, 50]);
  });
  it("Áp lực vĩ mô cao (DXY & US10Y vượt ngưỡng) kéo Uptrend xuống Downtrend", () => {
    const r = computeMarketRegime({ vnindex: vn(1700, 1650, 1500), dxy: mkt({ price: 107 }), us10y: mkt({ price: 5.2 }) });
    expect(r.macro_pressure).toBe(true);
    expect(r.regime).toBe("DOWNTREND");
  });
  it("Thiếu dữ liệu => UNKNOWN, không crash", () => {
    expect(computeMarketRegime({}).regime).toBe("UNKNOWN");
    expect(computeMarketRegime({ vnindex: mkt({ price: null, ma50: null, ma200: null }) }).regime).toBe("UNKNOWN");
  });
});

describe("Kịch bản chốt lời & gom thêm", () => {
  it("chốt 40% tính đúng tiền thu về, lãi khóa, trailing stop", () => {
    const s = computeTakeProfitScenario(pos({ avg_price: 100, qty: 1000 }), 150, 3)!;
    expect(s.sell_qty).toBe(400);
    expect(s.proceeds).toBe(60000);
    expect(s.locked_profit).toBe(20000);
    expect(s.remaining_qty).toBe(600);
    expect(s.trailing_stop).toBe(144);
    expect(s.text).toMatch(/Trailing Stop/);
  });
  it("không có kịch bản chốt lời khi đang lỗ hoặc thiếu giá", () => {
    expect(computeTakeProfitScenario(pos(), 90, 2)).toBeNull();
    expect(computeTakeProfitScenario(pos(), null, 2)).toBeNull();
  });
  it("gom thêm: hạ giá vốn, tỷ trọng mới dưới trần 15%", () => {
    const s = computeAveragingScenario({ position: { avg_price: 100, qty: 1000 }, price: 80, nav: 1_000_000, maxPositionPct: 15 })!;
    expect(s.add_qty).toBe(300);
    expect(s.new_qty).toBe(1300);
    expect(s.new_avg_price).toBe(95);
    expect(s.new_weight_pct).toBeCloseTo(10.4, 1);
    expect(s.within_cap).toBe(true);
  });
  it("đã chạm trần 15%/mã => không gom thêm", () => {
    const s = computeAveragingScenario({ position: { avg_price: 100, qty: 1000 }, price: 80, nav: 500_000, maxPositionPct: 15 })!;
    expect(s.add_qty).toBe(0);
    expect(s.within_cap).toBe(false);
  });
  it("không gom thêm khi giá chưa thấp hơn giá vốn", () => {
    expect(computeAveragingScenario({ position: { avg_price: 100, qty: 1000 }, price: 110, nav: 1e6, maxPositionPct: 15 })).toBeNull();
  });
});

describe("Điều chỉnh giá vốn", () => {
  it("tách cổ phiếu 2:1 giữ nguyên tổng giá vốn", () => {
    expect(computePositionAdjustment({ avg_price: 100, qty: 1000 }, "SPLIT", 2)).toMatchObject({ qty: 2000, avg_price: 50 });
  });
  it("cổ phiếu thưởng 10%", () => {
    expect(computePositionAdjustment({ avg_price: 100, qty: 1000 }, "STOCK_DIVIDEND", 10)).toMatchObject({ qty: 1100, avg_price: 90.91 });
  });
  it("cổ tức tiền mặt hạ giá vốn; đầu vào xấu trả null", () => {
    expect(computePositionAdjustment({ avg_price: 20000, qty: 500 }, "CASH_DIVIDEND", 1000)).toMatchObject({ qty: 500, avg_price: 19000 });
    expect(computePositionAdjustment({ avg_price: 1000, qty: 500 }, "CASH_DIVIDEND", 2000)).toBeNull();
    expect(computePositionAdjustment({ avg_price: 100, qty: 10 }, "SPLIT", 0)).toBeNull();
  });
});

describe("Tín hiệu TA trên nến", () => {
  const base = (n = 60): Candle[] =>
    Array.from({ length: n }, (_, i) => ({
      time: new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10),
      open: 100, high: 101, low: 99, close: 100, volume: 1000,
    }));
  const withLast = (last: Partial<Candle>): Candle[] => {
    const c = base();
    c[c.length - 1] = { ...c[c.length - 1]!, ...last };
    return c;
  };
  it("dưới 30 nến => không có tín hiệu", () => {
    expect(detectTaSignals(base(20))).toEqual([]);
  });
  it("Breakout kèm volume >= 1,5x => tín hiệu MUA có lý do tiếng Việt", () => {
    const s = detectTaSignals(withLast({ open: 101, high: 106, low: 100.5, close: 105, volume: 2000 }));
    const b = s.find((x) => x.type === "BREAKOUT");
    expect(b?.side).toBe("BUY");
    expect(b?.reason).toMatch(/đỉnh 20 phiên/);
  });
  it("Breakout nhưng volume thấp => không báo", () => {
    expect(detectTaSignals(withLast({ open: 101, high: 106, low: 100.5, close: 105, volume: 1100 })).some((x) => x.type === "BREAKOUT")).toBe(false);
  });
  it("Thủng hỗ trợ kèm volume lớn => BREAKDOWN (SELL)", () => {
    const s = detectTaSignals(withLast({ open: 99, high: 99.5, low: 94, close: 95, volume: 2500 }));
    expect(s.find((x) => x.type === "BREAKDOWN")?.side).toBe("SELL");
  });
  it("Thủng stop-loss kèm volume lớn", () => {
    const c = base();
    c[c.length - 1] = { ...c[c.length - 1]!, open: 99, high: 99.5, low: 97, close: 98, volume: 3000 };
    c[c.length - 2] = { ...c[c.length - 2]!, close: 100 };
    const s = detectTaSignals(c, { stopLoss: 99 });
    expect(s.some((x) => x.type === "BREAKDOWN")).toBe(true);
  });
  it("tối đa 4 tín hiệu và computeSupport trả đáy gần nhất", () => {
    expect(detectTaSignals(withLast({ open: 101, high: 106, low: 100.5, close: 105, volume: 2000 })).length).toBeLessThanOrEqual(4);
    expect(computeSupport(base())).toBe(99);
    expect(computeSupport([])).toBeNull();
  });
});

describe("Trade Plan & Radar", () => {
  const ctx = { nav: 1_000_000_000, riskPct: 1.25, maxPositionPct: 15, maxSectorPct: 30 };
  const bank: ScreenerRow = { ticker: "BNK", sector_type: "BANK", name: "Bank", roe: 18, cfo_to_profit: null, debt_to_equity: null, pe: null, pe_5y_avg: null, pb: 1.2, pb_5y_avg: 1.3, npl: 1.0, profit_growth: 12, updated_at: "" };
  const corp: ScreenerRow = { ticker: "CRP", sector_type: "NON_BANK", name: "Corp", roe: 20, cfo_to_profit: 1.1, debt_to_equity: 0.4, pe: 12, pe_5y_avg: 13, pb: null, pb_5y_avg: null, npl: null, profit_growth: null, updated_at: "" };
  const inZone = mkt({ ticker: "BNK", price: 98.5, ma20: 98, ma50: 95, ma200: 80, atr14: 2, rsi14: 45 });

  it("Trade plan trong vùng mua: MUA THĂM DÒ, R:R >= 2, khối lượng đợt 1 = 30%", () => {
    const p = buildTradePlan({ market: inZone, zone: { low: 97, high: 99 }, strategy: "SWING", ...ctx })!;
    expect(p.action).toBe("MUA THĂM DÒ");
    expect(p.stop_loss).toBeLessThan(p.zone_low);
    expect(p.rr).toBeGreaterThanOrEqual(2);
    expect(p.first_tranche_qty).toBeLessThanOrEqual(Math.floor(p.max_qty * 0.3));
    expect(p.first_tranche_qty % 100).toBe(0);
  });
  it("giá cao hơn vùng mua => CHỜ MUA tại cận trên vùng; thủng vùng => null", () => {
    const wait = buildTradePlan({ market: mkt({ price: 110 }), zone: { low: 97, high: 99 }, strategy: "SWING", ...ctx })!;
    expect(wait.action).toBe("CHỜ MUA");
    expect(wait.entry).toBe(99);
    expect(buildTradePlan({ market: mkt({ price: 90 }), zone: { low: 97, high: 99 }, strategy: "SWING", ...ctx })).toBeNull();
  });
  it("chấm điểm Ngân hàng theo bộ tiêu chí riêng (ROE/PB/NPL/tăng trưởng)", () => {
    const p = scoreRadarCandidate(bank, inZone, ctx)!;
    expect(p.fa_total).toBe(4);
    expect(p.fa_pass).toBe(4);
    expect(p.fa_checks.map((c) => c.label).join()).toMatch(/NPL/);
    expect(p.plan.strategy).toBe("LONG_TERM");
    expect(p.score).toBeGreaterThan(60);
  });
  it("Phi tài chính dùng CFO/LNST, Nợ vay/VCSH", () => {
    const p = scoreRadarCandidate(corp, { ...inZone, ticker: "CRP" }, ctx)!;
    expect(p.fa_checks.map((c) => c.label).join()).toMatch(/CFO\/LNST/);
  });
  it("pickRadar loại mã FA yếu, mã gãy MA200 và sắp theo điểm", () => {
    const weak: ScreenerRow = { ...corp, ticker: "WK", roe: 5, cfo_to_profit: 0.3, debt_to_equity: 2 };
    const broken = mkt({ ticker: "BRK", price: 70, ma20: 98, ma50: 95, ma200: 90 });
    const rows = [bank, corp, weak, { ...bank, ticker: "BRK" }];
    const marketBy = { BNK: inZone, CRP: { ...inZone, ticker: "CRP" }, WK: { ...inZone, ticker: "WK" }, BRK: broken };
    const picks = pickRadar(rows, marketBy, ctx, 10);
    expect(picks.map((p) => p.ticker)).not.toContain("WK");
    expect(picks.map((p) => p.ticker)).not.toContain("BRK");
    expect(picks.length).toBe(2);
    expect(picks[0]!.score).toBeGreaterThanOrEqual(picks[1]!.score);
  });
  it("thiếu giá/MA => bỏ qua an toàn", () => {
    expect(scoreRadarCandidate(bank, null, ctx)).toBeNull();
    expect(scoreRadarCandidate(bank, mkt({ price: null }), ctx)).toBeNull();
    expect(scoreRadarCandidate(bank, mkt({ ma20: null, ma50: null, ma200: null }), ctx)).toBeNull();
  });
});

describe("Action Checklist", () => {
  const cfg = { risk_per_trade_pct: 1.25, max_position_pct: 15, max_sector_pct: 30 } as Pick<AppConfig, "risk_per_trade_pct" | "max_position_pct" | "max_sector_pct">;
  const nav = computeNav([], {}, [], { total_nav: 1_000_000_000 });
  const regimeOf = (price: number) => computeMarketRegime({ vnindex: mkt({ price, ma50: 1650, ma200: 1500 }) });
  const redRow = () => {
    const p = pos({ ticker: "HPG" });
    const m = mkt({ ticker: "HPG", price: 85 });
    return { position: p, ev: evaluatePosition(p, m, null), market: m };
  };
  const wItem: WatchItem = { ticker: "VCB", strategy: "SWING", buy_zone_low: 97, buy_zone_high: 99, notes: "", added_date: "" };
  const wMkt = mkt({ ticker: "VCB", price: 98 });
  const watch = [{ item: wItem, ev: evaluateWatch(wItem, wMkt), market: wMkt }];

  it("Ưu tiên 1: mã Lướt sóng chạm cắt lỗ => BÁN CẮT LỖ kèm số cổ phiếu & tiền thu về", () => {
    const items = buildActionChecklist({ rows: [redRow()], watch: [], allocation: [], nav, config: cfg, regime: regimeOf(1700) });
    expect(items[0]).toMatchObject({ priority: 1, label: "BÁN CẮT LỖ", ticker: "HPG", qty: 1000 });
    expect(items[0]!.amount).toBe(85_000);
    expect(items[0]!.detail).toMatch(/thu về/);
  });
  it("Ưu tiên 3: Watchlist chạm vùng mua => MUA THĂM DÒ với mốc giá & khối lượng đợt 1", () => {
    const items = buildActionChecklist({ rows: [], watch, allocation: [], nav, config: cfg, regime: regimeOf(1700) });
    expect(items[0]!.label).toBe("MUA THĂM DÒ");
    expect(items[0]!.qty).toBeGreaterThan(0);
    expect(items[0]!.detail).toMatch(/Stop-loss/);
  });
  it("Downtrend: mã lướt sóng chạm vùng mua => CHỜ (không mở mới)", () => {
    const items = buildActionChecklist({ rows: [], watch, allocation: [], nav, config: cfg, regime: regimeOf(1400) });
    expect(items[0]!.label).toBe("CHỜ");
  });
  it("Tái cân bằng: tính số tiền; Downtrend + thiếu cổ phiếu => nhắc chờ thị trường ổn định", () => {
    const allocation = [{ key: "STOCK" as const, label: "Cổ phiếu", value: 0, actual_pct: 30, target_pct: 50, drift_pct: -20, alert: true }];
    const down = buildActionChecklist({ rows: [], watch: [], allocation, nav, config: cfg, regime: regimeOf(1400) });
    expect(down[0]!.label).toBe("TÁI CÂN BẰNG");
    expect(down[0]!.amount).toBe(200_000_000);
    expect(down[0]!.detail).toMatch(/chờ thị trường ổn định/);
    const up = buildActionChecklist({ rows: [], watch: [], allocation, nav, config: cfg, regime: regimeOf(1700) });
    expect(up[0]!.detail).not.toMatch(/chờ thị trường ổn định/);
  });
  it("tối đa 5 việc và sắp theo ưu tiên", () => {
    const rows = Array.from({ length: 7 }, () => redRow());
    const items = buildActionChecklist({ rows, watch, allocation: [], nav, config: cfg, regime: regimeOf(1700) });
    expect(items.length).toBe(5);
    expect(items.every((i, idx) => idx === 0 || items[idx - 1]!.priority <= i.priority)).toBe(true);
  });
  it("Ưu tiên 3: Radar vừa về vùng mua đẹp cũng lên Action Checklist (không trùng Watchlist)", () => {
    const bank: ScreenerRow = { ticker: "ACB", sector_type: "BANK", name: "ACB", roe: 22, cfo_to_profit: null, debt_to_equity: null, pe: null, pe_5y_avg: null, pb: 1.5, pb_5y_avg: 1.7, npl: 0.9, profit_growth: 11, updated_at: "" };
    const acbMkt = mkt({ ticker: "ACB", price: 25400, ma20: 25300, ma50: 24900, ma200: 23800, atr14: 480, rsi14: 48 });
    const radar = pickRadar([bank], { ACB: acbMkt }, { nav: nav.nav, riskPct: cfg.risk_per_trade_pct, maxPositionPct: cfg.max_position_pct, maxSectorPct: cfg.max_sector_pct }, 5);
    const items = buildActionChecklist({ rows: [], watch: [], radar, allocation: [], nav, config: cfg, regime: regimeOf(1700) });
    expect(items.some((x) => x.ticker === "ACB" && x.label === "MUA THĂM DÒ")).toBe(true);
  });
});

describe("Tin tức & bản tin", () => {
  it("sentiment tiếng Việt", () => {
    expect(classifySentiment("Doanh nghiệp ký hợp đồng kỷ lục, lợi nhuận tăng")).toBe("Tích cực");
    expect(classifySentiment("Công ty bị xử phạt vì vi phạm công bố thông tin")).toBe("Tiêu cực");
    expect(classifySentiment("Họp đại hội cổ đông thường niên")).toBe("Trung tính");
  });
  const news = (title: string, tickers: string[], iso = new Date().toISOString()): NewsItem => ({ published_at: iso, source: "CafeF", title, related_tickers: tickers, url: "https://x/" + title, category: "Doanh nghiệp" });
  it("hasMaterialNegativeNews chỉ xét tin trong 7 ngày", () => {
    const now = Date.parse("2026-12-14T00:00:00Z");
    expect(hasMaterialNegativeNews([news("AAA bị xử phạt", ["AAA"], "2026-12-12T00:00:00Z")], "AAA", now)).toBe(true);
    expect(hasMaterialNegativeNews([news("AAA bị xử phạt", ["AAA"], "2026-11-01T00:00:00Z")], "AAA", now)).toBe(false);
    expect(hasMaterialNegativeNews([news("AAA tăng trưởng", ["AAA"])], "AAA", Date.now())).toBe(false);
  });
  it("bản tin: tác động 3 lớp tài sản + tin liên quan mã đang nắm giữ", () => {
    const regime = computeMarketRegime({ vnindex: mkt({ price: 1700, ma50: 1650, ma200: 1500 }) });
    const b = buildMorningBrief({
      regime, vnindex: mkt({ price: 1700, change_pct: 0.5 }), dxy: mkt({ price: 104, change_pct: -0.5 }),
      us10y: mkt({ price: 4.2, change_pct: -1.5 }), usdvnd: mkt({ price: 25000, change_pct: 0 }), xau: mkt({ price: 2700, change_pct: 0.6 }),
      news: [news("AAA trúng thầu dự án", ["AAA"]), news("Tin khác", ["ZZZ"])], holdings: ["AAA"],
    });
    expect(b.impacts.map((i) => i.asset)).toEqual(["Cổ phiếu", "Vàng", "Trái phiếu"]);
    expect(b.impacts[0]!.tone).toBe("Tích cực");
    expect(b.impacts[1]!.tone).toBe("Tích cực");
    expect(b.impacts[2]!.tone).toBe("Tích cực");
    expect(b.holding_news).toHaveLength(1);
    expect(b.holding_news[0]).toMatchObject({ ticker: "AAA", sentiment: "Tích cực" });
  });
});

describe("computeAllocation + REBALANCE context", () => {
  it("tỷ trọng vàng lệch > 5% sinh drift để truyền vào evaluatePosition", () => {
    const positions = [pos({ ticker: "SJC", asset_type: "GOLD", avg_price: 100, qty: 100 })];
    const marketBy = { SJC: mkt({ ticker: "SJC", price: 100 }) };
    const n = computeNav(positions, marketBy, [], { total_nav: 100_000 });
    const rows = computeAllocation(positions, marketBy, n, { target_stock: 50, target_bond: 40, target_gold: 10, drift_threshold_pct: 5 });
    const gold = rows.find((r) => r.key === "GOLD")!;
    expect(gold.drift_pct).toBe(0);
    const e = evaluatePosition(positions[0]!, marketBy.SJC, null, { assetDriftPct: 9 });
    expect(e.status).toBe("BLUE");
  });
});

describe("Đánh giá FA (evaluateFundamentals & faChecks)", () => {
  it("thiếu FA => recommendation 'Thiếu dữ liệu FA', score 0", () => {
    const r = evaluateFundamentals(null);
    expect(r.recommendation).toBe("Thiếu dữ liệu FA");
    expect(r.score).toBe(0);
  });
  it("FA khỏe + định giá rẻ => Tích sản tốt", () => {
    const r = evaluateFundamentals(fa({ roe: 24, cfo_to_profit: 1.1, debt_to_equity: 0.5, pe: 10, pe_5y_avg: 15 }));
    expect(r.valuation).toBe("Rẻ");
    expect(r.recommendation).toBe("Tích sản tốt");
    expect(r.score).toBe(100);
  });
  it("định giá đắt (P/E > 1.3x TB5N) => Cảnh báo định giá cao", () => {
    const r = evaluateFundamentals(fa({ roe: 20, cfo_to_profit: 1.0, debt_to_equity: 0.6, pe: 22, pe_5y_avg: 14 }));
    expect(r.valuation).toBe("Đắt");
    expect(r.recommendation).toBe("Cảnh báo định giá cao");
  });
  it("gãy dòng tiền (CFO/LNST < 0.8) => Gãy FA cần hạ tỷ trọng", () => {
    const r = evaluateFundamentals(fa({ roe: 18, cfo_to_profit: 0.5, debt_to_equity: 0.5 }));
    expect(r.recommendation).toBe("Gãy FA cần hạ tỷ trọng");
  });
  it("ngân hàng dùng NPL thay Nợ/VCSH trong faChecks và evaluateFundamentals", () => {
    const bankFa = fa({ roe: 17.5, cfo_to_profit: 1.2, debt_to_equity: 9.5, npl: 0.71, pe: 9.6, pe_5y_avg: 14.3 });
    const checks = faChecks(bankFa, true);
    expect(checks.some((c) => c.key === "npl" && c.pass === true)).toBe(true);
    const r = evaluateFundamentals(bankFa, true);
    expect(r.is_bank).toBe(true);
    expect(r.recommendation).toBe("Tích sản tốt");
  });
});
