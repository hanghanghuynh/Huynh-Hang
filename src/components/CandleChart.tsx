import { useEffect, useMemo, useRef, useState } from "react";
import { ColorType, createChart, LineStyle, type SeriesMarker, type Time } from "lightweight-charts";
import { api } from "../api/client";
import { smaSeries } from "../core/indicators";
import { computeSupport, detectTaSignals } from "../core/ruleEngine";
import type { Candle, TaSignal } from "../types/investment";

interface Props {
  ticker: string;
  stopLoss: number | null;
  target: number | null;
  avg: number | null;
  price: number | null;
  buyZoneLow?: number | null;
  buyZoneHigh?: number | null;
}

const MA_CONFIG = [
  { key: "ma20" as const, period: 20, label: "MA20", color: "#facc15" },
  { key: "ma50" as const, period: 50, label: "MA50", color: "#38bdf8" },
  { key: "ma200" as const, period: 200, label: "MA200", color: "#c084fc" },
];

const SIDE_STYLE: Record<TaSignal["side"], { badge: string; label: string }> = {
  BUY: { badge: "bg-emerald-500 text-ink-900", label: "MUA" },
  SELL: { badge: "bg-rose-500 text-white", label: "BÁN / CẮT" },
  WARN: { badge: "bg-amber-400 text-ink-900", label: "CẢNH BÁO" },
};

const MARKER_SHORT: Record<TaSignal["type"], string> = {
  BREAKOUT: "Breakout",
  PULLBACK: "Pullback",
  RSI_DIVERGENCE: "PK RSI",
  BREAKDOWN: "Thủng HT",
};

