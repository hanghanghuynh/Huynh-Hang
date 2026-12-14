/** Schema dùng chung giữa frontend (src) và backend (netlify/functions). */

export type AssetType = "STOCK" | "GOLD" | "BOND";
export type Strategy = "SWING" | "LONG_TERM";
export type Exchange = "HOSE" | "HNX" | "UPCOM" | "OTHER";
export type PositionStatus = "OPEN" | "CLOSED";
export type TradeAction = "BUY" | "SELL";
export type StatusColor = "RED" | "ORANGE" | "BLUE" | "GREEN" | "GRAY";

/** Tab `Portfolio` */
export interface Position {
  id: string;
  ticker: string;
  asset_type: AssetType;
  strategy: Strategy;
  exchange: Exchange;
  buy_date: string; // YYYY-MM-DD
  avg_price: number; // VNĐ / đơn vị (cổ phiếu, chỉ vàng, chứng chỉ quỹ...)
  qty: number;
  stop_loss: number | null;
  target_price: number | null;
  thesis: string;
  status: PositionStatus;
}

/** Tab `Watchlist` */
export interface WatchItem {
  ticker: string;
  strategy: Strategy;
  buy_zone_low: number;
  buy_zone_high: number;
  notes: string;
  added_date: string;
}

/** Tab `MarketData` — mọi chỉ số kỹ thuật có thể thiếu => null */
export interface MarketData {
  ticker: string;
  price: number | null;
  change_pct: number | null;
  volume: number | null;
  avg_vol_20: number | null;
  ma20: number | null;
  ma50: number | null;
  ma200: number | null;
  rsi14: number | null;
  macd: number | null;
  atr14: number | null;
  updated_at: string;
}

/** Tab `Fundamentals` */
export interface Fundamentals {
  ticker: string;
  period: string;
  cfo: number | null;
  net_profit: number | null;
  cfo_to_profit: number | null;
  roe: number | null; // %
  debt_to_equity: number | null;
  pe: number | null;
  pe_5y_avg: number | null;
  pb: number | null;
  div_yield: number | null; // %
  npl?: number | null; // % nợ xấu (Ngân hàng)
  updated_at?: string; // ISO timestamp đồng bộ tự động
}

export type FaValuationLabel = "Rẻ" | "Hợp lý" | "Đắt" | "Chưa đủ dữ liệu";
export type FaRecommendation =
  | "Tích sản tốt"
  | "Nắm giữ"
  | "Cảnh báo định giá cao"
  | "Gãy FA cần hạ tỷ trọng"
  | "Thiếu dữ liệu FA";

export interface FaAssessment {
  score: number;
  is_bank: boolean;
  valuation: FaValuationLabel;
  cashflow_quality: string;
  leverage_risk: string;
  recommendation: FaRecommendation;
  summary: string;
}

/** Tab `News_Macro` */
export interface NewsItem {
  published_at: string;
  source: string;
  title: string;
  related_tickers: string[];
  url: string;
  category: string;
}

/** Tab `Transactions` */
export interface Transaction {
  id: string;
  ticker: string;
  strategy: Strategy;
  action: TradeAction;
  date: string;
  price: number;
  qty: number;
  pnl_vnd: number | null;
  pnl_pct: number | null;
  reason: string;
}

export interface NavPoint {
  date: string;
  nav: number;
}

/** Tab `Config_AICache` (phần cấu hình) */
export interface AppConfig {
  total_nav: number;
  start_date: string;
  target_stock: number; // % tỷ trọng mục tiêu
  target_bond: number; // Trái phiếu + tiền mặt
  target_gold: number;
  risk_per_trade_pct: number; // 1 - 1.5
  max_position_pct: number; // 15
  max_sector_pct: number; // 30
  drift_threshold_pct: number; // 5
  target_return_low: number; // 10
  target_return_high: number; // 12
  nav_history: NavPoint[];
}

