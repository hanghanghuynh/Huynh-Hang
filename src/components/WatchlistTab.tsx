import { useState } from "react";
import { BookmarkPlus, Check, CheckCircle2, MinusCircle, Plus, Radar, RefreshCw, Trash2, XCircle } from "lucide-react";
import { api } from "../api/client";
import { fmtCompact, fmtNum, fmtVnd, STRATEGY_LABEL, todayIso } from "../lib/format";
import type { Model } from "../lib/model";
import type { RadarPick, Strategy } from "../types/investment";
import type { RunAction } from "./PositionForms";
import { Field, Modal, toNum } from "./ui";

type RadarFilter = "ALL" | "BUY_NOW" | "BANK" | "NON_BANK";

export default function WatchlistTab({
  model,
  runAction,
  screenerLoading,
  reloadScreener,
}: {
  model: Model;
  runAction: RunAction;
  screenerLoading: boolean;
  reloadScreener: () => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ ticker: "", strategy: "SWING" as Strategy, low: "", high: "", notes: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [addingRadar, setAddingRadar] = useState<string | null>(null);
  const [radarFilter, setRadarFilter] = useState<RadarFilter>("ALL");

  const watchedSet = new Set(model.watchRows.map((w) => w.item.ticker));

  const filteredRadar = model.radarPicks.filter((p) => {
    if (radarFilter === "BUY_NOW") return p.plan.action === "MUA THĂM DÒ";
    if (radarFilter === "BANK") return p.sector_type === "BANK";
    if (radarFilter === "NON_BANK") return p.sector_type === "NON_BANK";
    return true;
  });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await runAction(() =>
        api.upsertWatch({
          ticker: f.ticker.trim().toUpperCase(),
          strategy: f.strategy,
          buy_zone_low: toNum(f.low) ?? NaN,
          buy_zone_high: toNum(f.high) ?? NaN,
          notes: f.notes,
          added_date: todayIso(),
        }),
      );
      setAdding(false);
      setF({ ticker: "", strategy: "SWING", low: "", high: "", notes: "" });
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addFromRadar(pick: RadarPick) {
    setAddingRadar(pick.ticker);
    try {
      const note = `[Radar ${pick.score}đ · ${pick.plan.action}] SL ${fmtVnd(pick.plan.stop_loss)} · Target ${fmtVnd(pick.plan.target)} (R:R ${pick.plan.rr}:1) · KL tối đa ${pick.plan.max_qty.toLocaleString("vi-VN")} cp (Đợt 1: ${pick.plan.first_tranche_qty.toLocaleString("vi-VN")} cp). ${pick.reasons[0] ?? ""}`;
      await runAction(() =>
        api.upsertWatch({
          ticker: pick.ticker,
          strategy: pick.plan.strategy,
          buy_zone_low: pick.plan.zone_low,
          buy_zone_high: pick.plan.zone_high,
          notes: note.slice(0, 1000),
          added_date: todayIso(),
        }),
      );
    } catch (x) {
      alert((x as Error).message);
    } finally {
      setAddingRadar(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* ===== PHẦN 1: DANH SÁCH THEO DÕI CÁ NHÂN ===== */}
      <section className="space-y-3" aria-label="Danh sách theo dõi cá nhân">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-300">
            Danh sách theo dõi ({model.watchRows.length})
          </h2>
          <button className="btn-primary !min-h-[40px] !px-3 text-xs" onClick={() => setAdding(true)}>
            <Plus size={16} /> Thêm mã
          </button>
        </div>

        {model.watchRows.length === 0 && (
          <p className="card py-8 text-center text-sm text-slate-400">
            Chưa có mã theo dõi. Thêm thủ công hoặc bấm 1 nút từ Radar bên dưới.
          </p>
        )}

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
            <button
              className="btn-ghost mt-2 !min-h-[36px] text-xs"
              onClick={async () => {
                if (confirm(`Bỏ theo dõi ${item.ticker}?`)) {
                  await runAction(() => api.deleteWatch(item.ticker)).catch((e: Error) => alert(e.message));
                }
              }}
            >
              <Trash2 size={14} /> Bỏ theo dõi
            </button>
          </article>
        ))}
      </section>

      {/* ===== PHẦN 2: RADAR GỢI Ý CỔ PHIẾU CHỜ MUA (FA + TA) ===== */}
      <section className="space-y-3 border-t border-ink-600 pt-5" aria-label="Radar gợi ý cổ phiếu chờ mua">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-300">
              <Radar size={16} />
              Radar Gợi ý cổ phiếu chờ mua (FA + TA)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Quét rổ {model.screenerPoolCount || 35} mã đầu ngành (sheet <code>ScreenerPool</code>) · chấm riêng Phi tài chính & Ngân hàng · R:R ≥ 2:1.
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost !min-h-[38px] !px-3 text-xs"
            onClick={() => void reloadScreener()}
            disabled={screenerLoading}
          >
            <RefreshCw size={14} className={screenerLoading ? "animate-spin" : ""} /> Quét lại
          </button>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {([
            ["ALL", `Top đề xuất (${model.radarPicks.length})`],
            ["BUY_NOW", `Mua thăm dò (${model.radarPicks.filter((p) => p.plan.action === "MUA THĂM DÒ").length})`],
            ["NON_BANK", "Phi tài chính"],
            ["BANK", "Ngân hàng"],
          ] as [RadarFilter, string][]).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setRadarFilter(k)}
              className={`chip whitespace-nowrap text-xs ${radarFilter === k ? "chip-on" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>

        {screenerLoading && model.radarPicks.length === 0 && (
          <div className="card py-8 text-center text-sm text-slate-400">Đang quét FA + TA rổ cổ phiếu đầu ngành…</div>
        )}

        {!screenerLoading && filteredRadar.length === 0 && (
          <div className="card py-6 text-center text-sm text-slate-400">
            Không có mã nào trong bộ lọc này vừa đạt FA chuẩn vừa về gần vùng hỗ trợ.
          </div>
        )}

        <div className="space-y-3">
          {filteredRadar.map((pick) => {
            const isWatched = watchedSet.has(pick.ticker);
            const isBuyNow = pick.plan.action === "MUA THĂM DÒ";
            const isDowntrendSwing = model.regime.regime === "DOWNTREND" && pick.plan.strategy === "SWING";

            return (
              <article
                key={pick.ticker}
                className={`rounded-2xl border p-3.5 space-y-3 ${
                  isBuyNow ? "border-emerald-500/60 bg-emerald-950/20" : "border-ink-600 bg-ink-800"
                }`}
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-lg font-extrabold text-white">{pick.ticker}</span>
                      <span className="text-xs text-slate-400">{pick.name}</span>
                      <span className="rounded bg-ink-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                        {pick.sector_type === "BANK" ? "Ngân hàng" : "Phi tài chính"}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className={`rounded-full px-2 py-0.5 font-extrabold ${isBuyNow ? "bg-emerald-500 text-ink-900" : "bg-sky-500/20 text-sky-300"}`}>
                        {pick.plan.action}
                      </span>
                      <span className="rounded-full border border-ink-600 bg-ink-900 px-2 py-0.5 font-semibold text-slate-200">
                        Gợi ý: {STRATEGY_LABEL[pick.plan.strategy]}
                      </span>
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 font-bold text-amber-300">
                        {pick.score}/100 điểm
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Giá hiện tại</div>
                    <div className="text-base font-extrabold text-slate-100">{fmtVnd(pick.price)}</div>
                  </div>
                </div>

                {isDowntrendSwing && (
                  <p className="rounded-xl bg-rose-950/50 px-2.5 py-1.5 text-xs text-rose-300">
                    ⚠ Market Regime đang <b>Downtrend</b>: tạm dừng mở mới lướt sóng, chỉ đưa vào theo dõi chờ xu hướng ổn định.
                  </p>
                )}

                {/* Trade Plan (4 mốc số + Position Sizing) */}
                <div className="rounded-xl border border-ink-600 bg-ink-900/90 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-emerald-300">
                    <span>Kế hoạch lệnh (Trade Plan)</span>
                    <span>R:R {pick.plan.rr}:1</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded-lg bg-ink-800 p-2">
                      <div className="text-[10px] text-slate-400">Vùng mua đề xuất</div>
                      <div className="font-bold text-emerald-300">
                        {fmtVnd(pick.plan.zone_low)} – {fmtVnd(pick.plan.zone_high)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-ink-800 p-2">
                      <div className="text-[10px] text-slate-400">Cắt lỗ (Stop-loss)</div>
                      <div className="font-bold text-rose-400">{fmtVnd(pick.plan.stop_loss)}</div>
                    </div>
                    <div className="rounded-lg bg-ink-800 p-2">
                      <div className="text-[10px] text-slate-400">Chốt lời (Target)</div>
                      <div className="font-bold text-sky-400">{fmtVnd(pick.plan.target)}</div>
                    </div>
                    <div className="rounded-lg bg-ink-800 p-2">
                      <div className="text-[10px] text-slate-400">KL tối đa (Đợt 1: 30%)</div>
                      <div className="font-bold text-slate-100">
                        {pick.plan.max_qty.toLocaleString("vi-VN")} cp
                        <div className="text-[10px] font-normal text-slate-400">
                          Đợt 1: {pick.plan.first_tranche_qty.toLocaleString("vi-VN")} cp ({fmtCompact(pick.plan.first_tranche_qty * pick.plan.entry)})
                        </div>
                      </div>
                    </div>
                  </div>
                  {pick.plan.warnings.length > 0 && (
                    <p className="text-[11px] text-amber-300">⚠ {pick.plan.warnings.join(" ")}</p>
                  )}
                </div>

                {/* Bộ tiêu chí FA */}
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {pick.fa_checks.map((c) => (
                    <div key={c.label} className="flex items-center justify-between rounded-lg bg-ink-900/70 px-2 py-1">
                      <span className="flex items-center gap-1 text-slate-300">
                        {c.pass === true ? (
                          <CheckCircle2 size={13} className="text-emerald-400" />
                        ) : c.pass === false ? (
                          <XCircle size={13} className="text-rose-400" />
                        ) : (
                          <MinusCircle size={13} className="text-slate-500" />
                        )}
                        {c.label}
                      </span>
                      <span className="font-semibold text-slate-100">
                        {c.value === null ? "—" : fmtNum(c.value)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Lý do ngắn gọn FA + TA */}
                <p className="text-xs leading-relaxed text-slate-300">
                  {pick.reasons.join(" · ")}
                </p>

                {/* Nút 1 bấm thêm vào Watchlist */}
                <button
                  type="button"
                  disabled={isWatched || addingRadar === pick.ticker}
                  onClick={() => void addFromRadar(pick)}
                  className={`w-full !min-h-[40px] text-xs ${isWatched ? "btn-ghost text-emerald-300" : "btn-primary"}`}
                >
                  {isWatched ? (
                    <>
                      <Check size={15} /> Đã có trong danh sách theo dõi
                    </>
                  ) : addingRadar === pick.ticker ? (
                    "Đang lưu vào Watchlist…"
                  ) : (
                    <>
                      <BookmarkPlus size={15} /> Thêm vào danh sách theo dõi
                    </>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      </section>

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
            <button className="btn-primary w-full" disabled={busy}>{busy ? "Đang lưu…" : "Lưu lên Google Sheets"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
