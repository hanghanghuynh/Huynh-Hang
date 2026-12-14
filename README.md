# Hệ thống Quản trị & Phân tích Danh mục Đầu tư Cá nhân

Web app **Mobile-first / PWA** (React + Vite + TypeScript + Tailwind) chạy trên **Netlify Functions**, dùng **Google Sheets** làm database và **Gemini Pro** làm lớp diễn giải bổ trợ. Nguyên tắc: *Deterministic-first, AI-assisted, Human-in-the-loop* (không có chức năng đặt lệnh tự động).

## Cấu trúc thư mục

```
├── netlify.toml                  # build, redirects /api/*, security headers
├── .env.example                  # toàn bộ biến môi trường
├── index.html · vite.config.ts · tailwind.config.js · tsconfig.json
├── public/                       # manifest.webmanifest, sw.js (PWA), icon.svg
├── scripts/hash-pin.mjs          # tạo APP_PIN_HASH
├── netlify/functions/
│   ├── auth.ts                   # đăng nhập PIN → JWT 12h trong HTTP-only cookie
│   ├── sheets.ts                 # CRUD Google Sheets (zod validate) / Mock
│   ├── ai-analyze.ts             # Gemini Pro + Cost Guard + cache 24h + guardrails
│   ├── ai-analyze.test.ts
│   └── _lib/ common.ts · schemas.ts (zod) · store.ts (Mock + Google Sheets)
└── src/
    ├── types/investment.ts       # schema dùng chung FE/BE
    ├── core/ruleEngine.ts        # TOÀN BỘ logic định lượng (pure functions)
    ├── core/ruleEngine.test.ts   # Vitest
    ├── data/mockData.ts · sectors.ts
    ├── api/client.ts · lib/ (format, model) · hooks/useAppData.ts
    └── components/               # Dashboard, PortfolioTab, WatchlistTab, MarketTab,
                                  # EvidenceCard, CandleChart, PositionSizer, LoginScreen...
```

## 1) Chạy thử ngay (MOCK_MODE, không cần Google/Gemini)

```bash
npm install
npm run test            # unit test Rule Engine + guardrails AI
npm run dev             # http://localhost:5173  (tự phục vụ /api/* bằng chính các Netlify Functions)
```

- Không có file `.env` thì tự chạy `MOCK_MODE=true`. **PIN mặc định: `1234`.**
- Dữ liệu mẫu (HOSE/HNX/UPCoM, vàng SJC, quỹ/trái phiếu) có đủ trạng thái Đỏ/Cam/Xanh dương/Xanh lá/Xám; dữ liệu nằm trong bộ nhớ và mất khi restart.
- Muốn chạy đúng như Netlify: `npm run dev:netlify` (dùng `npx netlify-cli dev`, cổng 8888).

## 2) Tạo Google Sheet (7 tab, hàng 1 = tiêu đề, dữ liệu từ hàng 2)

Tạo spreadsheet mới và thêm **đúng tên 7 tab** dưới đây. Dán tiêu đề vào hàng 1 (mỗi ô một cột). **Định dạng các cột ngày là "Văn bản thuần (Plain text)"** để tránh bị đổi sang serial date.

| Tab | Cột (A → ...) |
|---|---|
| `Portfolio` | id, ticker, asset_type, strategy, exchange, buy_date, avg_price, qty, stop_loss, target_price, thesis, status |
| `Watchlist` | ticker, strategy, buy_zone_low, buy_zone_high, notes, added_date |
| `MarketData` | ticker, price, change_pct, volume, avg_vol_20, ma20, ma50, ma200, rsi14, macd, atr14, updated_at |
| `Fundamentals` | ticker, period, cfo, net_profit, cfo_to_profit, roe, debt_to_equity, pe, pe_5y_avg, pb, div_yield |
| `News_Macro` | published_at, source, title, related_tickers (cách nhau dấu phẩy), url, category |
| `Transactions` | id, ticker, strategy, action, date, price, qty, pnl_vnd, pnl_pct, reason |
| `Config_AICache` | **A1:B1** = `key`, `value` · **D1:G1** = `ticker`, `signal_hash`, `ai_response_json`, `created_at` (cột C để trống) |

Giá trị hợp lệ: `asset_type` = STOCK/GOLD/BOND · `strategy` = SWING/LONG_TERM · `exchange` = HOSE/HNX/UPCOM/OTHER · `status` = OPEN/CLOSED · `action` = BUY/SELL.

**`Config_AICache` (cột A:B)** — thêm các dòng key/value (thiếu key nào app dùng mặc định):

| key | ví dụ | ý nghĩa |
|---|---|---|
| `total_nav` | 2000000000 | **Vốn nạp ròng** (tiền mặt = vốn − giá vốn đang nắm + lãi lỗ đã chốt; NAV = tiền mặt + giá trị thị trường) |
| `start_date` | 2025-07-01 | Ngày bắt đầu (tính lợi suất quy năm) |
| `target_stock` / `target_bond` / `target_gold` | 50 / 35 / 15 | Tỷ trọng mục tiêu (%) – "bond" gồm cả tiền mặt |
| `risk_per_trade_pct` | 1.25 | Rủi ro mỗi lệnh (% NAV) |
| `max_position_pct` / `max_sector_pct` | 15 / 30 | Trần tỷ trọng mã / ngành |
| `drift_threshold_pct` | 5 | Cảnh báo lệch tỷ trọng |
| `target_return_low` / `target_return_high` | 10 / 12 | Mục tiêu lợi suất %/năm |
| `nav_history` | *(app tự ghi)* | JSON ảnh chụp NAV hằng ngày để tính Max Drawdown |

