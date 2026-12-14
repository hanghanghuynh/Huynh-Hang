import { Activity, AlertTriangle, Shield, TrendingDown, TrendingUp } from "lucide-react";
import type { MarketRegime, RegimeKind } from "../types/investment";

const STYLE: Record<RegimeKind, { border: string; badge: string; icon: JSX.Element }> = {
  UPTREND: {
    border: "border-emerald-500/50 bg-emerald-950/20",
    badge: "bg-emerald-500 text-ink-900",
    icon: <TrendingUp size={16} className="text-emerald-400" />,
  },
  SIDEWAY: {
    border: "border-amber-500/50 bg-amber-950/20",
    badge: "bg-amber-400 text-ink-900",
    icon: <Activity size={16} className="text-amber-400" />,
  },
  DOWNTREND: {
    border: "border-rose-500/60 bg-rose-950/30",
    badge: "bg-rose-500 text-white",
    icon: <TrendingDown size={16} className="text-rose-400" />,
  },
  UNKNOWN: {
    border: "border-ink-600 bg-ink-800",
    badge: "bg-slate-600 text-white",
    icon: <Shield size={16} className="text-slate-400" />,
  },
};

export default function MarketRegimeCard({ regime }: { regime: MarketRegime }) {
  const s = STYLE[regime.regime];
  const [cashLo, cashHi] = regime.playbook.cash_bond_range;

  return (
    <section className={`rounded-2xl border p-4 space-y-3 ${s.border}`} aria-label="Chiến lược thị trường">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-200">
          {s.icon}
          Chiến lược thị trường (Market Regime)
        </h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${s.badge}`}>
          {regime.label}
        </span>
      </div>

      {regime.macro_pressure && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300">
          <AlertTriangle size={14} className="shrink-0" />
          Áp lực vĩ mô (DXY / US10Y / Tỷ giá USD/VND) đang ở vùng cảnh báo cao.
        </div>
      )}

      {regime.reasons.length > 0 && (
        <ul className="space-y-1 text-xs text-slate-300">
          {regime.reasons.map((r, i) => (
            <li key={i} className="flex gap-1.5">
              <span className="text-slate-500">•</span>
              <span>{r}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-ink-600/80 bg-ink-900/80 p-2.5">
          <div className="text-[11px] font-bold uppercase text-emerald-300">Tiền mặt / Trái phiếu khuyến nghị</div>
          <div className="mt-0.5 text-base font-extrabold text-slate-100">{cashLo}–{cashHi}% NAV</div>
        </div>
        <div className="rounded-xl border border-ink-600/80 bg-ink-900/80 p-2.5">
          <div className="text-[11px] font-bold uppercase text-amber-300">Lướt sóng (Swing)</div>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{regime.playbook.swing}</p>
        </div>
        <div className="rounded-xl border border-ink-600/80 bg-ink-900/80 p-2.5">
          <div className="text-[11px] font-bold uppercase text-sky-300">Tích sản dài hạn</div>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{regime.playbook.long_term}</p>
        </div>
        <div className="rounded-xl border border-ink-600/80 bg-ink-900/80 p-2.5">
          <div className="text-[11px] font-bold uppercase text-yellow-300">Vàng & Trái phiếu</div>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{regime.playbook.gold_bond}</p>
        </div>
      </div>
    </section>
  );
}
