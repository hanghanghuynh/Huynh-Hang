import { useState } from "react";
import { Plus, Pencil, LogOut, Trash2, SlidersHorizontal, TrendingUp, Layers } from "lucide-react";
import { api } from "../api/client";
import { fmtCompact, fmtPct, fmtVnd, pnlClass, STATUS_STYLE } from "../lib/format";
import type { Model, PositionRow } from "../lib/model";
import PositionSizer from "./PositionSizer";
import { AdjustPositionDialog, CloseDialog, PositionForm, type RunAction } from "./PositionForms";

type Filter = "SWING" | "LONG_TERM" | "GOLD" | "BOND";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "SWING", label: "Lướt sóng" },
  { key: "LONG_TERM", label: "Tích sản" },
  { key: "GOLD", label: "Vàng" },
  { key: "BOND", label: "Trái phiếu/Quỹ TP" },
];

const inFilter = (r: PositionRow, f: Filter): boolean =>
  f === "GOLD" ? r.position.asset_type === "GOLD" : f === "BOND" ? r.position.asset_type === "BOND" : r.position.asset_type === "STOCK" && r.position.strategy === f;

function StatusBadge({ s }: { s: PositionRow["ev"]["status"] }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[s].badge}`}>{STATUS_STYLE[s].label}</span>;
}

function ScenarioBox({
  r,
  onQuickTakeProfit,
}: {
  r: PositionRow;
  onQuickTakeProfit: (row: PositionRow, qty: number) => void;
}) {
  if (!r.takeProfit && !r.averaging) return null;
  return (
    <div className="mt-2 space-y-1.5">
      {r.takeProfit && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-950/35 p-2.5 text-xs text-sky-100">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 font-bold text-sky-300">
              <TrendingUp size={13} /> Kịch bản chốt lời từng phần
            </span>
            <button
              type="button"
              onClick={() => onQuickTakeProfit(r, r.takeProfit!.sell_qty)}
              className="rounded-lg bg-sky-500/25 px-2 py-0.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/40"
            >
              Chốt {r.takeProfit.sell_fraction_pct}%
            </button>
          </div>
          <p className="mt-1 leading-relaxed text-slate-200">{r.takeProfit.text}</p>
        </div>
      )}
      {r.averaging && (
        <div
          className={`rounded-xl border p-2.5 text-xs ${
            r.averaging.within_cap
              ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-100"
              : "border-amber-500/40 bg-amber-950/30 text-amber-100"
          }`}
        >
          <div className={`flex items-center gap-1 font-bold ${r.averaging.within_cap ? "text-emerald-300" : "text-amber-300"}`}>
            <Layers size={13} /> Kịch bản gom thêm (Tích sản · FA đạt chuẩn)
          </div>
          <p className="mt-1 leading-relaxed text-slate-200">{r.averaging.text}</p>
        </div>
      )}
    </div>
  );
}

export default function PortfolioTab({ model, runAction }: { model: Model; runAction: RunAction }) {
  const [filter, setFilter] = useState<Filter>("SWING");
  const [editing, setEditing] = useState<PositionRow | "new" | null>(null);
  const [closing, setClosing] = useState<{ row: PositionRow; qty?: number; reason?: string } | null>(null);
  const [adjusting, setAdjusting] = useState<PositionRow | null>(null);
  const [showSizer, setShowSizer] = useState(false);

  const rows = model.rows.filter((r) => inFilter(r, filter)); // đã sắp xếp: RED ghim đầu
  const totalMv = rows.reduce((s, r) => s + (r.ev.market_value ?? r.ev.cost), 0);
  const totalPnl = rows.reduce((s, r) => s + (r.ev.pnl_vnd ?? 0), 0);
  const totalCost = rows.reduce((s, r) => s + r.ev.cost, 0);

  async function remove(r: PositionRow) {
    if (!confirm(`Xoá ${r.position.ticker} khỏi danh mục? (không ghi Transactions)`)) return;
    await runAction(() => api.deletePosition(r.position.id)).catch((e: Error) => alert(e.message));
  }

  const openQuickTakeProfit = (row: PositionRow, qty: number) =>
    setClosing({ row, qty, reason: "Chốt lời từng phần theo kịch bản" });

  return (
    <div className="space-y-4">
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="tablist">
        {FILTERS.map((f) => (
          <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)} className={`chip whitespace-nowrap ${filter === f.key ? "chip-on" : ""}`}>
            {f.label} ({model.rows.filter((r) => inFilter(r, f.key)).length})
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <button className="btn-primary flex-1" onClick={() => setEditing("new")}><Plus size={18} /> Thêm vị thế</button>
        <button className="btn-ghost flex-1" onClick={() => setShowSizer((v) => !v)}>Position Sizing</button>
      </div>
      {showSizer && <PositionSizer model={model} />}

      <div className="card flex justify-between text-sm">
        <span>Giá trị: <b>{fmtCompact(totalMv)}</b></span>
        <span className={pnlClass(totalPnl)}>Lãi/Lỗ: <b>{fmtCompact(totalPnl)}</b> ({fmtPct(totalCost > 0 ? Math.round((totalPnl / totalCost) * 10000) / 100 : null)})</span>
      </div>

      {rows.length === 0 && <p className="py-8 text-center text-slate-400">Chưa có vị thế trong nhóm này.</p>}

      {/* Mobile: Card */}
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <article key={r.position.id} className={`rounded-2xl border-2 p-3 ${STATUS_STYLE[r.ev.status].card}`}>
            <div className="flex items-center justify-between">
              <div className="text-lg font-extrabold">{r.position.ticker} <span className="text-xs font-normal text-slate-400">{r.position.exchange}</span></div>
              <StatusBadge s={r.ev.status} />
            </div>
            {r.ev.status === "RED" && <div className="my-2 rounded-xl bg-rose-600 p-3 text-sm font-bold text-white" role="alert">🚨 {r.ev.action}</div>}
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              <dt className="text-slate-400">Giá hiện tại</dt><dd className="text-right font-semibold">{fmtVnd(r.market?.price)}</dd>
              <dt className="text-slate-400">Giá vốn × KL</dt><dd className="text-right">{fmtVnd(r.position.avg_price)} × {r.position.qty.toLocaleString("vi-VN")}</dd>
              <dt className="text-slate-400">Lãi/Lỗ</dt><dd className={`text-right font-bold ${pnlClass(r.ev.pnl_vnd)}`}>{fmtCompact(r.ev.pnl_vnd)} ({fmtPct(r.ev.pnl_pct)})</dd>
              {r.position.asset_type === "STOCK" && (
                <>
                  <dt className="text-slate-400">Cắt lỗ / Mục tiêu</dt>
                  <dd className="text-right">{fmtVnd(r.position.stop_loss)} / {fmtVnd(r.position.target_price)}</dd>
                </>
              )}
            </dl>
            {r.ev.status !== "RED" && r.ev.reasons.length > 0 && <p className="mt-2 text-xs text-slate-300">{r.ev.reasons.join(" ")}</p>}
            {r.ev.status !== "RED" && r.ev.status !== "GRAY" && <p className="mt-1 text-xs italic text-slate-400">→ {r.ev.action}</p>}

            <ScenarioBox r={r} onQuickTakeProfit={openQuickTakeProfit} />

            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-ghost flex-1 !min-h-[40px] !px-2 text-xs" onClick={() => setEditing(r)}><Pencil size={14} /> Sửa</button>
              {r.position.asset_type === "STOCK" && (
                <button className="btn-ghost flex-1 !min-h-[40px] !px-2 text-xs" onClick={() => setAdjusting(r)} title="Điều chỉnh sau cổ tức / tách cổ phiếu">
                  <SlidersHorizontal size={14} /> Cổ tức/Tách
                </button>
              )}
              <button className={`flex-1 !min-h-[40px] !px-2 text-xs ${r.ev.status === "RED" ? "btn-danger" : "btn-ghost"}`} onClick={() => setClosing({ row: r })}>
                <LogOut size={14} /> Đóng lệnh
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Desktop: Bảng */}
      {rows.length > 0 && (
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-400">
              <tr><th className="p-2">Mã</th><th>Trạng thái</th><th className="text-right">Giá</th><th className="text-right">Giá vốn</th><th className="text-right">KL</th><th className="text-right">Lãi/Lỗ</th><th className="text-right">Cắt lỗ</th><th className="text-right">Mục tiêu</th><th>Hành động & Kịch bản cụ thể</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.position.id} className={`border-t border-ink-600 align-top ${r.ev.status === "RED" ? "bg-rose-950/50" : r.ev.status === "ORANGE" ? "bg-orange-950/30" : r.ev.status === "BLUE" ? "bg-sky-950/30" : r.ev.status === "GREEN" ? "bg-emerald-950/20" : ""}`}>
                  <td className="p-2 font-bold">{r.position.ticker}<div className="text-[10px] font-normal text-slate-400">{r.position.exchange}</div></td>
                  <td className="py-2"><StatusBadge s={r.ev.status} /></td>
                  <td className="py-2 text-right">{fmtVnd(r.market?.price)}</td>
                  <td className="py-2 text-right">{fmtVnd(r.position.avg_price)}</td>
                  <td className="py-2 text-right">{r.position.qty.toLocaleString("vi-VN")}</td>
                  <td className={`py-2 text-right font-semibold ${pnlClass(r.ev.pnl_vnd)}`}>{fmtCompact(r.ev.pnl_vnd)}<div className="text-xs">{fmtPct(r.ev.pnl_pct)}</div></td>
                  <td className="py-2 text-right">{r.position.asset_type === "STOCK" ? fmtVnd(r.position.stop_loss) : "—"}</td>
                  <td className="py-2 text-right">{r.position.asset_type === "STOCK" ? fmtVnd(r.position.target_price) : "—"}</td>
                  <td className="max-w-sm p-2 text-xs">
                    <div>{r.ev.action}</div>
                    <ScenarioBox r={r} onQuickTakeProfit={openQuickTakeProfit} />
                  </td>
                  <td className="whitespace-nowrap p-2 text-right">
                    <button className="btn-ghost !min-h-[34px] !px-2" onClick={() => setEditing(r)} aria-label="Sửa" title="Sửa vị thế"><Pencil size={14} /></button>{" "}
                    {r.position.asset_type === "STOCK" && (
                      <>
                        <button className="btn-ghost !min-h-[34px] !px-2" onClick={() => setAdjusting(r)} aria-label="Điều chỉnh giá vốn" title="Điều chỉnh giá vốn (cổ tức / tách cổ phiếu)"><SlidersHorizontal size={14} /></button>{" "}
                      </>
                    )}
                    <button className="btn-ghost !min-h-[34px] !px-2" onClick={() => setClosing({ row: r })} aria-label="Đóng lệnh" title="Đóng lệnh"><LogOut size={14} /></button>{" "}
                    <button className="btn-ghost !min-h-[34px] !px-2" onClick={() => void remove(r)} aria-label="Xoá" title="Xoá vị thế"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <PositionForm
          initial={editing === "new" ? undefined : editing.position}
          defaults={filter === "GOLD" ? { asset_type: "GOLD", exchange: "OTHER" } : filter === "BOND" ? { asset_type: "BOND", exchange: "OTHER" } : { asset_type: "STOCK", strategy: filter }}
          runAction={runAction}
          onClose={() => setEditing(null)}
          onSaved={() => setEditing(null)}
        />
      )}
      {closing && (
        <CloseDialog
          row={closing.row}
          initialQty={closing.qty}
          initialReason={closing.reason}
          runAction={runAction}
          onClose={() => setClosing(null)}
          onDone={() => setClosing(null)}
        />
      )}
      {adjusting && (
        <AdjustPositionDialog
          row={adjusting}
          runAction={runAction}
          onClose={() => setAdjusting(null)}
          onDone={() => setAdjusting(null)}
        />
      )}
    </div>
  );
}
