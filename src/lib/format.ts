import type { StatusColor } from "../types/investment";

export const fmtVnd = (n: number | null | undefined): string =>
  n === null || n === undefined || !Number.isFinite(n) ? "—" : Math.round(n).toLocaleString("vi-VN");

/** Rút gọn tiền lớn: 1,25 tỷ / 350 tr */
export function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${(a / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`;
  if (a >= 1e6) return `${s}${(a / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  return `${s}${Math.round(a).toLocaleString("vi-VN")}`;
}

export const fmtPct = (n: number | null | undefined, signed = true): string =>
  n === null || n === undefined || !Number.isFinite(n) ? "—" : `${signed && n > 0 ? "+" : ""}${n.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;

export const fmtNum = (n: number | null | undefined, d = 2): string =>
  n === null || n === undefined || !Number.isFinite(n) ? "Chưa có dữ liệu" : n.toLocaleString("vi-VN", { maximumFractionDigits: d });

export const pnlClass = (n: number | null | undefined): string => (n === null || n === undefined || n === 0 ? "text-slate-300" : n > 0 ? "text-emerald-400" : "text-rose-400");

export const STATUS_STYLE: Record<StatusColor, { label: string; card: string; badge: string; dot: string }> = {
  RED: { label: "Cắt lỗ / Gãy luận điểm", card: "border-rose-500/70 bg-rose-950/40", badge: "bg-rose-500 text-white", dot: "bg-rose-500" },
  ORANGE: { label: "Cảnh báo", card: "border-orange-500/60 bg-orange-950/30", badge: "bg-orange-500 text-white", dot: "bg-orange-500" },
  BLUE: { label: "Chốt lời / Tái cân bằng", card: "border-sky-500/60 bg-sky-950/30", badge: "bg-sky-500 text-white", dot: "bg-sky-500" },
  GREEN: { label: "Khỏe", card: "border-emerald-500/50 bg-emerald-950/20", badge: "bg-emerald-500 text-white", dot: "bg-emerald-500" },
  GRAY: { label: "Trung tính", card: "border-slate-600 bg-ink-800", badge: "bg-slate-600 text-white", dot: "bg-slate-500" },
};

export const STRATEGY_LABEL = { SWING: "Lướt sóng", LONG_TERM: "Tích sản" } as const;
export const todayIso = (): string => new Date().toISOString().slice(0, 10);
