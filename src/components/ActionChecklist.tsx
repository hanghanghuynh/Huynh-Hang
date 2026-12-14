import { ArrowRight, CheckSquare } from "lucide-react";
import { fmtCompact, fmtVnd } from "../lib/format";
import type { ActionItem, ActionLabel } from "../types/investment";

const LABEL_STYLE: Record<ActionLabel, { badge: string; card: string }> = {
  "BÁN CẮT LỖ": { badge: "bg-rose-500 text-white", card: "border-rose-500/70 bg-rose-950/40" },
  "CHỐT LỜI 1 PHẦN": { badge: "bg-sky-500 text-ink-900", card: "border-sky-500/60 bg-sky-950/30" },
  "TÁI CÂN BẰNG": { badge: "bg-amber-400 text-ink-900", card: "border-amber-500/50 bg-amber-950/25" },
  "MUA THĂM DÒ": { badge: "bg-emerald-500 text-ink-900", card: "border-emerald-500/60 bg-emerald-950/30" },
  "GHIM HÀNG": { badge: "bg-indigo-400 text-ink-900", card: "border-indigo-500/50 bg-indigo-950/25" },
  "CHỜ": { badge: "bg-slate-500 text-white", card: "border-slate-600 bg-ink-900/70" },
};

const PRIORITY_TEXT: Record<1 | 2 | 3, string> = {
  1: "Ưu tiên 1 · Rủi ro",
  2: "Ưu tiên 2 · Tái cơ cấu",
  3: "Ưu tiên 3 · Cơ hội",
};

export default function ActionChecklist({
  items,
  onSelect,
}: {
  items: ActionItem[];
  onSelect: (item: ActionItem) => void;
}) {
  return (
    <section className="card space-y-3" aria-label="Việc cần làm hôm nay">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-200">
          <CheckSquare size={16} className="text-emerald-400" />
          Việc cần làm hôm nay
        </h2>
        <span className="rounded-full bg-ink-700 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
          {items.length} đầu việc
        </span>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl bg-emerald-950/30 p-3 text-sm text-emerald-300">
          ✅ Hôm nay không có đầu việc khẩn cấp — tiếp tục giữ kỷ luật danh mục.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {items.map((item, idx) => {
            const st = LABEL_STYLE[item.label];
            return (
              <li key={`${item.label}-${item.ticker ?? "all"}-${idx}`}>
                <button
                  type="button"
                  onClick={() => onSelect(item)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition hover:brightness-110 ${st.card}`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${st.badge}`}>
                        {item.label}
                      </span>
                      {item.ticker && <span className="text-sm font-extrabold text-white">{item.ticker}</span>}
                      <span className="text-[11px] text-slate-400">· {PRIORITY_TEXT[item.priority]}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-100">{item.title}</div>
                    <p className="text-xs leading-relaxed text-slate-300">{item.detail}</p>
                    {(item.price !== null || item.qty !== null || item.amount !== null) && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px]">
                        {item.price !== null && (
                          <span className="rounded-md bg-ink-900/80 px-2 py-0.5 text-slate-200">
                            Giá: <b>{fmtVnd(item.price)}</b>
                          </span>
                        )}
                        {item.qty !== null && (
                          <span className="rounded-md bg-ink-900/80 px-2 py-0.5 text-slate-200">
                            KL: <b>{item.qty.toLocaleString("vi-VN")} cp</b>
                          </span>
                        )}
                        {item.amount !== null && (
                          <span className="rounded-md bg-ink-900/80 px-2 py-0.5 text-slate-200">
                            Giá trị: <b>{fmtCompact(item.amount)}</b>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <ArrowRight size={16} className="mt-1 shrink-0 text-slate-400" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
