/**
 * Google Apps Script — Khởi tạo nhanh 8 tab chuẩn cho ứng dụng Quản trị Danh mục Đầu tư V2.
 *
 * Cách dùng (chỉ làm 1 lần, mất 30 giây):
 * 1. Mở file Google Sheets của bạn → menu "Tiện ích mở rộng" (Extensions) → "Apps Script".
 * 2. Xoá hết mã mặc định, dán toàn bộ nội dung file này vào → bấm Lưu (Ctrl+S).
 * 3. Chọn hàm `initPortfolioSheets` ở thanh công cụ → bấm "Chạy" (Run) → Cấp quyền.
 * 4. Xong! Cả 8 tab sẽ được tạo sẵn tiêu đề cột chuẩn + cấu hình mặc định + 35 mã ScreenerPool.
 * (Các tab đã tồn tại sẽ KHÔNG bị ghi đè dữ liệu cũ.)
 */
function initPortfolioSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var tabs = {
    Portfolio: [
      ["id", "ticker", "asset_type", "strategy", "exchange", "buy_date", "avg_price", "qty", "stop_loss", "target_price", "thesis", "status"]
    ],
    Watchlist: [
      ["ticker", "strategy", "buy_zone_low", "buy_zone_high", "notes", "added_date"]
    ],
    MarketData: [
      ["ticker", "price", "change_pct", "volume", "avg_vol_20", "ma20", "ma50", "ma200", "rsi14", "macd", "atr14", "updated_at"]
    ],
    Fundamentals: [
      ["ticker", "period", "cfo", "net_profit", "cfo_to_profit", "roe", "debt_to_equity", "pe", "pe_5y_avg", "pb", "div_yield", "npl", "updated_at"]
    ],
    News_Macro: [
      ["published_at", "source", "title", "related_tickers", "url", "category"]
    ],
    Transactions: [
      ["id", "ticker", "strategy", "action", "date", "price", "qty", "pnl_vnd", "pnl_pct", "reason"]
    ],
    Config_AICache: [
      ["key", "value", "", "ticker", "signal_hash", "ai_response_json", "created_at"],
      ["total_nav", 500000000, "", "", "", "", ""],
      ["start_date", Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyy-MM-dd"), "", "", "", "", ""],
      ["target_stock", 50, "", "", "", "", ""],
      ["target_bond", 35, "", "", "", "", ""],
      ["target_gold", 15, "", "", "", "", ""],
      ["risk_per_trade_pct", 1.25, "", "", "", "", ""],
      ["max_position_pct", 15, "", "", "", "", ""],
      ["max_sector_pct", 30, "", "", "", "", ""],
      ["drift_threshold_pct", 5, "", "", "", "", ""],
      ["target_return_low", 10, "", "", "", "", ""],
      ["target_return_high", 12, "", "", "", "", ""]
    ],
    ScreenerPool: [
      ["ticker", "sector_type", "name", "roe", "cfo_to_profit", "debt_to_equity", "pe", "pe_5y_avg", "pb", "pb_5y_avg", "npl", "profit_growth", "updated_at"],
      ["VCB", "BANK", "Vietcombank", 19.5, "", "", "", "", 2.4, 2.9, 1.0, 8, "2026-12-01"],
      ["BID", "BANK", "BIDV", 17.2, "", "", "", "", 1.9, 1.9, 1.9, 12, "2026-12-01"],
      ["CTG", "BANK", "VietinBank", 18.5, "", "", "", "", 1.4, 1.3, 1.2, 15, "2026-12-01"],
      ["TCB", "BANK", "Techcombank", 16.8, "", "", "", "", 1.3, 1.5, 1.2, 10, "2026-12-01"],
      ["MBB", "BANK", "MB Bank", 20.5, "", "", "", "", 1.3, 1.3, 1.5, 14, "2026-12-01"],
      ["ACB", "BANK", "ACB", 22.0, "", "", "", "", 1.5, 1.7, 0.9, 11, "2026-12-01"],
      ["VPB", "BANK", "VPBank", 11.0, "", "", "", "", 1.2, 1.4, 3.5, 25, "2026-12-01"],
      ["STB", "BANK", "Sacombank", 18.0, "", "", "", "", 1.5, 1.2, 2.2, 20, "2026-12-01"],
      ["HDB", "BANK", "HDBank", 21.0, "", "", "", "", 1.4, 1.6, 1.7, 18, "2026-12-01"],
      ["TPB", "BANK", "TPBank", 14.5, "", "", "", "", 1.1, 1.4, 2.0, -5, "2026-12-01"],
      ["FPT", "NON_BANK", "FPT Corp", 26, 1.05, 0.6, 19, 17, "", "", "", "", "2026-12-01"],
      ["VNM", "NON_BANK", "Vinamilk", 28, 0.62, 0.1, 15, 18, "", "", "", "", "2026-12-01"],
      ["MWG", "NON_BANK", "Thế Giới Di Động", 18.5, 1.15, 0.7, 17, 16, "", "", "", "", "2026-12-01"],
      ["HPG", "NON_BANK", "Hoà Phát", 14, 0.9, 0.5, 13, 12, "", "", "", "", "2026-12-01"],
      ["GAS", "NON_BANK", "PV Gas", 19, 1.1, 0.1, 14, 15, "", "", "", "", "2026-12-01"],
      ["MSN", "NON_BANK", "Masan", 6, 0.5, 1.4, 40, 30, "", "", "", "", "2026-12-01"],
      ["SAB", "NON_BANK", "Sabeco", 17, 1.0, 0.1, 18, 22, "", "", "", "", "2026-12-01"],
      ["PNJ", "NON_BANK", "PNJ", 20, 0.7, 0.3, 15, 16, "", "", "", "", "2026-12-01"],
      ["REE", "NON_BANK", "REE", 9, 0.88, 0.8, 12, 11, "", "", "", "", "2026-12-01"],
      ["DGC", "NON_BANK", "Đức Giang Chemicals", 22, 1.2, 0.1, 11, 12, "", "", "", "", "2026-12-01"],
      ["GMD", "NON_BANK", "Gemadept", 16, 0.95, 0.4, 14, 13, "", "", "", "", "2026-12-01"],
      ["DPM", "NON_BANK", "Đạm Phú Mỹ", 12, 1.3, 0.1, 13, 12, "", "", "", "", "2026-12-01"],
      ["DCM", "NON_BANK", "Đạm Cà Mau", 17, 1.4, 0.2, 11, 10, "", "", "", "", "2026-12-01"],
      ["PVT", "NON_BANK", "PV Trans", 16, 1.1, 0.7, 8, 9, "", "", "", "", "2026-12-01"],
      ["VHC", "NON_BANK", "Vĩnh Hoàn", 15.5, 0.85, 0.3, 12, 11, "", "", "", "", "2026-12-01"],
      ["KDH", "NON_BANK", "Khang Điền", 9, 0.4, 0.7, 20, 22, "", "", "", "", "2026-12-01"],
      ["NLG", "NON_BANK", "Nam Long", 10, 0.2, 1.2, 14, 16, "", "", "", "", "2026-12-01"],
      ["VRE", "NON_BANK", "Vincom Retail", 12, 1.3, 0.4, 15, 17, "", "", "", "", "2026-12-01"],
      ["BMP", "NON_BANK", "Nhựa Bình Minh", 24, 1.0, 0.1, 12, 13, "", "", "", "", "2026-12-01"],
      ["NT2", "NON_BANK", "Nhiệt điện Nhơn Trạch 2", 13, 1.5, 0.9, 11, 10, "", "", "", "", "2026-12-01"],
      ["POW", "NON_BANK", "PV Power", 5, 1.2, 1.1, 22, 20, "", "", "", "", "2026-12-01"],
      ["PC1", "NON_BANK", "PC1 Group", 11, 0.7, 1.3, 14, 13, "", "", "", "", "2026-12-01"],
      ["HAH", "NON_BANK", "Hải An", 25, 1.1, 0.5, 7, 8, "", "", "", "", "2026-12-01"],
      ["DBC", "NON_BANK", "Dabaco", 15, 0.6, 1.6, 9, 10, "", "", "", "", "2026-12-01"],
      ["CTR", "NON_BANK", "Viettel Construction", 28, 1.1, 0.3, 14, 15, "", "", "", "", "2026-12-01"]
    ]
  };

  Object.keys(tabs).forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    var rows = tabs[name];
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      sheet.getRange(1, 1, 1, rows[0].length).setFontWeight("bold");
      sheet.setFrozenRows(1);
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      sheet.getRange(1, 1, 1, rows[0].length).setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
  });

  SpreadsheetApp.getUi().alert("✅ Đã khởi tạo xong 8 tab cho ứng dụng Quản trị Danh mục Đầu tư V2!");
}
