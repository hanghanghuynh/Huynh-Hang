import type {
  AppConfig,
  Candle,
  Fundamentals,
  MarketData,
  NavPoint,
  NewsItem,
  Position,
  ScreenerRow,
  Transaction,
  WatchItem,
} from "../types/investment";

/**
 * Dữ liệu mẫu (fallback khi chưa cấu hình Google Sheets).
 * Giá/vị thế được hiệu chỉnh theo mặt bằng giá thực tế (snapshot 14/12/2026, đã điều chỉnh cổ tức/tách cổ phiếu)
 * để khi nguồn giá trực tuyến ghi đè, các trạng thái Đỏ/Cam/Xanh dương/Xanh lá/Xám vẫn khớp.
 * Số liệu FA là MINH HOẠ — hãy thay bằng số liệu thật từ báo cáo tài chính.
 */

const pos = (p: Omit<Position, "status">): Position => ({ ...p, status: "OPEN" });

export const mockPortfolio: Position[] = [
  // ---- Lướt sóng ----
  pos({ id: "p01", ticker: "HPG", asset_type: "STOCK", strategy: "SWING", exchange: "HOSE", buy_date: "2026-11-20", avg_price: 22000, qty: 4000, stop_loss: 20500, target_price: 25000, thesis: "Breakout nền tích lũy, kỳ vọng giá thép phục hồi.", }), // ĐỎ
  pos({ id: "p02", ticker: "SSI", asset_type: "STOCK", strategy: "SWING", exchange: "HOSE", buy_date: "2026-11-25", avg_price: 19000, qty: 3000, stop_loss: 17900, target_price: 22000, thesis: "Thanh khoản thị trường cải thiện." }), // CAM
  pos({ id: "p03", ticker: "PVS", asset_type: "STOCK", strategy: "SWING", exchange: "HNX", buy_date: "2026-10-30", avg_price: 21500, qty: 3000, stop_loss: 24000, target_price: 26000, thesis: "Dầu khí hưởng lợi từ đầu tư công, backlog tăng." }), // XANH DƯƠNG
  pos({ id: "p04", ticker: "DGC", asset_type: "STOCK", strategy: "SWING", exchange: "HOSE", buy_date: "2026-12-01", avg_price: 31000, qty: 2000, stop_loss: 29500, target_price: 38000, thesis: "Hoá chất — hồi phục sau nhịp điều chỉnh." }), // XANH LÁ
  pos({ id: "p05", ticker: "SHS", asset_type: "STOCK", strategy: "SWING", exchange: "HNX", buy_date: "2026-12-05", avg_price: 12300, qty: 5000, stop_loss: 11000, target_price: 15000, thesis: "Dòng tiền vào nhóm chứng khoán vừa và nhỏ." }), // XÁM
  pos({ id: "p06", ticker: "BSR", asset_type: "STOCK", strategy: "SWING", exchange: "UPCOM", buy_date: "2026-12-05", avg_price: 22000, qty: 2000, stop_loss: 20000, target_price: 26000, thesis: "Biên lọc dầu cải thiện." }), // XÁM
  // ---- Tích sản dài hạn ----
  pos({ id: "p07", ticker: "FPT", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-07-10", avg_price: 40000, qty: 1500, stop_loss: 36000, target_price: 70000, thesis: "Công nghệ + AI, tăng trưởng LNST 18-20%/năm." }), // XANH LÁ
  pos({ id: "p08", ticker: "VNM", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-08-15", avg_price: 60000, qty: 1500, stop_loss: 50000, target_price: 75000, thesis: "Cổ tức đều, thương hiệu dẫn đầu." }), // ĐỎ (gãy FA)
  pos({ id: "p09", ticker: "MWG", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-09-02", avg_price: 52000, qty: 1500, stop_loss: 45000, target_price: 85000, thesis: "Phục hồi tiêu dùng, Bách Hoá Xanh có lãi." }), // XANH DƯƠNG (P/E cao)
  pos({ id: "p10", ticker: "REE", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-10-12", avg_price: 50000, qty: 1000, stop_loss: 40000, target_price: 65000, thesis: "Năng lượng tái tạo + BĐS cho thuê." }), // CAM (ROE thấp)
  pos({ id: "p11", ticker: "ACV", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "UPCOM", buy_date: "2025-11-20", avg_price: 38000, qty: 800, stop_loss: 30000, target_price: 55000, thesis: "Sân bay Long Thành, hàng không phục hồi." }), // XÁM (thiếu FA)
  pos({ id: "p12", ticker: "VCB", asset_type: "STOCK", strategy: "LONG_TERM", exchange: "HOSE", buy_date: "2025-09-25", avg_price: 55000, qty: 2000, stop_loss: 42000, target_price: 75000, thesis: "Ngân hàng đầu ngành — giá giảm nhưng FA vẫn tốt (cơ hội gom thêm)." }), // KỊCH BẢN GOM
  // ---- Vàng & Trái phiếu ----
  pos({ id: "p13", ticker: "SJC", asset_type: "GOLD", strategy: "LONG_TERM", exchange: "OTHER", buy_date: "2025-09-20", avg_price: 125000000, qty: 2, stop_loss: null, target_price: null, thesis: "Phòng thủ lạm phát & rủi ro địa chính trị (đơn vị: lượng)." }),
  pos({ id: "p14", ticker: "DCBF", asset_type: "BOND", strategy: "LONG_TERM", exchange: "OTHER", buy_date: "2025-08-01", avg_price: 12800, qty: 20000, stop_loss: null, target_price: null, thesis: "Quỹ trái phiếu — dòng tiền ổn định." }),
  pos({ id: "p15", ticker: "TPDN-VHM28", asset_type: "BOND", strategy: "LONG_TERM", exchange: "OTHER", buy_date: "2025-10-01", avg_price: 100000, qty: 1000, stop_loss: null, target_price: null, thesis: "Trái phiếu doanh nghiệp lãi suất cố định 9%/năm." }),
];

const md = (ticker: string, price: number, ma20: number, ma50: number, ma200: number, o: Partial<MarketData> = {}): MarketData => ({
  ticker, price, change_pct: 0, volume: 1_000_000, avg_vol_20: 1_000_000, ma20, ma50, ma200,
  rsi14: 48, macd: 0, atr14: Math.round(price * 0.02), updated_at: "2026-12-14T11:30:00+07:00", ...o,
});

/** Giá fallback — nguồn trực tuyến (VNDirect/Yahoo/CafeF) sẽ ghi đè khi có mạng. */
export const mockMarketData: MarketData[] = [
  md("HPG", 19800, 20173, 20603, 21000, { change_pct: -1.2, rsi14: 38 }),
  md("SSI", 18250, 19035, 19452, 18000, { change_pct: -0.8, rsi14: 41 }),
  md("PVS", 26400, 26990, 29602, 25000, { change_pct: 1.9, rsi14: 52 }),
  md("SHS", 12000, 12590, 12578, 11500, { rsi14: 44 }),
  md("BSR", 20950, 23220, 26293, 21500, { rsi14: 33 }),
  md("DGC", 33650, 32255, 32805, 31000, { change_pct: 0.6, rsi14: 58, volume: 1_700_000 }),
  md("FPT", 47700, 46233, 50830, 44000, { change_pct: 0.9, rsi14: 55 }),
  md("VNM", 54600, 53615, 54458, 56000, { change_pct: -1.1, rsi14: 46 }),
  md("MWG", 70100, 70090, 72712, 62000, { rsi14: 49 }),
  md("REE", 44550, 45393, 45814, 47000, { rsi14: 42 }),
  md("ACV", 35200, 36235, 38784, 40000, { rsi14: null, macd: null, atr14: null }),
  md("VCB", 47800, 49760, 53328, 52000, { change_pct: -0.5, rsi14: 36 }),
  md("MBB", 18300, 18420, 19003, 17500, { change_pct: 0.4, rsi14: 45 }),
  md("GAS", 70200, 70835, 74504, 68000, { rsi14: 40 }),
  md("BID", 24300, 25280, 27027, 25500, { rsi14: 35 }),
  md("CEO", 10300, 10940, 11124, 11000, { rsi14: 34 }),
  // Dữ liệu mẫu bổ sung cho toàn bộ rổ ScreenerPool (fallback khi offline / MOCK)
  md("CTG", 36200, 35900, 34800, 33000, { change_pct: 0.8, rsi14: 51, atr14: 750 }),
  md("TCB", 24100, 23900, 23200, 22000, { change_pct: 0.5, rsi14: 49, atr14: 550 }),
  md("ACB", 25400, 25300, 24900, 23800, { change_pct: 0.4, rsi14: 48, atr14: 480 }),
  md("VPB", 19200, 19500, 19800, 19000, { change_pct: -0.3, rsi14: 44, atr14: 420 }),
  md("STB", 33500, 33200, 32400, 30500, { change_pct: 1.1, rsi14: 54, atr14: 700 }),
  md("HDB", 26800, 26600, 25900, 24200, { change_pct: 0.6, rsi14: 52, atr14: 560 }),
  md("TPB", 16400, 16800, 17100, 17300, { change_pct: -0.6, rsi14: 39, atr14: 380 }),
  md("MSN", 71500, 73000, 75000, 74000, { change_pct: -0.9, rsi14: 41, atr14: 1500 }),
  md("SAB", 56400, 56100, 55800, 55000, { change_pct: 0.2, rsi14: 47, atr14: 1100 }),
  md("PNJ", 96500, 96000, 95200, 92000, { change_pct: 0.5, rsi14: 50, atr14: 1800 }),
  md("GMD", 65200, 64900, 63800, 61000, { change_pct: 0.7, rsi14: 53, atr14: 1300 }),
  md("DPM", 35800, 35500, 34900, 34000, { change_pct: 0.3, rsi14: 48, atr14: 720 }),
  md("DCM", 37400, 37100, 36200, 34500, { change_pct: 0.9, rsi14: 52, atr14: 780 }),
  md("PVT", 28100, 27900, 27300, 26200, { change_pct: 0.6, rsi14: 50, atr14: 580 }),
  md("VHC", 73200, 72800, 71900, 70000, { change_pct: 0.4, rsi14: 49, atr14: 1450 }),
  md("KDH", 33100, 34000, 35200, 34800, { change_pct: -0.7, rsi14: 40, atr14: 700 }),
  md("NLG", 38500, 39200, 40100, 39800, { change_pct: -0.5, rsi14: 42, atr14: 800 }),
  md("VRE", 18400, 18900, 19500, 20200, { change_pct: -0.8, rsi14: 38, atr14: 420 }),
  md("BMP", 124500, 123800, 121000, 114000, { change_pct: 0.8, rsi14: 54, atr14: 2400 }),
  md("NT2", 20400, 20600, 21000, 21800, { change_pct: -0.2, rsi14: 44, atr14: 410 }),
  md("POW", 12300, 12500, 12800, 12600, { change_pct: -0.4, rsi14: 43, atr14: 260 }),
  md("PC1", 24200, 24800, 25500, 26000, { change_pct: -0.5, rsi14: 41, atr14: 520 }),
  md("HAH", 47600, 47200, 45800, 42500, { change_pct: 1.2, rsi14: 55, atr14: 1100 }),
  md("DBC", 27900, 28200, 28600, 27000, { change_pct: -0.1, rsi14: 46, atr14: 640 }),
  md("CTR", 131000, 129500, 126000, 118000, { change_pct: 1.0, rsi14: 53, atr14: 2800 }),
  md("SJC", 135_500_000, 136_000_000, 136_000_000, 130_000_000, { rsi14: 50 }),
  md("DCBF", 13150, 13100, 13050, 12900, { change_pct: 0.02 }),
  md("TPDN-VHM28", 100000, 100000, 100000, 100000, { change_pct: 0 }),
  // Vĩ mô
  md("VNINDEX", 1662.02, 1674, 1710, 1580, { change_pct: -0.35, rsi14: 43 }),
  md("DXY", 105.77, 104.5, 104.0, 103.0, { change_pct: 0.12 }),
  md("US10Y", 4.88, 4.9, 4.8, 4.5, { change_pct: -0.9 }),
  md("USDVND", 26085, 25950, 25900, 25500, { change_pct: 0.2 }),
  md("XAUUSD", 3708.8, 3708, 3600, 3300, { change_pct: -0.4 }),
];

const fa = (ticker: string, o: Partial<Fundamentals> = {}): Fundamentals => ({
  ticker, period: "2026Q3", cfo: null, net_profit: null, cfo_to_profit: null, roe: null, debt_to_equity: null,
  pe: null, pe_5y_avg: null, pb: null, div_yield: null, ...o,
});

export const mockFundamentals: Fundamentals[] = [
  fa("FPT", { cfo: 6200, net_profit: 5900, cfo_to_profit: 1.05, roe: 26, debt_to_equity: 0.6, pe: 19, pe_5y_avg: 17, pb: 4.2, div_yield: 1.7 }),
  fa("VNM", { cfo: 4100, net_profit: 6600, cfo_to_profit: 0.62, roe: 28, debt_to_equity: 0.1, pe: 15, pe_5y_avg: 18, pb: 4.5, div_yield: 5.2 }),
  fa("MWG", { cfo: 6000, net_profit: 5200, cfo_to_profit: 1.15, roe: 18, debt_to_equity: 0.7, pe: 22, pe_5y_avg: 14, pb: 3.4, div_yield: 1.1 }),
  fa("REE", { cfo: 2100, net_profit: 2400, cfo_to_profit: 0.88, roe: 9, debt_to_equity: 0.8, pe: 12, pe_5y_avg: 11, pb: 1.3, div_yield: 3.0 }),
  fa("ACV"), // thiếu toàn bộ => "Chưa có dữ liệu"
  fa("VCB", { cfo: 25000, net_profit: 28000, cfo_to_profit: 0.9, roe: 19.5, debt_to_equity: null, pe: 12, pe_5y_avg: 15, pb: 2.4, div_yield: 0.8 }),
  fa("MBB", { cfo_to_profit: 0.9, roe: 20.5, pe: 7, pe_5y_avg: 7.5, pb: 1.3, div_yield: 2.2 }),
  fa("GAS", { cfo_to_profit: 1.1, roe: 19, debt_to_equity: 0.1, pe: 14, pe_5y_avg: 15, pb: 2.8, div_yield: 4.5 }),
  fa("BID", { cfo_to_profit: 0.9, roe: 17.2, pe: 9, pe_5y_avg: 10, pb: 1.9, div_yield: 1.0 }),
];

export const mockWatchlist: WatchItem[] = [
  { ticker: "MBB", strategy: "SWING", buy_zone_low: 17800, buy_zone_high: 18500, notes: "Chờ nhịp rũ ở vùng hỗ trợ, theo dõi volume.", added_date: "2026-11-28" },
  { ticker: "GAS", strategy: "LONG_TERM", buy_zone_low: 66000, buy_zone_high: 71000, notes: "Cổ tức cao, phòng thủ — gom dần ở vùng chiết khấu.", added_date: "2026-11-10" },
  { ticker: "BID", strategy: "LONG_TERM", buy_zone_low: 22500, buy_zone_high: 23500, notes: "Ngân hàng quốc doanh, chờ về MA200.", added_date: "2026-12-02" },
  { ticker: "CEO", strategy: "SWING", buy_zone_low: 9000, buy_zone_high: 9800, notes: "Chờ tạo đáy rõ ràng.", added_date: "2026-12-08" },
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
];

export const mockTransactions: Transaction[] = [
  { id: "t01", ticker: "HPG", strategy: "SWING", action: "BUY", date: "2026-11-20", price: 22000, qty: 4000, pnl_vnd: null, pnl_pct: null, reason: "Mở vị thế" },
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

/* ---------------- ScreenerPool (rổ Radar) — số liệu FA minh hoạ ---------------- */

const BANKS: [string, string, number, number, number, number, number][] = [
  // ticker, tên, ROE, P/B, P/B TB5N, NPL, tăng trưởng LNST
  ["VCB", "Vietcombank", 19.5, 2.4, 2.9, 1.0, 8],
  ["BID", "BIDV", 17.2, 1.9, 1.9, 1.9, 12],
  ["CTG", "VietinBank", 18.5, 1.4, 1.3, 1.2, 15],
  ["TCB", "Techcombank", 16.8, 1.3, 1.5, 1.2, 10],
  ["MBB", "MB Bank", 20.5, 1.3, 1.3, 1.5, 14],
  ["ACB", "ACB", 22.0, 1.5, 1.7, 0.9, 11],
  ["VPB", "VPBank", 11.0, 1.2, 1.4, 3.5, 25],
  ["STB", "Sacombank", 18.0, 1.5, 1.2, 2.2, 20],
  ["HDB", "HDBank", 21.0, 1.4, 1.6, 1.7, 18],
  ["TPB", "TPBank", 14.5, 1.1, 1.4, 2.0, -5],
];

const CORPS: [string, string, number, number, number, number, number][] = [
  // ticker, tên, ROE, CFO/LNST, Nợ vay/VCSH, P/E, P/E TB5N
  ["FPT", "FPT Corp", 26, 1.05, 0.6, 19, 17],
  ["VNM", "Vinamilk", 28, 0.62, 0.1, 15, 18],
  ["MWG", "Thế Giới Di Động", 18.5, 1.15, 0.7, 17, 16],
  ["HPG", "Hoà Phát", 14, 0.9, 0.5, 13, 12],
  ["GAS", "PV Gas", 19, 1.1, 0.1, 14, 15],
  ["MSN", "Masan", 6, 0.5, 1.4, 40, 30],
  ["SAB", "Sabeco", 17, 1.0, 0.1, 18, 22],
  ["PNJ", "PNJ", 20, 0.7, 0.3, 15, 16],
  ["REE", "REE", 9, 0.88, 0.8, 12, 11],
  ["DGC", "Đức Giang Chemicals", 22, 1.2, 0.1, 11, 12],
  ["GMD", "Gemadept", 16, 0.95, 0.4, 14, 13],
  ["DPM", "Đạm Phú Mỹ", 12, 1.3, 0.1, 13, 12],
  ["DCM", "Đạm Cà Mau", 17, 1.4, 0.2, 11, 10],
  ["PVT", "PV Trans", 16, 1.1, 0.7, 8, 9],
  ["VHC", "Vĩnh Hoàn", 15.5, 0.85, 0.3, 12, 11],
  ["KDH", "Khang Điền", 9, 0.4, 0.7, 20, 22],
  ["NLG", "Nam Long", 10, 0.2, 1.2, 14, 16],
  ["VRE", "Vincom Retail", 12, 1.3, 0.4, 15, 17],
  ["BMP", "Nhựa Bình Minh", 24, 1.0, 0.1, 12, 13],
  ["NT2", "Nhiệt điện Nhơn Trạch 2", 13, 1.5, 0.9, 11, 10],
  ["POW", "PV Power", 5, 1.2, 1.1, 22, 20],
  ["PC1", "PC1 Group", 11, 0.7, 1.3, 14, 13],
  ["HAH", "Hải An", 25, 1.1, 0.5, 7, 8],
  ["DBC", "Dabaco", 15, 0.6, 1.6, 9, 10],
  ["CTR", "Viettel Construction", 28, 1.1, 0.3, 14, 15],
];

export const mockScreener: ScreenerRow[] = [
  ...BANKS.map(([ticker, name, roe, pb, pb_5y_avg, npl, profit_growth]): ScreenerRow => ({
    ticker, name, sector_type: "BANK", roe, cfo_to_profit: null, debt_to_equity: null, pe: null, pe_5y_avg: null,
    pb, pb_5y_avg, npl, profit_growth, updated_at: "2026-12-01",
  })),
  ...CORPS.map(([ticker, name, roe, cfo_to_profit, debt_to_equity, pe, pe_5y_avg]): ScreenerRow => ({
    ticker, name, sector_type: "NON_BANK", roe, cfo_to_profit, debt_to_equity, pe, pe_5y_avg,
    pb: null, pb_5y_avg: null, npl: null, profit_growth: null, updated_at: "2026-12-01",
  })),
];

/** Nến mô phỏng ổn định (seed theo mã) kết thúc ở giá hiện tại — chỉ dùng khi không lấy được nến thật. */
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
    return { time: d, open: r(open), high: r(high), low: r(low), close: r(close), volume: Math.round(800_000 + rnd() * 900_000) };
  });
}
