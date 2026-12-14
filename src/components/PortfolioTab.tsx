import { useState } from "react";
import { Plus, Pencil, LogOut, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { fmtCompact, fmtPct, fmtVnd, pnlClass, STATUS_STYLE } from "../lib/format";
import type { Model, PositionRow } from "../lib/model";
import PositionSizer from "./PositionSizer";
import { CloseDialog, PositionForm } from "./PositionForms";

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

export default function PortfolioTab({ model, reload }: { model: Model; reload: () => Promise<void> }) {
  const [filter, setFilter] = useState<Filter>("SWING");
  const [editing, setEditing] = useState<PositionRow | "new" | null>(null);
  const [closing, setClosing] = useState<PositionRow | null>(null);
  const [showSizer, setShowSizer] = useState(false);

  const rows = model.rows.filter((r) => inFilter(r, filter)); // đã sắp xếp: RED ghim đầu
  const totalMv = rows.reduce((s, r) => s + (r.ev.market_value ?? r.ev.cost), 0);
  const totalPnl = rows.reduce((s, r) => s + (r.ev.pnl_vnd ?? 0), 0);
  const totalCost = rows.reduce((s, r) => s + r.ev.cost, 0);

  async function remove(r: PositionRow) {
    if (!confirm(`Xoá ${r.position.ticker} khỏi danh mục? (không ghi Transactions)`)) return;
    await api.deletePosition(r.position.id).catch((e: Error) => alert(e.message));
    await reload();
  }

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
              <dt className="text-slate-400">Cắt lỗ / Mục tiêu</dt><dd className="text-right">{fmtVnd(r.position.stop_loss)} / {fmtVnd(r.position.target_price)}</dd>
            </dl>
            {r.ev.status !== "RED" && r.ev.reasons.length > 0 && <p className="mt-2 text-xs text-slate-300">{r.ev.reasons.join(" ")}</p>}
            {r.ev.status !== "RED" && r.ev.status !== "GRAY" && <p className="mt-1 text-xs italic text-slate-400">→ {r.ev.action}</p>}
            <div className="mt-3 flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setEditing(r)}><Pencil size={16} /> Sửa</button>
              <button className={`flex-1 ${r.ev.status === "RED" ? "btn-danger" : "btn-ghost"}`} onClick={() => setClosing(r)}><LogOut size={16} /> Đóng lệnh</button>
            </div>
          </article>
        ))}
      </div>

      {/* Desktop: Bảng */}
      {rows.length > 0 && (
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-400">
              <tr><th className="p-2">Mã</th><th>Trạng thái</th><th className="text-right">Giá</th><th className="text-right">Giá vốn</th><th className="text-right">KL</th><th className="text-right">Lãi/Lỗ</th><th className="text-right">Cắt lỗ</th><th className="text-right">Mục tiêu</th><th>Hành động đề xuất</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.position.id} className={`border-t border-ink-600 ${r.ev.status === "RED" ? "bg-rose-950/50" : r.ev.status === "ORANGE" ? "bg-orange-950/30" : r.ev.status === "BLUE" ? "bg-sky-950/30" : r.ev.status === "GREEN" ? "bg-emerald-950/20" : ""}`}>
                  <td className="p-2 font-bold">{r.position.ticker}<div className="text-[10px] font-normal text-slate-400">{r.position.exchange}</div></td>
                  <td><StatusBadge s={r.ev.status} /></td>
                  <td className="text-right">{fmtVnd(r.market?.price)}</td>
                  <td className="text-right">{fmtVnd(r.position.avg_price)}</td>
                  <td className="text-right">{r.position.qty.toLocaleString("vi-VN")}</td>
                  <td className={`text-right font-semibold ${pnlClass(r.ev.pnl_vnd)}`}>{fmtCompact(r.ev.pnl_vnd)}<div className="text-xs">{fmtPct(r.ev.pnl_pct)}</div></td>
                  <td className="text-right">{fmtVnd(r.position.stop_loss)}</td>
                  <td className="text-right">{fmtVnd(r.position.target_price)}</td>
                  <td className="max-w-xs p-2 text-xs">{r.ev.action}</td>
                  <td className="whitespace-nowrap p-2 text-right">
                    <button className="btn-ghost !min-h-[36px] !px-2" onClick={() => setEditing(r)} aria-label="Sửa"><Pencil size={14} /></button>{" "}
                    <button className="btn-ghost !min-h-[36px] !px-2" onClick={() => setClosing(r)} aria-label="Đóng lệnh"><LogOut size={14} /></button>{" "}
                    <button className="btn-ghost !min-h-[36px] !px-2" onClick={() => void remove(r)} aria-label="Xoá"><Trash2 size={14} /></button>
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
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void reload(); }}
        />
      )}
      {closing && <CloseDialog row={closing} onClose={() => setClosing(null)} onDone={() => { setClosing(null); void reload(); }} />}
    </div>
  );
}
