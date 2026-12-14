import { useMemo, useState } from "react";
import { BookOpen, ExternalLink, Globe, LineChart } from "lucide-react";
import { MARKET_SOURCES, TRAINING_RESOURCES } from "../data/resources";
import { MACRO_TICKERS } from "../types/investment";
import { fmtNum, fmtPct, pnlClass } from "../lib/format";
import type { Model } from "../lib/model";
import EvidenceCard from "./EvidenceCard";
import MarketRegimeCard from "./MarketRegimeCard";
import MorningBriefCard from "./MorningBriefCard";

type SubTab = "signals" | "sources" | "training";

export default function MarketTab({ model, focus }: { model: Model; focus: string | null }) {
  const [sub, setSub] = useState<SubTab>("signals");
  const tickers = useMemo(() => {
    const set = new Set<string>();
    model.rows.filter((r) => r.position.asset_type === "STOCK" || r.position.asset_type === "GOLD").forEach((r) => set.add(r.position.ticker));
    model.watchRows.forEach((w) => set.add(w.item.ticker));
    return [...set];
  }, [model]);
  const [selected, setSelected] = useState<string | null>(focus && tickers.includes(focus) ? focus : null);

  const shown = selected ? [selected] : tickers;
  const watchTickers = new Set([...model.rows.map((r) => r.position.ticker), ...model.watchRows.map((w) => w.item.ticker)]);
  const news = model.data.news
    .filter((n) => n.category === "Vĩ mô" || n.category === "Chứng khoán" || n.related_tickers.some((t) => watchTickers.has(t)))
    .slice(0, 20);

  return (
    <div className="space-y-4">
      <MorningBriefCard brief={model.morningBrief} />
      <MarketRegimeCard regime={model.regime} />

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="Chỉ số vĩ mô">
        {MACRO_TICKERS.map((m) => {
          const d = model.marketBy[m.ticker];
          return (
            <div key={m.ticker} className="card min-w-[116px] shrink-0 !p-3">
              <div className="text-[11px] text-slate-400">{m.label}</div>
              <div className="font-bold">{d?.price == null ? "Chưa có dữ liệu" : fmtNum(d.price)}</div>
              <div className={`text-xs ${pnlClass(d?.change_pct)}`}>{fmtPct(d?.change_pct)}</div>
            </div>
          );
        })}
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="tablist">
        <button role="tab" aria-selected={sub === "signals"} onClick={() => setSub("signals")} className={`chip gap-1.5 whitespace-nowrap ${sub === "signals" ? "chip-on" : ""}`}>
          <LineChart size={14} /> Phân tích & Tin tức
        </button>
        <button role="tab" aria-selected={sub === "sources"} onClick={() => setSub("sources")} className={`chip gap-1.5 whitespace-nowrap ${sub === "sources" ? "chip-on" : ""}`}>
          <Globe size={14} /> Nguồn dữ liệu
        </button>
        <button role="tab" aria-selected={sub === "training"} onClick={() => setSub("training")} className={`chip gap-1.5 whitespace-nowrap ${sub === "training" ? "chip-on" : ""}`}>
          <BookOpen size={14} /> Tài liệu & Căn cứ
        </button>
      </div>

      {sub === "signals" && (
        <>
          <section className="card space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Tin tức thị trường (tự động từ CafeF, VnEconomy, Vietstock, Fed)</h2>
              <span className="text-[11px] text-slate-500">{news.length} tin</span>
            </div>
            {news.length === 0 && <p className="text-sm text-slate-500">Chưa có tin tức.</p>}
            <ul className="space-y-2">
              {news.map((n) => (
                <li key={n.url + n.title} className="border-b border-ink-700 pb-2 text-sm last:border-0 last:pb-0">
                  <a href={n.url} target="_blank" rel="noopener noreferrer" className="hover:text-emerald-300 hover:underline">{n.title}</a>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{n.source} · {n.published_at.slice(0, 10)} · {n.category}</span>
                    {n.related_tickers.map((t) => (
                      <span key={t} className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300">{t}</span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            <button className={`chip whitespace-nowrap ${selected === null ? "chip-on" : ""}`} onClick={() => setSelected(null)}>Tất cả</button>
            {tickers.map((t) => (
              <button key={t} className={`chip whitespace-nowrap ${selected === t ? "chip-on" : ""}`} onClick={() => setSelected(t)}>{t}</button>
            ))}
          </div>

          <div className="space-y-4">
            {shown.map((t) => <EvidenceCard key={t} model={model} ticker={t} autoAi={selected === t || shown.length <= 12} />)}
          </div>
        </>
      )}

      {sub === "sources" && (
        <div className="space-y-4">
          {MARKET_SOURCES.map((group) => (
            <section key={group.id} className="card space-y-3">
              <h2 className="text-sm font-bold text-emerald-300">{group.title}</h2>
              <ul className="space-y-2.5">
                {group.items.map((item) => (
                  <li key={item.name} className="rounded-xl border border-ink-600 bg-ink-900 p-3">
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100 hover:text-emerald-300 hover:underline">
                        {item.name} <ExternalLink size={13} />
                      </a>
                    ) : (
                      <div className="text-sm font-bold text-slate-100">{item.name}</div>
                    )}
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.description}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {sub === "training" && (
        <div className="space-y-4">
          <p className="text-xs text-slate-400">
            Hệ thống quy tắc FA/TA và trợ lý AI của ứng dụng tham chiếu trực tiếp các khung định giá, đầu tư giá trị và quản trị rủi ro chuẩn mực dưới đây:
          </p>
          {TRAINING_RESOURCES.map((sec) => (
            <section key={sec.id} className="card space-y-2.5">
              <h2 className="text-sm font-bold text-emerald-300">{sec.title}</h2>
              <p className="text-sm text-slate-300">{sec.summary}</p>
              {sec.links && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {sec.links.map((l) => (
                    <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="btn-ghost !min-h-[38px] !px-3 text-xs text-emerald-300">
                      {l.label} <ExternalLink size={13} />
                    </a>
                  ))}
                </div>
              )}
              {sec.bullets && (
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-300">
                  {sec.bullets.map((b) => <li key={b}>{b}</li>)}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
