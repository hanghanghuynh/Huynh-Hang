import { AlertTriangle, ArrowRight, Eye, Flame, ShieldAlert, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Model } from "../lib/model";
import { fmtCompact, fmtPct, pnlClass, STATUS_STYLE } from "../lib/format";
import type { ActionItem, AlertItem } from "../types/investment";
import ActionChecklist from "./ActionChecklist";
import MarketRegimeCard from "./MarketRegimeCard";

const ICON: Record<AlertItem["kind"], JSX.Element> = {
  STOP_LOSS: <ShieldAlert size={18} />,
  WARNING: <AlertTriangle size={18} />,
  TAKE_PROFIT: <Target size={18} />,
  WATCH_ZONE: <Eye size={18} />,
  WATCH_BREAKOUT: <Flame size={18} />,
};

export function AlertBox({ alerts, onOpen }: { alerts: AlertItem[]; onOpen: (a: AlertItem) => void }) {
  if (alerts.length === 0) return <div className="card text-sm text-slate-400">✅ Không có cảnh báo nào cần xử lý.</div>;
  return (
    <section className="card space-y-2" aria-label="Cảnh báo trong ứng dụng">
      <h2 className="text-sm font-bold uppercase tracking-wide text-slate-300">Cảnh báo ({alerts.length})</h2>
      <ul className="space-y-2">
        {alerts.map((a, i) => (
          <li key={`${a.ticker}-${a.kind}-${i}`}>
            <button onClick={() => onOpen(a)} className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left ${STATUS_STYLE[a.severity].card}`}>
              <span className="mt-0.5">{ICON[a.kind]}</span>
              <span className="min-w-0 flex-1 text-sm">
                <b>{a.ticker}</b> <span className="text-slate-300">{a.message}</span>
              </span>
              <ArrowRight size={16} className="mt-1 shrink-0 text-slate-400" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Dashboard({
  model,
  onOpenAlert,
  onSelectAction,
}: {
  model: Model;
  onOpenAlert: (a: AlertItem) => void;
  onSelectAction: (item: ActionItem) => void;
}) {
  const { nav, allocation, drawdown, returnVs, data, regime, checklist } = model;
  const cfg = data.config;
  const chart = allocation.map((r) => ({ name: r.label, "Thực tế": r.actual_pct, "Mục tiêu": r.target_pct }));
  const target = cfg.target_return_high;
  const progress = returnVs.annualized_pct === null ? 0 : Math.max(0, Math.min(100, (returnVs.annualized_pct / target) * 100));
  const ddLevel = drawdown.current_dd_pct >= 10 ? "bg-rose-500" : drawdown.current_dd_pct >= 5 ? "bg-orange-500" : "bg-emerald-500";

  return (
    <div className="space-y-4">
      <ActionChecklist items={checklist} onSelect={onSelectAction} />
      <MarketRegimeCard regime={regime} />
      <AlertBox alerts={model.alerts} onOpen={onOpenAlert} />

      <section className="card space-y-3">
        <div className="text-xs uppercase tracking-wide text-slate-400">Tổng NAV</div>
        <div className="text-3xl font-extrabold">{fmtCompact(nav.nav)}</div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-xs text-slate-400">Lãi/Lỗ tổng (so với vốn)</div>
            <div className={`font-bold ${pnlClass(nav.total_pnl)}`}>{fmtCompact(nav.total_pnl)} ({fmtPct(nav.total_pnl_pct)})</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Lãi/Lỗ tạm tính (đang nắm)</div>
            <div className={`font-bold ${pnlClass(nav.unrealized_pnl)}`}>{fmtCompact(nav.unrealized_pnl)} ({fmtPct(nav.unrealized_pct)})</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Đã chốt</div>
            <div className={`font-bold ${pnlClass(nav.realized_pnl)}`}>{fmtCompact(nav.realized_pnl)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Tiền mặt</div>
            <div className="font-bold">{fmtCompact(nav.cash)}</div>
          </div>
        </div>
      </section>

      <section className="card space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-bold">Lợi suất quy năm vs mục tiêu {cfg.target_return_low}–{cfg.target_return_high}%</h2>
          <span className="text-xs text-slate-400">{returnVs.days} ngày</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-ink-700">
          <div className={`h-full ${returnVs.status === "BELOW" ? "bg-orange-500" : "bg-emerald-500"}`} style={{ width: `${progress}%` }} />
        </div>
        <p className="text-sm">
          Lũy kế <b className={pnlClass(returnVs.cumulative_pct)}>{fmtPct(returnVs.cumulative_pct)}</b> · Quy năm{" "}
          <b>{returnVs.annualized_pct === null ? "Chưa đủ dữ liệu (<30 ngày)" : fmtPct(returnVs.annualized_pct)}</b>
          {returnVs.status === "BELOW" && <span className="ml-2 text-orange-400">Dưới mục tiêu</span>}
          {returnVs.status === "ON_TRACK" && <span className="ml-2 text-emerald-400">Đúng mục tiêu</span>}
          {returnVs.status === "ABOVE" && <span className="ml-2 text-sky-400">Vượt mục tiêu</span>}
        </p>
      </section>

      <section className="card space-y-3">
        <h2 className="text-sm font-bold">Tỷ trọng: thực tế vs mục tiêu</h2>
        <div className="h-56 w-full min-w-0 overflow-hidden">
          <ResponsiveContainer width="100%" height={224}>
            <BarChart data={chart} margin={{ left: -16, right: 8, top: 8, bottom: 0 }} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="#26325a" />
              <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} interval={0} />
              <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} unit="%" domain={[0, 100]} />
              <Tooltip contentStyle={{ background: "#121a30", border: "1px solid #26325a", borderRadius: 12 }} formatter={(v: number) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Thực tế" fill="#34d399" radius={[6, 6, 0, 0]} maxBarSize={28} />
              <Bar dataKey="Mục tiêu" fill="#64748b" radius={[6, 6, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ul className="space-y-1 text-sm">
          {allocation.map((r) => (
            <li key={r.key} className={`flex justify-between rounded-lg px-2 py-1 ${r.alert ? "bg-orange-950/40 text-orange-300" : ""}`}>
              <span>{r.label}: {r.actual_pct}% (MT {r.target_pct}%)</span>
              <span>{r.alert ? `⚠ Lệch ${fmtPct(r.drift_pct)}` : `Lệch ${fmtPct(r.drift_pct)}`}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="text-sm font-bold">Max Drawdown</h2>
        <div className="relative h-3 overflow-hidden rounded-full bg-ink-700">
          <div className={`h-full ${ddLevel}`} style={{ width: `${Math.min(100, drawdown.current_dd_pct * 4)}%` }} />
        </div>
        <p className="text-sm">
          Hiện tại <b>{drawdown.current_dd_pct}%</b> dưới đỉnh · MDD lịch sử <b>{drawdown.max_dd_pct}%</b>
        </p>
      </section>
    </div>
  );
}