export default function CandleChart({ ticker, stopLoss, target, avg, price, buyZoneLow = null, buyZoneHigh = null }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [showMa, setShowMa] = useState({ ma20: true, ma50: true, ma200: true });
  const [activeSignal, setActiveSignal] = useState<TaSignal | null>(null);

  useEffect(() => {
    let alive = true;
    api.candles(ticker).then((c) => alive && setCandles(c)).catch(() => alive && setCandles([]));
    return () => { alive = false; };
  }, [ticker]);

  const signals = useMemo(
    () => (candles && candles.length > 0 ? detectTaSignals(candles, { stopLoss }) : []),
    [candles, stopLoss],
  );
  const autoSupport = useMemo(
    () => (candles && candles.length > 0 ? computeSupport(candles) : null),
    [candles],
  );

  useEffect(() => {
    setActiveSignal(signals[0] ?? null);
  }, [signals]);

  useEffect(() => {
    if (!ref.current || !candles || candles.length === 0) return;
    const chart = createChart(ref.current, {
      autoSize: true,
      height: 260,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#94a3b8" },
      grid: { vertLines: { color: "#1b2542" }, horzLines: { color: "#1b2542" } },
      rightPriceScale: { borderColor: "#26325a" },
      timeScale: { borderColor: "#26325a" },
    });

    const series = chart.addCandlestickSeries({
      upColor: "#34d399",
      downColor: "#fb7185",
      borderVisible: false,
      wickUpColor: "#34d399",
      wickDownColor: "#fb7185",
    });
    series.setData(candles.map((c) => ({ time: c.time as Time, open: c.open, high: c.high, low: c.low, close: c.close })));

    // 3 đường MA20 / MA50 / MA200 có nút bật/tắt
    const closes = candles.map((c) => c.close);
    for (const cfg of MA_CONFIG) {
      if (!showMa[cfg.key]) continue;
      const vals = smaSeries(closes, cfg.period);
      const pts: { time: Time; value: number }[] = [];
      for (let i = 0; i < candles.length; i++) {
        const v = vals[i];
        if (v !== null) pts.push({ time: candles[i]!.time as Time, value: Math.round(v * 100) / 100 });
      }
      if (pts.length > 0) {
        const maSeries = chart.addLineSeries({
          color: cfg.color,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        maSeries.setData(pts);
      }
    }

    // Các đường ngang nét đứt có nhãn rõ ràng: Vùng chờ mua / Hỗ trợ, Stop-loss, Target, Giá vốn
    const line = (p: number | null, color: string, title: string, style = LineStyle.Dashed) =>
      p && series.createPriceLine({ price: p, color, lineWidth: 2, lineStyle: style, axisLabelVisible: true, title });

    if (buyZoneLow && buyZoneHigh) {
      line(buyZoneHigh, "#10b981", "Vùng mua (trên)");
      if (buyZoneLow !== buyZoneHigh) line(buyZoneLow, "#10b981", "Vùng mua (dưới)");
    } else if (autoSupport) {
      line(autoSupport, "#10b981", "Hỗ trợ");
    }
    line(stopLoss, "#f43f5e", "Stop-loss");
    line(target, "#38bdf8", "Target");
    line(avg, "#94a3b8", "Giá vốn", LineStyle.Dotted);

    // Tối đa 4 mũi tên tín hiệu (Markers) độ tin cậy cao — bắt buộc sắp tăng dần theo thời gian
    if (signals.length > 0) {
      const markers: SeriesMarker<Time>[] = [...signals]
        .sort((a, b) => a.time.localeCompare(b.time))
        .map((s) => ({
          time: s.time as Time,
          position: s.side === "BUY" ? "belowBar" : "aboveBar",
          color: s.side === "BUY" ? "#10b981" : "#f43f5e",
          shape: s.side === "BUY" ? "arrowUp" : "arrowDown",
          text: MARKER_SHORT[s.type],
        }));
      series.setMarkers(markers);
    }

    // Di chuột / chạm vào ngày có tín hiệu => cập nhật giải thích tiếng Việt ngay bên dưới
    const byTime = new Map<string, TaSignal>();
    for (const s of signals) byTime.set(s.time, s);
    const onMove = (param: { time?: Time }) => {
      if (!param.time) return;
      const hit = byTime.get(String(param.time));
      if (hit) setActiveSignal(hit);
    };
    chart.subscribeCrosshairMove(onMove);

    chart.timeScale().fitContent();
    return () => {
      chart.unsubscribeCrosshairMove(onMove);
      chart.remove();
    };
  }, [candles, stopLoss, target, avg, buyZoneLow, buyZoneHigh, autoSupport, showMa, signals]);

  if (candles === null) return <div className="h-24 animate-pulse rounded-xl bg-ink-700" />;
  if (candles.length > 0) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {MA_CONFIG.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setShowMa((prev) => ({ ...prev, [m.key]: !prev[m.key] }))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                  showMa[m.key] ? "border-ink-500 bg-ink-900 text-slate-100" : "border-ink-700 bg-transparent text-slate-500"
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: showMa[m.key] ? m.color : "#475569" }} />
                {m.label}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-slate-500">Chạm mũi tên / mục bên dưới để xem lý do</span>
        </div>

        <div ref={ref} className="h-[260px] w-full" />

        {/* Giải thích chi tiết khi di chuột/chạm vào tín hiệu & danh sách tín hiệu TA */}
        {signals.length > 0 ? (
          <div className="space-y-1.5 rounded-xl border border-ink-600 bg-ink-900/90 p-2.5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-400">
              <span>Tín hiệu TA độ tin cậy cao ({signals.length}/4)</span>
              {activeSignal && <span className="font-normal text-slate-500">Đang chọn: {activeSignal.time}</span>}
            </div>
            <ul className="space-y-1.5">
              {signals.map((s) => {
                const isSelected = activeSignal?.type === s.type && activeSignal?.time === s.time;
                const st = SIDE_STYLE[s.side];
                return (
                  <li key={`${s.type}-${s.time}`}>
                    <button
                      type="button"
                      onClick={() => setActiveSignal(s)}
                      className={`w-full rounded-lg border p-2 text-left text-xs transition ${
                        isSelected
                          ? "border-emerald-500/60 bg-ink-800"
                          : "border-ink-700 bg-ink-900/60 hover:border-ink-500"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${st.badge}`}>{st.label}</span>
                        <span className="font-bold text-slate-100">{s.title}</span>
                        <span className="ml-auto text-[10px] text-slate-400">{s.time}</span>
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-300">{s.reason}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="rounded-xl bg-ink-900/70 px-3 py-2 text-xs text-slate-400">
            Chưa phát sinh tín hiệu TA độ tin cậy cao (Breakout, Pullback MA20/50, Phân kỳ RSI, Thủng hỗ trợ) trong 15 phiên gần nhất.
          </p>
        )}
      </div>
    );
  }

  // Không có dữ liệu nến: hiển thị thanh vị trí giá so với các mốc.
  const levels = [stopLoss, avg, price, target].filter((x): x is number => typeof x === "number");
  if (levels.length < 2) return <p className="rounded-xl bg-ink-900 p-3 text-xs text-slate-400">Chưa có dữ liệu nến (cấu hình CANDLES_API_URL để hiển thị biểu đồ).</p>;
  const lo = Math.min(...levels), hi = Math.max(...levels);
  const pos = (x: number) => (hi === lo ? 50 : ((x - lo) / (hi - lo)) * 100);
  return (
    <div className="rounded-xl bg-ink-900 p-3">
      <p className="mb-6 text-xs text-slate-400">Chưa có dữ liệu nến — vị trí giá so với các mốc:</p>
      <div className="relative h-2 rounded-full bg-ink-700">
        {stopLoss && <span className="absolute -top-5 text-[10px] text-rose-400" style={{ left: `${pos(stopLoss)}%` }}>▼SL</span>}
        {target && <span className="absolute -top-5 text-[10px] text-sky-400" style={{ left: `${pos(target)}%` }}>▼TP</span>}
        {price && <span className="absolute -top-1 h-4 w-1 rounded bg-emerald-400" style={{ left: `${pos(price)}%` }} />}
      </div>
    </div>
  );
}
