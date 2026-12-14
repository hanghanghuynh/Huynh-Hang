import { useEffect, useRef, useState } from "react";
import { ColorType, createChart, LineStyle, type Time } from "lightweight-charts";
import { api } from "../api/client";
import type { Candle } from "../types/investment";

interface Props { ticker: string; stopLoss: number | null; target: number | null; avg: number | null; price: number | null }

export default function CandleChart({ ticker, stopLoss, target, avg, price }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [candles, setCandles] = useState<Candle[] | null>(null);

  useEffect(() => {
    let alive = true;
    api.candles(ticker).then((c) => alive && setCandles(c)).catch(() => alive && setCandles([]));
    return () => { alive = false; };
  }, [ticker]);

  useEffect(() => {
    if (!ref.current || !candles || candles.length === 0) return;
    const chart = createChart(ref.current, {
      autoSize: true,
      height: 240,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#94a3b8" },
      grid: { vertLines: { color: "#1b2542" }, horzLines: { color: "#1b2542" } },
      rightPriceScale: { borderColor: "#26325a" },
      timeScale: { borderColor: "#26325a" },
    });
    const series = chart.addCandlestickSeries({ upColor: "#34d399", downColor: "#fb7185", borderVisible: false, wickUpColor: "#34d399", wickDownColor: "#fb7185" });
    series.setData(candles.map((c) => ({ ...c, time: c.time as Time })));
    const line = (p: number | null, color: string, title: string, style = LineStyle.Dashed) => p && series.createPriceLine({ price: p, color, lineWidth: 2, lineStyle: style, axisLabelVisible: true, title });
    line(stopLoss, "#f43f5e", "Cắt lỗ");
    line(target, "#38bdf8", "Mục tiêu");
    line(avg, "#94a3b8", "Giá vốn", LineStyle.Dotted);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candles, stopLoss, target, avg]);

  if (candles === null) return <div className="h-24 animate-pulse rounded-xl bg-ink-700" />;
  if (candles.length > 0) return <div ref={ref} className="h-[240px] w-full" />;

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