export interface AICacheRow {
  ticker: string;
  signal_hash: string;
  ai_response_json: string;
  created_at: string;
}

/** ---------- Kết quả Rule Engine ---------- */

export interface Evaluation {
  ticker: string;
  status: StatusColor;
  /** Mã lý do ổn định (dùng cho signal_hash + test). */
  reason_codes: string[];
  /** Lý do hiển thị cho người dùng (tiếng Việt). */
  reasons: string[];
  /** Hành động đề xuất cụ thể do rule engine quyết định. */
  action: string;
  market_value: number | null;
  cost: number;
  pnl_vnd: number | null;
  pnl_pct: number | null;
  /** Khoảng cách tới stop-loss (% giá hiện tại), null nếu thiếu. */
  dist_to_stop_pct: number | null;
  missing: string[];
}

export type WatchSignal = "BUY_ZONE" | "BREAKOUT" | "NONE" | "NO_DATA";

export interface WatchEvaluation {
  ticker: string;
  signal: WatchSignal;
  highlight: boolean;
  reasons: string[];
}

export interface AllocationRow {
  key: "STOCK" | "BOND_CASH" | "GOLD";
  label: string;
  value: number;
  actual_pct: number;
  target_pct: number;
  drift_pct: number;
  alert: boolean;
}

export interface PositionSizeResult {
  valid: boolean;
  error?: string;
  risk_amount: number;
  risk_per_share: number;
  max_qty: number; // theo rủi ro, đã làm tròn lô 100
  capped_qty: number; // sau khi áp trần % mã & ngành
  position_value: number;
  weight_pct: number;
  warnings: string[];
}

export interface AlertItem {
  kind: "STOP_LOSS" | "TAKE_PROFIT" | "WARNING" | "WATCH_ZONE" | "WATCH_BREAKOUT";
  severity: StatusColor;
  ticker: string;
  message: string;
}

/** ---------- AI ---------- */

export interface AIAnalysisRequestPayload {
  ticker: string;
  strategy: Strategy | null;
  asset_type: AssetType | null;
  /** Trạng thái bất biến do ruleEngine quyết định. */
  rule_status: StatusColor | "BUY_ZONE" | "BREAKOUT" | "NONE";
  rule_reasons: string[];
  rule_reason_codes: string[];
  rule_action: string;
  position: {
    avg_price: number;
    qty: number;
    stop_loss: number | null;
    target_price: number | null;
    pnl_pct: number | null;
    thesis: string;
  } | null;
  market: Omit<MarketData, "ticker"> | null;
  fundamentals: Omit<Fundamentals, "ticker"> | null;
  news: { published_at: string; source: string; title: string }[];
}

export interface AIAnalysisResult {
  summary: string;
  fa_evidence: string;
  ta_evidence: string;
  news_impact: string;
  action_plan: string;
  missing_data_notes: string;
  disclaimer: string;
}

export interface AIAnalysisResponse {
  result: AIAnalysisResult;
  cached: boolean;
  created_at: string;
  mock: boolean;
}

export const AI_DISCLAIMER =
  "Phân tích chỉ mang tính tham khảo hỗ trợ ra quyết định. Nhà đầu tư tự chịu trách nhiệm cho quyết định giao dịch cuối cùng.";

export interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/** Toàn bộ dữ liệu app tải một lần */
export interface AppData {
  portfolio: Position[];
  watchlist: WatchItem[];
  marketdata: MarketData[];
  fundamentals: Fundamentals[];
  news: NewsItem[];
  transactions: Transaction[];
  config: AppConfig;
  mock: boolean;
  sync: SyncInfo;
}

export const MACRO_TICKERS = [
  { ticker: "VNINDEX", label: "VN-Index" },
  { ticker: "DXY", label: "DXY" },
  { ticker: "US10Y", label: "US10Y" },
  { ticker: "USDVND", label: "USD/VND" },
  { ticker: "XAUUSD", label: "XAU/USD" },
  { ticker: "SJC", label: "Vàng SJC" },
] as const;


