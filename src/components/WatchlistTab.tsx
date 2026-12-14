import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { fmtNum, fmtVnd, STRATEGY_LABEL, todayIso } from "../lib/format";
import type { Model } from "../lib/model";
import type { Strategy } from "../types/investment";
import { Field, Modal, toNum } from "./ui";

export default function WatchlistTab({ model, reload }: { model: Model; reload: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ ticker: "", strategy: "SWING" as Strategy, low: "", high: "", notes: "" });
  const [err, setErr] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.upsertWatch({ ticker: f.ticker.trim().toUpperCase(), strategy: f.strategy, buy_zone_low: toNum(f.low) ?? NaN, buy_zone_high: toNum(f.high) ?? NaN, notes: f.notes, added_date: todayIso() });
      setAdding(false);
      setF({ ticker: "", strategy: "SWING", low: "", high: "", notes: "" });
      setErr("");
      await reload();
    } catch (x) {
      setErr((x as Error).message);
    }
  }

  return (
    <div className="space-y-3">
      <button className="btn-primary w-full" onClick={() => setAdding(true)}><Plus size={18} /> Thêm mã theo dõi</button>
      {model.watchRows.length === 0 && <p className="py-8 text-center text-slate-400">Chưa có mã theo dõi.</p>}
      {model.watchRows.map(({ item, ev, market }) => (
        <article key={item.ticker} className={`rounded-2xl border-2 p-3 ${ev.highlight ? "border-emerald-400 bg-emerald-950/50 shadow-[0_0_0_1px_rgba(52,211,153,0.4)]" : "border-ink-600 bg-ink-800"}`}>
          <div className="flex items-center justify-between">
            <div className="text-lg font-extrabold">{item.ticker} <span className="text-xs font-normal text-slate-400">{STRATEGY_LABEL[item.strategy]}</span></div>
            {ev.signal === "BUY_ZONE" && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-ink-900">CHẠM VÙNG MUA</span>}
            {ev.signal === "BREAKOUT" && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-ink-900">BREAKOUT</span>}
            {ev.signal === "NO_DATA" && <span className="rounded-full bg-slate-600 px-2 py-0.5 text-[11px]">Chưa có dữ liệu</span>}
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
            <dt className="text-slate-400">Giá hiện tại</dt><dd className="text-right font-semibold">{fmtVnd(market?.price)}</dd>
            <dt className="text-slate-400">Vùng chờ mua</dt><dd className="text-right">{fmtVnd(item.buy_zone_low)} – {fmtVnd(item.buy_zone_high)}</dd>
            <dt className="text-slate-400">Volume / TB20</dt>
            <dd className="text-right">{market?.volume && market.avg_vol_20 ? `${fmtNum(market.volume / market.avg_vol_20, 2)}x` : "Chưa có dữ liệu"}</dd>
          </dl>
          {ev.reasons.length > 0 && ev.signal !== "NO_DATA" && <p className="mt-2 text-xs text-emerald-300">{ev.reasons.join(" ")}</p>}
          {item.notes && <p className="mt-2 text-sm text-slate-300">📝 {item.notes}</p>}
          <button className="btn-ghost mt-2 !min-h-[36px] text-xs" onClick={async () => { if (confirm(`Bỏ theo dõi ${item.ticker}?`)) { await api.deleteWatch(item.ticker).catch((e: Error) => alert(e.message)); await reload(); } }}><Trash2 size={14} /> Bỏ theo dõi</button>
        </article>
      ))}

      {adding && (
        <Modal title="Thêm mã theo dõi" onClose={() => setAdding(false)}>
          <form onSubmit={add} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mã"><input className="input uppercase" value={f.ticker} onChange={(e) => setF({ ...f, ticker: e.target.value })} required maxLength={20} /></Field>
              <Field label="Chiến lược">
                <select className="input" value={f.strategy} onChange={(e) => setF({ ...f, strategy: e.target.value as Strategy })}>
                  <option value="SWING">Lướt sóng</option><option value="LONG_TERM">Tích sản</option>
                </select>
              </Field>
              <Field label="Vùng mua thấp"><input className="input" inputMode="decimal" value={f.low} onChange={(e) => setF({ ...f, low: e.target.value })} required /></Field>
              <Field label="Vùng mua cao"><input className="input" inputMode="decimal" value={f.high} onChange={(e) => setF({ ...f, high: e.target.value })} required /></Field>
            </div>
            <Field label="Ghi chú luận điểm"><textarea className="input min-h-[80px] py-2" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={1000} /></Field>
            {err && <p className="text-sm text-rose-400" role="alert">{err}</p>}
            <button className="btn-primary w-full">Lưu</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
