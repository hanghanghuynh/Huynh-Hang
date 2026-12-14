import { useState } from "react";
import { api } from "../api/client";
import { computeClose } from "../core/ruleEngine";
import { fmtPct, todayIso } from "../lib/format";
import type { PositionRow } from "../lib/model";
import type { AssetType, Exchange, Position, Strategy } from "../types/investment";
import { Field, Modal, toNum } from "./ui";

export function PositionForm({ initial, defaults, onClose, onSaved }: { initial?: Position; defaults?: Partial<Position>; onClose: () => void; onSaved: () => void }) {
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
      await api.upsertPosition({
        id: initial?.id,
        ticker: f.ticker.trim().toUpperCase(),
        asset_type: f.asset_type,
        strategy: f.asset_type === "STOCK" ? f.strategy : "LONG_TERM",
        exchange: f.asset_type === "STOCK" ? f.exchange : "OTHER",
        buy_date: f.buy_date,
        avg_price: toNum(f.avg_price) ?? NaN,
        qty: toNum(f.qty) ?? NaN,
        stop_loss: toNum(f.stop_loss),
        target_price: toNum(f.target_price),
        thesis: f.thesis,
        status: initial?.status ?? "OPEN",
      });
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
          <Field label="Giá cắt lỗ"><input className="input" inputMode="decimal" value={f.stop_loss} onChange={(e) => set("stop_loss", e.target.value)} placeholder="Nên đặt" /></Field>
          <Field label="Giá mục tiêu"><input className="input" inputMode="decimal" value={f.target_price} onChange={(e) => set("target_price", e.target.value)} /></Field>
        </div>
        <Field label="Luận điểm đầu tư"><textarea className="input min-h-[80px] py-2" value={f.thesis} onChange={(e) => set("thesis", e.target.value)} maxLength={1000} /></Field>
        {err && <p className="text-sm text-rose-400" role="alert">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
      </form>
    </Modal>
  );
}

export function CloseDialog({ row, onClose, onDone }: { row: PositionRow; onClose: () => void; onDone: () => void }) {
  const p = row.position;
  const [price, setPrice] = useState(row.market?.price?.toString() ?? "");
  const [qty, setQty] = useState(p.qty.toString());
  const [reason, setReason] = useState(row.ev.status === "RED" ? "Cắt lỗ theo kỷ luật" : "");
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
      await api.closePosition(p.id, pr, q === p.qty ? undefined : q, reason);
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
