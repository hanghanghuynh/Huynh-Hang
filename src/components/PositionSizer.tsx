import { useMemo, useState } from "react";
import { Calculator } from "lucide-react";
import { computePositionSize } from "../core/ruleEngine";
import { sectorOf } from "../data/sectors";
import { fmtCompact, fmtVnd } from "../lib/format";
import type { Model } from "../lib/model";
import { Field, toNum } from "./ui";

export default function PositionSizer({ model }: { model: Model }) {
  const cfg = model.data.config;
  const [ticker, setTicker] = useState("");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [risk, setRisk] = useState(String(cfg.risk_per_trade_pct));

  const sector = ticker ? sectorOf(ticker) : "";
  const result = useMemo(() => {
    const e = toNum(entry);
    const s = toNum(stop);
    const r = toNum(risk);
    if (e === null || s === null || r === null) return null;
    const t = ticker.trim().toUpperCase();
    const val = (p: { ticker: string; qty: number; avg_price: number }) => (model.marketBy[p.ticker]?.price ?? p.avg_price) * p.qty;
    const open = model.rows.map((x) => x.position);
    const existingTicker = open.filter((p) => p.ticker === t).reduce((sum, p) => sum + val(p), 0);
    const existingSector = sector && sector !== "Khác" ? open.filter((p) => p.asset_type === "STOCK" && sectorOf(p.ticker) === sector).reduce((sum, p) => sum + val(p), 0) : 0;
    return computePositionSize({
      nav: model.nav.nav, entry: e, stop: s, riskPct: r,
      maxPositionPct: cfg.max_position_pct, maxSectorPct: cfg.max_sector_pct,
      existingTickerValue: existingTicker, existingSectorValue: existingSector,
    });
  }, [entry, stop, risk, ticker, sector, model, cfg]);

  return (
    <section className="card space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-bold"><Calculator size={16} /> Máy tính Position Sizing</h2>
      <p className="text-xs text-slate-400">NAV {fmtCompact(model.nav.nav)} · rủi ro 1–1,5% NAV/lệnh · trần {cfg.max_position_pct}%/mã, {cfg.max_sector_pct}%/ngành</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mã (tuỳ chọn)"><input className="input uppercase" value={ticker} onChange={(e) => setTicker(e.target.value)} maxLength={20} /></Field>
        <Field label="Rủi ro % NAV"><input className="input" inputMode="decimal" value={risk} onChange={(e) => setRisk(e.target.value)} /></Field>
        <Field label="Giá mua dự kiến"><input className="input" inputMode="decimal" value={entry} onChange={(e) => setEntry(e.target.value)} /></Field>
        <Field label="Giá cắt lỗ"><input className="input" inputMode="decimal" value={stop} onChange={(e) => setStop(e.target.value)} /></Field>
      </div>
      {sector && <p className="text-xs text-slate-400">Ngành: {sector}</p>}
      {result && !result.valid && <p className="text-sm text-orange-400">{result.error}</p>}
      {result?.valid && (
        <div className="space-y-2 rounded-xl bg-ink-900 p-3 text-sm">
          <div className="flex justify-between"><span>Rủi ro tối đa</span><b>{fmtVnd(result.risk_amount)} đ</b></div>
          <div className="flex justify-between"><span>Rủi ro/cp</span><b>{fmtVnd(result.risk_per_share)} đ</b></div>
          <div className="flex justify-between"><span>KL tối đa theo rủi ro</span><b>{result.max_qty.toLocaleString("vi-VN")}</b></div>
          <div className="flex justify-between text-base"><span>KL đề xuất (sau trần)</span><b className="text-emerald-400">{result.capped_qty.toLocaleString("vi-VN")}</b></div>
          <div className="flex justify-between"><span>Giá trị lệnh / tỷ trọng</span><b>{fmtCompact(result.position_value)} ({result.weight_pct}% NAV)</b></div>
          {result.warnings.map((w) => <p key={w} className="rounded-lg bg-orange-950/50 p-2 text-orange-300">⚠ {w}</p>)}
        </div>
      )}
    </section>
  );
}
