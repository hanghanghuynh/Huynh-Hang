/**
 * Tính toán các chỉ báo kỹ thuật (TA) thuần TypeScript từ chuỗi nến OHLCV.
 * Pure functions, không side-effect, không tự bịa số khi thiếu nến (trả về null).
 */
import type { MarketData } from "../types/investment";

export interface OhlcvBar {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const round = (v: number, d = 2): number => {
  const k = 10 ** d;
  return Math.round(v * k) / k;
};

export function sma(values: number[], period: number): number | null {
  if (period <= 0 || values.length < period) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) sum += values[i]!;
  return round(sum / period);
}

export function emaSeries(values: number[], period: number): number[] {
  if (period <= 0 || values.length < period) return [];
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += values[i]!;
  prev /= period;
  const out: number[] = [prev];
  for (let i = period; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

/** Wilder's RSI(14). Cần ít nhất period + 1 giá đóng cửa. */
export function rsi14(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i]! - closes[i - 1]!;
    if (diff >= 0) avgGain += diff;
    else avgLoss += -diff;
  }
  avgGain /= period;
  avgLoss /= period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i]! - closes[i - 1]!;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return round(100 - 100 / (1 + rs));
}

/** MACD line = EMA(12) - EMA(26). Cần ít nhất 26 phiên. */
export function macdLine(closes: number[], fast = 12, slow = 26): number | null {
  if (closes.length < slow) return null;
  const eFast = emaSeries(closes, fast);
  const eSlow = emaSeries(closes, slow);
  const lastFast = eFast.at(-1);
  const lastSlow = eSlow.at(-1);
  if (lastFast === undefined || lastSlow === undefined) return null;
  return round(lastFast - lastSlow);
}

/** Wilder's ATR(14). Cần ít nhất period + 1 nến. */
export function atr14(bars: OhlcvBar[], period = 14): number | null {
  if (bars.length < period + 1) return null;
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i]!;
    const prevClose = bars[i - 1]!.close;
    const tr = Math.max(cur.high - cur.low, Math.abs(cur.high - prevClose), Math.abs(cur.low - prevClose));
    trs.push(tr);
  }
  let atr = 0;
  for (let i = 0; i < period; i++) atr += trs[i]!;
  atr /= period;
  for (let i = period; i < trs.length; i++) atr = (atr * (period - 1) + trs[i]!) / period;
  return round(atr);
}

/** Tổng hợp MarketData từ chuỗi nến OHLCV (sắp tăng dần theo thời gian). */
export function computeMarketFromBars(ticker: string, bars: OhlcvBar[], updatedAt = new Date().toISOString()): MarketData {
  if (bars.length === 0) {
    return {
      ticker, price: null, change_pct: null, volume: null, avg_vol_20: null,
      ma20: null, ma50: null, ma200: null, rsi14: null, macd: null, atr14: null, updated_at: updatedAt,
    };
  }
  const closes = bars.map((b) => b.close);
  const vols = bars.map((b) => b.volume);
  const last = bars.at(-1)!;
  const prev = bars.length >= 2 ? bars.at(-2)! : null;
  const changePct = prev && prev.close > 0 ? round(((last.close - prev.close) / prev.close) * 100) : null;
  const avgVol20 = sma(vols, 20);

  return {
    ticker,
    price: round(last.close),
    change_pct: changePct,
    volume: Number.isFinite(last.volume) ? Math.round(last.volume) : null,
    avg_vol_20: avgVol20 !== null ? Math.round(avgVol20) : null,
    ma20: sma(closes, 20),
    ma50: sma(closes, 50),
    ma200: sma(closes, 200),
    rsi14: rsi14(closes, 14),
    macd: macdLine(closes),
    atr14: atr14(bars, 14),
    updated_at: updatedAt,
  };
}

/** Chuỗi SMA căn theo chỉ số nến (null khi chưa đủ dữ liệu). */
export function smaSeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Chuỗi RSI(14) Wilder căn theo chỉ số nến. */
export function rsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period + 1) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) avgGain += d;
    else avgLoss -= d;
  }
  avgGain /= period;
  avgLoss /= period;
  const val = (g: number, l: number) => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
  out[period] = val(avgGain, avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    avgGain = (avgGain * (period - 1) + (d > 0 ? d : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = val(avgGain, avgLoss);
  }
  return out;
}