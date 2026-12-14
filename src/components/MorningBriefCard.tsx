import { ExternalLink, Newspaper, Sun } from "lucide-react";
import type { MorningBrief, Sentiment } from "../types/investment";

const SENTIMENT_STYLE: Record<Sentiment, string> = {
  "Tích cực": "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  "Trung tính": "bg-slate-600/30 text-slate-300 border-slate-500/40",
  "Tiêu cực": "bg-rose-500/20 text-rose-300 border-rose-500/40",
};

export default function MorningBriefCard({ brief }: { brief: MorningBrief }) {
  return (
    <section className="card space-y-3 border-amber-500/30" aria-label="Bản tin 30 giây mỗi sáng">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-amber-300">
          <Sun size={16} />
          Bản tin 30 giây mỗi sáng
        </h2>
        <span className="text-[11px] text-slate-400">Vĩ mô & Mã đang nắm giữ</span>
      </div>

      {/* (1) Tác động vĩ mô lên 3 lớp tài sản */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {brief.impacts.map((imp) => (
          <div key={imp.asset} className="rounded-xl border border-ink-600 bg-ink-900/80 p-2.5 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-bold text-slate-100">{imp.asset}</span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${SENTIMENT_STYLE[imp.tone]}`}>
                {imp.tone}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">{imp.text}</p>
          </div>
        ))}
      </div>

      {/* (2) Tin tức ảnh hưởng trực tiếp tới các mã đang nắm giữ */}
      <div className="space-y-1.5 border-t border-ink-600 pt-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
          <Newspaper size={14} className="text-emerald-400" />
          Tin ảnh hưởng trực tiếp danh mục đang nắm ({brief.holding_news.length})
        </div>
        {brief.holding_news.length === 0 ? (
          <p className="text-xs text-slate-400">Chưa có tin tức mới ảnh hưởng trực tiếp tới các mã bạn đang nắm giữ.</p>
        ) : (
          <ul className="space-y-1.5">
            {brief.holding_news.map((n) => (
              <li key={`${n.ticker}-${n.url}-${n.title}`} className="flex items-start justify-between gap-2 rounded-xl bg-ink-900/70 p-2 text-xs">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-extrabold text-emerald-300">{n.ticker}</span>
                    <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${SENTIMENT_STYLE[n.sentiment]}`}>
                      {n.sentiment}
                    </span>
                    <span className="text-[10px] text-slate-500">{n.source} · {n.published_at.slice(0, 10)}</span>
                  </div>
                  <a
                    href={n.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-200 hover:text-emerald-300 hover:underline"
                  >
                    <span>{n.title}</span>
                    <ExternalLink size={11} className="shrink-0 opacity-70" />
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
