import { useEffect, useState } from "react";
import { CheckCircle2, MinusCircle, Sparkles, XCircle } from "lucide-react";
import { api } from "../api/client";
import { evaluateFundamentals, faChecks, isMaterialSignal, taChecks, type Check } from "../core/ruleEngine";
import { sectorOf } from "../data/sectors";
import { fmtNum, fmtVnd, STATUS_STYLE } from "../lib/format";
import { buildAiPayload, newsFor, type Model } from "../lib/model";
import type { AIAnalysisResponse, FaRecommendation, StatusColor } from "../types/investment";
import CandleChart from "./CandleChart";

const FA_REC_STYLE: Record<FaRecommendation, string> = {
  "Tích sản tốt": "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  "Nắm giữ": "bg-sky-500/20 text-sky-300 border-sky-500/40",
  "Cảnh báo định giá cao": "bg-amber-500/20 text-amber-300 border-amber-500/40",
  "Gãy FA cần hạ tỷ trọng": "bg-rose-500/20 text-rose-300 border-rose-500/40",
  "Thiếu dữ liệu FA": "bg-slate-600/30 text-slate-300 border-slate-500/40",
};

function CheckList({ title, checks }: { title: string; checks: Check[] }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-400">{title}</h4>
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {checks.map((c) => (
          <li key={c.key} className="flex items-center justify-between rounded-lg bg-ink-900 px-2 py-1.5 text-sm">
            <span className="flex items-center gap-1.5">
              {c.pass === true ? <CheckCircle2 size={15} className="text-emerald-400" /> : c.pass === false ? <XCircle size={15} className="text-rose-400" /> : <MinusCircle size={15} className="text-slate-500" />}
              {c.label}
            </span>
            <span className="text-right">
              <b>{c.value === null ? "Chưa có dữ liệu" : fmtNum(c.value)}</b>
              <span className="ml-1 text-[10px] text-slate-500">{c.rule}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function EvidenceCard({ model, ticker, autoAi }: { model: Model; ticker: string; autoAi: boolean }) {
  const pr = model.rows.find((r) => r.position.ticker === ticker);
  const wr = model.watchRows.find((w) => w.item.ticker === ticker);
  const market = model.marketBy[ticker];
  const fa = model.faBy[ticker];
  const isBank = sectorOf(ticker) === "Ngân hàng";
  const faEval = evaluateFundamentals(fa, isBank);
  const news = newsFor(model, ticker, 4);
  const status: StatusColor | null = pr?.ev.status ?? null;

  const [ai, setAi] = useState<AIAnalysisResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function run(trigger: "manual" | "auto") {
    if (trigger === "manual") setBusy(true);
    setErr("");
    try {
      const r = await api.analyze(buildAiPayload(model, ticker), trigger);
      if (!r.skipped) setAi(r);
    } catch (e) {
      if (trigger === "manual") setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Tự động chỉ tra cache/gọi khi tín hiệu trọng yếu; backend vẫn kiểm soát (AI_AUTO_ENABLED + cache 24h).
  const payloadStatus = buildAiPayload(model, ticker).rule_status;
  useEffect(() => {
    if (autoAi && isMaterialSignal(payloadStatus)) void run("auto");
  }, [ticker, autoAi, payloadStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <article className={`rounded-2xl border-2 p-3 ${status ? STATUS_STYLE[status].card : wr?.ev.highlight ? "border-emerald-400 bg-emerald-950/40" : "border-ink-600 bg-ink-800"}`}>
      <header className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-extrabold">{ticker} <span className="text-sm font-normal text-slate-400">{fmtVnd(market?.price)}</span></h3>
        {status && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[status].badge}`}>{STATUS_STYLE[status].label}</span>}
        {!status && wr && wr.ev.highlight && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-ink-900">{wr.ev.signal === "BREAKOUT" ? "BREAKOUT" : "VÙNG MUA"}</span>}
      </header>
      {pr?.ev.status === "RED" && <div className="mb-3 rounded-xl bg-rose-600 p-3 text-sm font-bold text-white" role="alert">🚨 {pr.ev.action}</div>}

      <div className="space-y-4">
        <section className="space-y-2">
          <CheckList title={`① Chỉ số cơ bản (FA)${fa?.period ? ` · ${fa.period}` : ""}`} checks={faChecks(fa, isBank)} />
          {fa ? (
            <div className="rounded-xl border border-ink-600 bg-ink-900/80 p-2.5 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-200">Đánh giá FA ({faEval.score}/100 điểm)</span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${FA_REC_STYLE[faEval.recommendation]}`}>
                  {faEval.recommendation}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                <span className="rounded bg-ink-800 px-2 py-0.5">Định giá: <b>{faEval.valuation}</b></span>
                <span className="rounded bg-ink-800 px-2 py-0.5">Dòng tiền: <b>{faEval.cashflow_quality}</b></span>
                <span className="rounded bg-ink-800 px-2 py-0.5">{isBank ? "Nợ xấu" : "Đòn bẩy"}: <b>{faEval.leverage_risk}</b></span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Chưa có dữ liệu FA cho mã này.</p>
          )}
        </section>
        <section className="space-y-2">
          <CheckList title="② Tín hiệu kỹ thuật (TA)" checks={taChecks(market)} />
          <CandleChart
            ticker={ticker}
            stopLoss={pr?.position.stop_loss ?? null}
            target={pr?.position.target_price ?? null}
            avg={pr?.position.avg_price ?? null}
            price={market?.price ?? null}
            buyZoneLow={wr?.item.buy_zone_low ?? null}
            buyZoneHigh={wr?.item.buy_zone_high ?? null}
          />
        </section>
        <section>
          <h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-400">③ Tin tức liên quan</h4>
          {news.length === 0 ? <p className="text-sm text-slate-500">Chưa có dữ liệu tin tức.</p> : (
            <ul className="space-y-1">
              {news.map((n) => (
                <li key={n.url + n.title} className="text-sm">
                  <a href={n.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{n.title}</a>
                  <span className="ml-1 text-[11px] text-slate-500">{n.source} · {n.published_at.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <button className="btn-primary mt-4 w-full" onClick={() => void run("manual")} disabled={busy}>
        <Sparkles size={16} /> {busy ? "Đang phân tích…" : "Phân tích chuyên sâu AI"}
      </button>
      {err && <p className="mt-2 text-sm text-rose-400" role="alert">{err}</p>}
      {ai && (
        <div className="mt-3 space-y-2 rounded-xl border border-ink-600 bg-ink-900 p-3 text-sm">
          <div className="text-[11px] text-slate-500">{ai.cached ? "Từ cache 24h" : "Mới"} · {ai.created_at.slice(0, 16).replace("T", " ")}{ai.mock ? " · MOCK" : ""}</div>
          <p className="font-semibold">{ai.result.summary}</p>
          {([["FA", ai.result.fa_evidence], ["TA", ai.result.ta_evidence], ["Tin tức", ai.result.news_impact], ["Kế hoạch hành động", ai.result.action_plan], ["Dữ liệu thiếu", ai.result.missing_data_notes]] as const).map(([k, v]) => (
            <p key={k}><b className="text-emerald-300">{k}: </b><span className="whitespace-pre-line text-slate-300">{v}</span></p>
          ))}
          <p className="border-t border-ink-600 pt-2 text-xs italic text-amber-300">{ai.result.disclaimer}</p>
        </div>
      )}
    </article>
  );
}
