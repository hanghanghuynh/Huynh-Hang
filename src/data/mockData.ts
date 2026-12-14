import type {
  AppConfig,
  Candle,
  Fundamentals,
  MarketData,
  NavPoint,
  NewsItem,
  Position,
  Transaction,
  WatchItem,
} from "../types/investment";

/** Dữ liệu mẫu (giá/số liệu minh hoạ, KHÔNG phải dữ liệu thị trường thật). */

export const mockPortfolio: Position[] = [
  // ---- Lướt sóng ----
  { id: "p01", ticker: "HPG", asset_type: "STOCK", strategy: "SWING", exchange: "HOSE", buy_date: "2026-11-20", avg_price: 27500, qty: 4000, stop_loss: 26000, target_price: 31000, thesis: "Breakout nền tích lũy, kỳ vọng giá thép phục hồi.", status: "OPEN" },
  { id: "p02", ticker: "SSI", asset_type: "STOCK", strategy: "SWING", exchange: "HOSE", buy_date: "2026-11-25", avg_price: 33000, qty: 2000, stop_loss: 31500, target_price: 38000, thesis: "Thanh khoản thị trường cải thiện.", status: "OPEN" },
  { id: "p03", ticker: "PVS", asset_type: "STOCK", strategy: "SWING", exchange: "HNX", buy_date: "2026-10-30", avg_price: 38000, qty: 2000, stop_loss: 35500, target_price: 43000, thesis: "Dầu khí hưởng lợi từ đầu tư công, backlog tăng.", status: "OPEN" },
  { id: "p04", ticker: "SHS", asset_type: "STOCK", strategy: "SWING", exchange: "HNX", buy_date: "2026-12-01", avg_price: 17000, qty: 5000, stop_loss: 15800, target_price: 21000, thesis: "Dòng tiền vào nhóm chứng khoán vừa và nhỏ.", status: "OPEN" },
  { id: "p05", ticker: "BSR", asset_type: "STOCK", strategy: "SWING", exchange: "UPCOM", buy_date: "2026-12-05", avg_price: 23000, qty: 2000, stop_loss: 21500, target_price: 28000, thesis: "Biên lọc dầu cải thiện.", status: "OPEN" },
  // ---- Tích sản dài hạn ----
  { id: "p06", ticker: "FPT", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-07-10", avg_price: 98000, qty: 1500, stop_loss: 85000, target_price: 160000, thesis: "Công nghệ + AI, tăng trưởng LNST 18-20%/năm.", status: "OPEN" },
  { id: "p07", ticker: "VNM", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-08-15", avg_price: 66000, qty: 1500, stop_loss: 56000, target_price: 85000, thesis: "Cổ tức đều, thương hiệu dẫn đầu.", status: "OPEN" },
  { id: "p08", ticker: "MWG", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-09-02", avg_price: 52000, qty: 1500, stop_loss: 45000, target_price: 75000, thesis: "Phục hồi tiêu dùng, Bách Hoá Xanh có lãi.", status: "OPEN" },
  { id: "p09", ticker: "REE", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-10-12", avg_price: 62000, qty: 1000, stop_loss: 54000, target_price: 80000, thesis: "Năng lượng tái tạo + BĐS cho thuê.", status: "OPEN" },
  { id: "p10", ticker: "ACV", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "UPCOM", buy_date: "2025-11-20", avg_price: 85000, qty: 800, stop_loss: 72000, target_price: 120000, thesis: "Sân bay Long Thành, hàng không phục hồi.", status: "OPEN" },
  // ---- Vàng & Trái phiếu ----
  { id: "p11", ticker: "SJC", asset_type: "GOLD", strategy: "LONG_TERM", exchange: "OTHER", buy_date: "2025-09-20", avg_price: 146000000, qty: 2, stop_loss: 138000000, target_price: 175000000, thesis: "Phòng thủ lạm phát & rủi ro địa chính trị (đơn vị: lượng).", status: "OPEN" },
  { id: "p12", ticker: "DCBF", asset_type: "BOND", strategy: "LONG_TERM", exchange: "OTHER", buy_date: "2025-08-01", avg_price: 12800, qty: 20000, stop_loss: null, target_price: null, thesis: "Quỹ trái phiếu — dòng tiền ổn định.", status: "OPEN" },
  { id: "p13", ticker: "TPDN-VHM28", asset_type: "BOND", strategy: "LONG_TERM", exchange: "OTHER", buy_date: "2025-10-01", avg_price: 100000, qty: 1000, stop_loss: null, target_price: null, thesis: "Trái phiếu doanh nghiệp lãi suất cố định 9%/năm.", status: "OPEN" },
];

const md = (ticker: string, o: Partial<MarketData>): MarketData => ({
  ticker, price: null, change_pct: null, volume: null, avg_vol_20: null, ma20: null, ma50: null, ma200: null,
  rsi14: null, macd: null, atr14: null, updated_at: "2026-12-14T11:30:00+07:00", ...o,
});

export const mockMarketData: MarketData[] = [
  md("HPG", { price: 25800, change_pct: -2.4, volume: 32_000_000, avg_vol_20: 24_000_000, ma20: 27200, ma50: 27000, ma200: 26500, rsi14: 34, macd: -0.6, atr14: 780 }), // RED
  md("SSI", { price: 32000, change_pct: -0.8, volume: 18_000_000, avg_vol_20: 17_000_000, ma20: 32800, ma50: 32000, ma200: 30000, rsi14: 42, macd: -0.2, atr14: 900 }), // ORANGE (sát SL)
  md("PVS", { price: 44000, change_pct: 1.9, volume: 4_200_000, avg_vol_20: 3_000_000, ma20: 40500, ma50: 39000, ma200: 36500, rsi14: 68, macd: 1.1, atr14: 1100 }), // BLUE
  md("SHS", { price: 18200, change_pct: 1.1, volume: 15_000_000, avg_vol_20: 12_000_000, ma20: 17500, ma50: 16800, ma200: 15000, rsi14: 58, macd: 0.3, atr14: 500 }), // GREEN
  md("BSR", { price: 23100, change_pct: 0.2, volume: 2_000_000, avg_vol_20: 2_100_000, ma20: 23500, ma50: 23000, ma200: 21500, rsi14: 49, macd: 0, atr14: 600 }), // GRAY
  md("FPT", { price: 118000, change_pct: 0.9, volume: 3_000_000, avg_vol_20: 2_800_000, ma20: 115000, ma50: 112000, ma200: 105000, rsi14: 61, macd: 0.8, atr14: 2300 }), // GREEN
  md("VNM", { price: 61000, change_pct: -1.2, volume: 3_500_000, avg_vol_20: 2_500_000, ma20: 63000, ma50: 64000, ma200: 66000, rsi14: 38, macd: -0.9, atr14: 1300 }), // RED (gãy FA)
  md("MWG", { price: 63000, change_pct: 0.5, volume: 4_000_000, avg_vol_20: 3_800_000, ma20: 62000, ma50: 60000, ma200: 55000, rsi14: 63, macd: 0.7, atr14: 1500 }), // BLUE (PE cao)
  md("REE", { price: 66000, change_pct: 0.3, volume: 1_200_000, avg_vol_20: 1_100_000, ma20: 65000, ma50: 64000, ma200: 62000, rsi14: 55, macd: 0.2, atr14: 1200 }), // ORANGE (ROE thấp)
  md("ACV", { price: 88000, change_pct: 0.0, volume: 200_000, avg_vol_20: 250_000, ma20: null, ma50: null, ma200: null, rsi14: null, macd: null, atr14: null }), // GRAY (thiếu FA/TA)
  md("SJC", { price: 152_000_000, change_pct: 0.4 }),
  md("DCBF", { price: 13150, change_pct: 0.02 }),
  md("TPDN-VHM28", { price: 100000, change_pct: 0 }),
  // Watchlist
  md("VCB", { price: 90500, change_pct: -0.5, volume: 2_800_000, avg_vol_20: 2_600_000, ma20: 92000, ma50: 93500, ma200: 91000, rsi14: 41, macd: -0.4, atr14: 1500 }), // BUY_ZONE
  md("MBB", { price: 24800, change_pct: 2.5, volume: 36_000_000, avg_vol_20: 18_000_000, ma20: 23800, ma50: 23500, ma200: 22000, rsi14: 66, macd: 0.5, atr14: 500 }), // BREAKOUT
  md("DGC", { price: 112000, change_pct: 0.4, volume: 1_500_000, avg_vol_20: 1_600_000, ma20: 110000, ma50: 108000, ma200: 115000, rsi14: 52, macd: 0.1, atr14: 2900 }),
  // Vĩ mô
  md("VNINDEX", { price: 1685.2, change_pct: -0.35 }),
  md("DXY", { price: 104.2, change_pct: 0.12 }),
  md("US10Y", { price: 4.31, change_pct: 0.02 }),
  md("USDVND", { price: 25_480, change_pct: 0.05 }),
  md("XAUUSD", { price: 2_745, change_pct: 0.3 }),
];

const fa = (ticker: string, o: Partial<Fundamentals>): Fundamentals => ({
  ticker, period: "2026Q3", cfo: null, net_profit: null, cfo_to_profit: null, roe: null, debt_to_equity: null,
  pe: null, pe_5y_avg: null, pb: null, div_yield: null, ...o,
});

export const mockFundamentals: Fundamentals[] = [
  fa("FPT", { cfo: 6200, net_profit: 5900, cfo_to_profit: 1.05, roe: 26, debt_to_equity: 0.9, pe: 22, pe_5y_avg: 19, pb: 5.2, div_yield: 1.7 }),
  fa("VNM", { cfo: 4100, net_profit: 6600, cfo_to_profit: 0.62, roe: 28, debt_to_equity: 0.4, pe: 16, pe_5y_avg: 18, pb: 4.5, div_yield: 5.2 }),
  fa("MWG", { cfo: 6000, net_profit: 5200, cfo_to_profit: 1.15, roe: 18, debt_to_equity: 1.3, pe: 22, pe_5y_avg: 14, pb: 3.4, div_yield: 1.1 }),
  fa("REE", { cfo: 2100, net_profit: 2400, cfo_to_profit: 0.88, roe: 9, debt_to_equity: 0.8, pe: 12, pe_5y_avg: 11, pb: 1.3, div_yield: 3.0 }),
  fa("ACV", { period: "2026Q3" }), // thiếu toàn bộ => "Chưa có dữ liệu"
  fa("VCB", { cfo: 25000, net_profit: 33000, cfo_to_profit: 0.76, roe: 19, debt_to_equity: 11, pe: 14, pe_5y_avg: 15, pb: 2.6, div_yield: 0.8 }),
  fa("MBB", { cfo: 18000, net_profit: 21000, cfo_to_profit: 0.86, roe: 21, debt_to_equity: 8, pe: 7, pe_5y_avg: 7.5, pb: 1.5, div_yield: 2.2 }),
];

export const mockWatchlist: WatchItem[] = [
  { ticker: "VCB", strategy: "LONG_TERM", buy_zone_low: 88000, buy_zone_high: 92000, notes: "Ngân hàng đầu ngành, chờ về vùng hỗ trợ MA200.", added_date: "2026-11-10" },
  { ticker: "MBB", strategy: "SWING", buy_zone_low: 22000, buy_zone_high: 23500, notes: "Theo dõi breakout nền giá, volume lớn.", added_date: "2026-11-28" },
  { ticker: "DGC", strategy: "LONG_TERM", buy_zone_low: 100000, buy_zone_high: 105000, notes: "Hoá chất, chờ điều chỉnh về vùng mua.", added_date: "2026-12-02" },
  { ticker: "CEO", strategy: "SWING", buy_zone_low: 18000, buy_zone_high: 19500, notes: "Chưa có dữ liệu giá trong MarketData (ví dụ thiếu dữ liệu).", added_date: "2026-12-08" },
];

export const mockNews: NewsItem[] = [
  { published_at: "2026-12-14T09:10:00+07:00", source: "CafeF", title: "HPG: Giá thép xây dựng giảm tuần thứ 3 liên tiếp, áp lực lên biên lợi nhuận", related_tickers: ["HPG"], url: "https://example.com/hpg-thep", category: "Doanh nghiệp" },
  { published_at: "2026-12-14T08:30:00+07:00", source: "VnEconomy", title: "VNM: Doanh thu nội địa quý 3 giảm nhẹ, dòng tiền kinh doanh suy giảm", related_tickers: ["VNM"], url: "https://example.com/vnm-q3", category: "Doanh nghiệp" },
  { published_at: "2026-12-13T16:00:00+07:00", source: "Vietstock", title: "PVS ký hợp đồng dịch vụ kỹ thuật dầu khí mới trị giá hơn 100 triệu USD", related_tickers: ["PVS"], url: "https://example.com/pvs-hd", category: "Doanh nghiệp" },
  { published_at: "2026-12-13T10:00:00+07:00", source: "CafeF", title: "MWG đặt kế hoạch mở rộng chuỗi Bách Hoá Xanh năm 2027", related_tickers: ["MWG"], url: "https://example.com/mwg-bhx", category: "Doanh nghiệp" },
  { published_at: "2026-12-12T15:30:00+07:00", source: "Vietstock", title: "MBB: Tín dụng tăng trưởng tốt, nợ xấu kiểm soát", related_tickers: ["MBB"], url: "https://example.com/mbb", category: "Doanh nghiệp" },
  { published_at: "2026-12-12T09:00:00+07:00", source: "Reuters", title: "Fed giữ nguyên lãi suất, USD đi ngang, vàng thế giới tăng nhẹ", related_tickers: ["SJC"], url: "https://example.com/fed", category: "Vĩ mô" },
  { published_at: "2026-12-11T14:00:00+07:00", source: "SSC", title: "UBCK đẩy mạnh nâng hạng thị trường, thanh khoản cải thiện", related_tickers: ["SSI", "SHS", "VCB"], url: "https://example.com/nang-hang", category: "Thị trường" },
  { published_at: "2026-12-10T11:00:00+07:00", source: "VnEconomy", title: "FPT trúng thầu dự án chuyển đổi số tại Nhật Bản", related_tickers: ["FPT"], url: "https://example.com/fpt-jp", category: "Doanh nghiệp" },
  { published_at: "2026-12-09T09:00:00+07:00", source: "Tin chung", title: "Tin không liên quan mã đang theo dõi (sẽ bị lọc)", related_tickers: ["XYZ"], url: "https://example.com/xyz", category: "Khác" },
];

export const mockTransactions: Transaction[] = [
  { id: "t01", ticker: "HPG", strategy: "SWING", action: "BUY", date: "2026-11-20", price: 27500, qty: 4000, pnl_vnd: null, pnl_pct: null, reason: "Mở vị thế" },
  { id: "t02", ticker: "VND", strategy: "SWING", action: "SELL", date: "2026-11-12", price: 21500, qty: 5000, pnl_vnd: 7_500_000, pnl_pct: 7.5, reason: "Chốt lời đạt mục tiêu" },
  { id: "t03", ticker: "DIG", strategy: "SWING", action: "SELL", date: "2026-10-22", price: 17800, qty: 3000, pnl_vnd: -4_200_000, pnl_pct: -7.3, reason: "Cắt lỗ theo kỷ luật" },
  { id: "t04", ticker: "GMD", strategy: "SWING", action: "SELL", date: "2026-09-18", price: 71000, qty: 1000, pnl_vnd: 6_000_000, pnl_pct: 9.2, reason: "Chốt lời một phần" },
];

export const mockConfig: AppConfig = {
  total_nav: 2_000_000_000,
  start_date: "2025-07-01",
  target_stock: 50,
  target_bond: 35,
  target_gold: 15,
  risk_per_trade_pct: 1.25,
  max_position_pct: 15,
  max_sector_pct: 30,
  drift_threshold_pct: 5,
  target_return_low: 10,
  target_return_high: 12,
  nav_history: buildMockNavHistory(),
};

function buildMockNavHistory(): NavPoint[] {
  const out: NavPoint[] = [];
  const end = Date.parse("2026-12-13");
  for (let i = 150; i >= 1; i--) {
    const idx = 150 - i;
    const nav = 2_000_000_000 * (1 + 0.0004 * idx + 0.025 * Math.sin(idx / 11) - (idx > 110 && idx < 125 ? 0.03 : 0));
    out.push({ date: new Date(end - (i - 1) * 86_400_000).toISOString().slice(0, 10), nav: Math.round(nav) });
  }
  return out;
}

/** Nến mô phỏng ổn định (seed theo mã) kết thúc ở giá hiện tại — chỉ dùng ở MOCK_MODE. */
export function mockCandles(ticker: string, lastPrice: number, n = 90): Candle[] {
  let seed = 0;
  for (const c of ticker) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const closes: number[] = [lastPrice];
  for (let i = 1; i < n; i++) closes.unshift(closes[0]! / (1 + (rnd() - 0.48) * 0.025));
  const end = Date.parse("2026-12-14");
  return closes.map((close, i) => {
    const open = i === 0 ? close : closes[i - 1]! * (1 + (rnd() - 0.5) * 0.006);
    const high = Math.max(open, close) * (1 + rnd() * 0.01);
    const low = Math.min(open, close) * (1 - rnd() * 0.01);
    const d = new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    const r = (v: number) => Math.round(v * 100) / 100;
    return { time: d, open: r(open), high: r(high), low: r(low), close: r(close) };
  });
}