**Dữ liệu thị trường** (`MarketData`, `Fundamentals`, `News_Macro`) do bạn cập nhật (nhập tay, Apps Script, hoặc nguồn dữ liệu riêng) — app chỉ đọc. Ô thiếu để trống (= `null`, app hiển thị "Chưa có dữ liệu" và không tính sai). Các hàng vĩ mô trong `MarketData` dùng ticker: `VNINDEX, DXY, US10Y, USDVND, XAUUSD, SJC`. Giá vàng/trái phiếu của vị thế lấy từ `MarketData` theo `ticker` của vị thế (vd `SJC`, `DCBF`).

Biểu đồ nến (tuỳ chọn): đặt `CANDLES_API_URL` (chứa `{ticker}`) trả về `[{time,open,high,low,close}]`; nếu không có, thẻ phân tích hiển thị thanh vị trí giá so với cắt lỗ/mục tiêu.

## 3) Cấp quyền Service Account

1. Google Cloud Console → tạo project → bật **Google Sheets API**.
2. *IAM & Admin → Service Accounts* → tạo tài khoản → *Keys → Add key → JSON*.
3. Mở Google Sheet → **Share** → dán `client_email` của service account → quyền **Editor**.
4. Lấy `GOOGLE_SHEET_ID` từ URL (`/d/<ID>/edit`).

## 4) Cấu hình Netlify

1. Push repo lên GitHub → Netlify *Add new site → Import from Git* (build: `npm run build`, publish: `dist`, đã khai báo trong `netlify.toml`).
2. *Site settings → Environment variables* thêm (xem `.env.example`):
   `MOCK_MODE=false`, `APP_PIN_HASH` (tạo bằng `npm run hash-pin -- <PIN>`), `APP_SESSION_SECRET`, `GOOGLE_SHEET_ID`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY` (dán nguyên `private_key`, giữ các `\n`), `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định `gemini-2.5-pro`), `AI_AUTO_ENABLED`, `AI_MAX_CALLS_PER_HOUR`.
3. Deploy. **Không biến nào dùng tiền tố `VITE_`**; mọi kết nối ngoài đi qua Netlify Functions.

> Lưu ý: Netlify Function mặc định timeout ~10 giây (có thể nâng trong gói trả phí). Gemini Pro đôi khi chậm — nếu gặp lỗi timeout, thử lại (kết quả thành công được cache 24h) hoặc nâng timeout/đổi `GEMINI_MODEL`.

## Bảo mật & kiểm soát rủi ro

- Đăng nhập PIN (so sánh SHA-256 hằng thời gian, khoá 15 phút sau 5 lần sai theo instance) → JWT HS256 12 giờ trong cookie `HttpOnly; SameSite=Strict; Secure`. Mọi function dữ liệu đều yêu cầu session.
- Mọi dữ liệu ghi vào Sheets được validate bằng `zod`; ghi ở chế độ `RAW` (không thực thi công thức).
- **Định lượng 100% bằng code** trong `src/core/ruleEngine.ts` (P&L, NAV, tỷ trọng, Max Drawdown, Position Sizing, trạng thái màu, ngưỡng FA/TA, lãi/lỗ khi đóng lệnh).
- **AI chỉ diễn giải**: `systemInstruction` cấm ghi đè trạng thái `RED`/cấm bịa dữ liệu; code kiểm soát thêm (`enforceGuardrails`): nếu `RED` mà AI khuyên giữ lệnh/gồng lỗ → bị thay bằng hành động của Rule Engine; trường `null` luôn được ghi "Chưa có dữ liệu"; luôn gắn dòng miễn trừ.
- **Cost Guard**: Gemini chỉ được gọi khi (a) bấm **"Phân tích chuyên sâu AI"**, hoặc (b) tín hiệu `RED`/`BLUE`/chạm vùng mua, `AI_AUTO_ENABLED=true` và chưa có cache hợp lệ 24h (`ticker` + `signal_hash` trong `Config_AICache`). Payload gọn, `signal_hash` không phụ thuộc giá nhảy từng phút, trần `AI_MAX_CALLS_PER_HOUR`.

## Quy tắc trạng thái màu (tóm tắt)

| Màu | Điều kiện chính |
|---|---|
| 🔴 RED | Giá ≤ stop-loss (mọi loại tài sản) · Lướt sóng không có SL và lỗ ≤ −7% · Tích sản gãy FA: `CFO/LNST < 0.8` |
| 🟠 ORANGE | Cách SL ≤ 3% · RSI14 ≥ 75 · Thủng MA20 kèm volume ≥ 1,5x · ROE < 10% · Nợ/VCSH > 2 · Giá < MA200 (tích sản) |
| 🔵 BLUE | Đạt `target_price` · lãi ≥ 20% khi chưa đặt mục tiêu · P/E > 1,3x trung bình 5 năm |
| 🟢 GREEN | Không cảnh báo; lướt sóng trên MA20 / tích sản FA đạt & trên MA200 / vàng-trái phiếu có lãi |
| ⚪ GRAY | Trung tính hoặc thiếu dữ liệu (`null`) |

Ngưỡng chỉnh tại `THRESHOLDS` trong `ruleEngine.ts`.

> Phân tích chỉ mang tính tham khảo hỗ trợ ra quyết định. Nhà đầu tư tự chịu trách nhiệm cho quyết định giao dịch cuối cùng.
