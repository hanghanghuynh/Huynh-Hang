import { useState } from "react";
import { api } from "../api/client";
import { computeClose, computePositionAdjustment } from "../core/ruleEngine";
import { fmtPct, fmtVnd, todayIso } from "../lib/format";
import type { PositionRow } from "../lib/model";
import type { AdjustmentKind, AssetType, Exchange, Position, Strategy } from "../types/investment";
import { Field, Modal, toNum } from "./ui";

export type RunAction = <T>(fn: () => Promise<T>, opts?: { reloadAfter?: boolean }) => Promise<T>;

export function PositionForm({
  initial,
  defaults,
  runAction,
  onClose,
  onSaved,
}: {
  initial?: Position;
  defaults?: Partial<Position>;
  runAction: RunAction;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState({
    ticker: initial?.ticker ?? "",
    asset_type: (initial?.asset_type ?? defaults?.asset_type ?? "STOCK") as AssetType,
    strategy: (initial?.strategy ?? defaults?.strategy ?? "SWING") as Strategy,
    exchange: (initial?.exchange ?? defaults?.exchange ?? "HOSE") as Exchange,
    buy_date: initial?.buy_date ?? todayIso(),
    avg_price: initial?.avg_price?.toString() ?? "",
    qty: initial?.qty?.toString() ?? "",
    stop_loss: initial?.stop_loss?.toString() ?? "",
    target_price: initial?.target_price?.toString() ?? "",
    thesis: initial?.thesis ?? "",
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await runAction(() =>
        api.upsertPosition({
          id: initial?.id,
          ticker: f.ticker.trim().toUpperCase(),
          asset_type: f.asset_type,
          strategy: f.asset_type === "STOCK" ? f.strategy : "LONG_TERM",
          exchange: f.asset_type === "STOCK" ? f.exchange : "OTHER",
          buy_date: f.buy_date,
          avg_price: toNum(f.avg_price) ?? NaN,
          qty: toNum(f.qty) ?? NaN,
          stop_loss: f.asset_type === "STOCK" ? toNum(f.stop_loss) : null,
          target_price: f.asset_type === "STOCK" ? toNum(f.target_price) : null,
          thesis: f.thesis,
          status: initial?.status ?? "OPEN",
        }),
      );
      onSaved();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={initial ? `Sửa ${initial.ticker}` : "Thêm vị thế"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mã"><input className="input uppercase" value={f.ticker} onChange={(e) => set("ticker", e.target.value)} required maxLength={20} disabled={!!initial} /></Field>
          <Field label="Loại tài sản">
            <select className="input" value={f.asset_type} onChange={(e) => set("asset_type", e.target.value as AssetType)}>
              <option value="STOCK">Cổ phiếu</option><option value="GOLD">Vàng</option><option value="BOND">Trái phiếu/Quỹ TP</option>
            </select>
          </Field>
          {f.asset_type === "STOCK" && (
            <>
              <Field label="Chiến lược">
                <select className="input" value={f.strategy} onChange={(e) => set("strategy", e.target.value as Strategy)}>
                  <option value="SWING">Lướt sóng</option><option value="LONG_TERM">Tích sản</option>
                </select>
              </Field>
              <Field label="Sàn">
                <select className="input" value={f.exchange} onChange={(e) => set("exchange", e.target.value as Exchange)}>
                  <option>HOSE</option><option>HNX</option><option>UPCOM</option><option>OTHER</option>
                </select>
              </Field>
            </>
          )}
          <Field label="Ngày mua"><input type="date" className="input" value={f.buy_date.slice(0, 10)} onChange={(e) => set("buy_date", e.target.value)} required /></Field>
          <Field label="Giá vốn TB"><input className="input" inputMode="decimal" value={f.avg_price} onChange={(e) => set("avg_price", e.target.value)} required /></Field>
          <Field label="Khối lượng"><input className="input" inputMode="decimal" value={f.qty} onChange={(e) => set("qty", e.target.value)} required /></Field>
          {f.asset_type === "STOCK" && (
            <>
              <Field label={f.strategy === "SWING" ? "Giá cắt lỗ (bắt buộc kỷ luật)" : "Mức tham chiếu (tuỳ chọn)"}>
                <input className="input" inputMode="decimal" value={f.stop_loss} onChange={(e) => set("stop_loss", e.target.value)} placeholder="Nên đặt" />
              </Field>
              <Field label="Giá mục tiêu"><input className="input" inputMode="decimal" value={f.target_price} onChange={(e) => set("target_price", e.target.value)} /></Field>
            </>
          )}
        </div>
        {f.asset_type !== "STOCK" && (
          <p className="rounded-xl bg-ink-900 p-2.5 text-xs text-slate-400">
            Vàng & Trái phiếu không áp quy tắc cắt lỗ ngắn hạn — hệ thống chỉ theo dõi tỷ trọng lệch &gt; 5% so với mục tiêu.
          </p>
        )}
        <Field label="Luận điểm đầu tư"><textarea className="input min-h-[80px] py-2" value={f.thesis} onChange={(e) => set("thesis", e.target.value)} maxLength={1000} /></Field>
        {err && <p className="text-sm text-rose-400" role="alert">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? "Đang lưu…" : "Lưu lên Google Sheets"}</button>
      </form>
    </Modal>
  );
}

export function CloseDialog({
  row,
  initialQty,
  initialReason,
  runAction,
  onClose,
  onDone,
}: {
  row: PositionRow;
  initialQty?: number;
  initialReason?: string;
  runAction: RunAction;
  onClose: () => void;
  onDone: () => void;
}) {
  const p = row.position;
  const [price, setPrice] = useState(row.market?.price?.toString() ?? "");
  const [qty, setQty] = useState((initialQty ?? p.qty).toString());
  const [reason, setReason] = useState(initialReason ?? (row.ev.status === "RED" ? "Cắt lỗ theo kỷ luật" : ""));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const pr = toNum(price);
  const q = toNum(qty);
  const previewPct = pr && q ? (computeClose(p, pr, q)?.pnl_pct ?? null) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pr || !q) return setErr("Nhập giá và khối lượng hợp lệ.");
    setBusy(true);
    try {
      await runAction(() => api.closePosition(p.id, pr, q === p.qty ? undefined : q, reason));
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Đóng lệnh ${p.ticker}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-400">Giá vốn {p.avg_price.toLocaleString("vi-VN")} · KL {p.qty.toLocaleString("vi-VN")}. Giao dịch sẽ được ghi vào sheet Transactions.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Giá bán"><input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required /></Field>
          <Field label="KL bán"><input className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required /></Field>
        </div>
        {previewPct !== null && <p className="text-sm">Ước tính: <b className={previewPct >= 0 ? "text-emerald-400" : "text-rose-400"}>{fmtPct(previewPct)}</b></p>}
        <Field label="Lý do"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
        {err && <p className="text-sm text-rose-400" role="alert">{err}</p>}
        <button className="btn-danger w-full" disabled={busy}>{busy ? "Đang ghi…" : "Xác nhận đóng lệnh"}</button>
      </form>
    </Modal>
  );
}

const ADJ_META: Record<AdjustmentKind, { label: string; valueLabel: string; placeholder: string; hint: string }> = {
  CASH_DIVIDEND: {
    label: "Cổ tức tiền mặt (VNĐ/cp)",
    valueLabel: "Tiền cổ tức / cổ phiếu (VNĐ)",
    placeholder: "vd: 1500",
    hint: "Giá vốn mới = Giá vốn hiện tại − cổ tức tiền mặt; giữ nguyên khối lượng.",
  },
  STOCK_DIVIDEND: {
    label: "Cổ phiếu thưởng / cổ tức bằng cổ phiếu (%)",
    valueLabel: "Tỷ lệ thưởng (%)",
    placeholder: "vd: 15 (tức 15%)",
    hint: "Khối lượng tăng theo tỷ lệ % và giá vốn chia đều tương ứng (giữ nguyên tổng vốn).",
  },
  SPLIT: {
    label: "Tách cổ phiếu (tỷ lệ X:1)",
    valueLabel: "Hệ số tách (X)",
    placeholder: "vd: 2 (tách 2:1)",
    hint: "Khối lượng nhân X, giá vốn chia X (giữ nguyên tổng vốn).",
  },
};

export function AdjustPositionDialog({
  row,
  runAction,
  onClose,
  onDone,
}: {
  row: PositionRow;
  runAction: RunAction;
  onClose: () => void;
  onDone: () => void;
}) {
  const p = row.position;
  const [kind, setKind] = useState<AdjustmentKind>("CASH_DIVIDEND");
  const [value, setValue] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const num = toNum(value);
  const preview = num !== null ? computePositionAdjustment(p, kind, num) : null;
  const meta = ADJ_META[kind];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview || num === null) return setErr("Thông số điều chỉnh không hợp lệ.");
    setBusy(true);
    setErr("");
    try {
      await runAction(() => api.adjustPosition(p.id, kind, num));
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Điều chỉnh giá vốn ${p.ticker}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-xs text-slate-400">
          Hiện tại: Giá vốn <b>{fmtVnd(p.avg_price)}</b> × <b>{p.qty.toLocaleString("vi-VN")} cp</b>. Dùng khi cổ phiếu chia cổ tức hoặc tách cổ phiếu để khớp với giá thị trường sau điều chỉnh.
        </p>

        <Field label="Loại điều chỉnh">
          <select className="input" value={kind} onChange={(e) => { setKind(e.target.value as AdjustmentKind); setValue(""); setErr(""); }}>
            {(Object.keys(ADJ_META) as AdjustmentKind[]).map((k) => (
              <option key={k} value={k}>{ADJ_META[k].label}</option>
            ))}
          </select>
        </Field>

        <Field label={meta.valueLabel}>
          <input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={meta.placeholder} required />
        </Field>
        <p className="text-xs text-slate-400">{meta.hint}</p>

        {preview && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs space-y-1">
            <div className="font-bold text-emerald-300">Xem trước sau điều chỉnh ({preview.note})</div>
            <div className="flex justify-between"><span>Giá vốn mới:</span><b>{fmtVnd(preview.avg_price)} đ</b></div>
            <div className="flex justify-between"><span>Khối lượng mới:</span><b>{preview.qty.toLocaleString("vi-VN")} cp</b></div>
          </div>
        )}

        {err && <p className="text-sm text-rose-400" role="alert">{err}</p>}
        <button className="btn-primary w-full" disabled={busy || !preview}>
          {busy ? "Đang cập nhật…" : "Áp dụng & đồng bộ Google Sheets"}
        </button>
      </form>
    </Modal>
  );
}