/* ================= V2 ================= */

export interface SyncInfo {
  /** `sheets` = đang đọc/ghi Google Sheets thật; `mock` = dữ liệu mẫu trong bộ nhớ. */
  mode: "sheets" | "mock";
  /** Lý do dùng mock (thiếu cấu hình hoặc MOCK_MODE=true). */
  reason?: string;
}

/** Tab `ScreenerPool` — rổ mã đầu ngành để Radar chấm điểm FA+TA. */
export interface ScreenerRow {
  ticker: string;
  sector_type: "BANK" | "NON_BANK";
  name: string;
  roe: number | null; // %
  cfo_to_profit: number | null;
  debt_to_equity: number | null;
  pe: number | null;
  pe_5y_avg: number | null;
  pb: number | null;
  pb_5y_avg: number | null;
  npl: number | null; // % nợ xấu (ngân hàng)
  profit_growth: number | null; // % tăng trưởng LNST
  updated_at: string;
}

export type RegimeKind = "UPTREND" | "SIDEWAY" | "DOWNTREND" | "UNKNOWN";

export interface MarketRegime {
  regime: RegimeKind;
  label: string;
  macro_pressure: boolean;
  reasons: string[];
  playbook: {
    cash_bond_range: [number, number]; // % tiền mặt/trái phiếu khuyến nghị
    swing: string;
    long_term: string;
    gold_bond: string;
  };
}

export type ActionLabel = "BÁN CẮT LỖ" | "CHỐT LỜI 1 PHẦN" | "MUA THĂM DÒ" | "GHIM HÀNG" | "TÁI CÂN BẰNG" | "CHỜ";

export interface ActionItem {
  priority: 1 | 2 | 3;
  label: ActionLabel;
  ticker: string | null;
  title: string;
  detail: string;
  price: number | null;
  qty: number | null;
  amount: number | null;
}

export interface TakeProfitScenario {
  sell_qty: number;
  sell_fraction_pct: number;
  price: number;
  proceeds: number;
  locked_profit: number;
  remaining_qty: number;
  trailing_stop: number;
  text: string;
}

export interface AveragingScenario {
  add_qty: number;
  add_amount: number;
  price: number;
  new_avg_price: number;
  new_qty: number;
  new_weight_pct: number;
  within_cap: boolean;
  text: string;
}

export type TaSignalType = "BREAKOUT" | "PULLBACK" | "RSI_DIVERGENCE" | "BREAKDOWN";

export interface TaSignal {
  type: TaSignalType;
  time: string;
  side: "BUY" | "SELL" | "WARN";
  title: string;
  reason: string;
}

export interface TradePlan {
  action: "MUA THĂM DÒ" | "CHỜ MUA";
  strategy: Strategy;
  zone_low: number;
  zone_high: number;
  entry: number;
  stop_loss: number;
  target: number;
  rr: number;
  max_qty: number;
  first_tranche_qty: number;
  position_value: number;
  warnings: string[];
}

export interface RadarPick {
  ticker: string;
  name: string;
  sector_type: "BANK" | "NON_BANK";
  score: number;
  fa_checks: { label: string; value: number | null; rule: string; pass: boolean | null }[];
  fa_pass: number;
  fa_total: number;
  reasons: string[];
  plan: TradePlan;
  price: number | null;
}

export type Sentiment = "Tích cực" | "Trung tính" | "Tiêu cực";

export interface MorningBrief {
  impacts: { asset: "Cổ phiếu" | "Vàng" | "Trái phiếu"; tone: Sentiment; text: string }[];
  holding_news: { ticker: string; title: string; url: string; source: string; sentiment: Sentiment; published_at: string }[];
}

export type AdjustmentKind = "SPLIT" | "STOCK_DIVIDEND" | "CASH_DIVIDEND";