import type {
  AIAnalysisRequestPayload,
  AIAnalysisResponse,
  AdjustmentKind,
  AppConfig,
  AppData,
  Candle,
  MarketData,
  Position,
  ScreenerRow,
  WatchItem,
} from "../types/investment";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const data = (await res.json().catch(() => ({}))) as { error?: string; issues?: string[] } & T;
  if (!res.ok) throw new ApiError(res.status, [data.error ?? "Lỗi không xác định", ...(data.issues ?? [])].join(" — "));
  return data;
}

export const api = {
  session: () => request<{ authenticated: boolean; mock: boolean }>("/api/auth"),
  login: (pin: string) => request<{ authenticated: boolean }>("/api/auth", { method: "POST", body: JSON.stringify({ pin }) }),
  logout: () => request<{ ok: boolean }>("/api/auth", { method: "DELETE" }),
  loadAll: (force = false) => request<AppData>(`/api/sheets?resource=all${force ? "&refresh=1" : ""}`),
  screener: () => request<{ pool: ScreenerRow[]; marketdata: MarketData[] }>("/api/sheets?resource=screener"),
  candles: (ticker: string) => request<{ candles: Candle[] }>(`/api/sheets?resource=candles&ticker=${encodeURIComponent(ticker)}`).then((r) => r.candles),
  act: (body: object) => request<{ result: unknown }>("/api/sheets", { method: "POST", body: JSON.stringify(body) }),
  upsertPosition: (data: Omit<Position, "id"> & { id?: string }) => api.act({ action: "upsert_position", data }),
  deletePosition: (id: string) => api.act({ action: "delete_position", id }),
  closePosition: (id: string, price: number, qty: number | undefined, reason: string) => api.act({ action: "close_position", id, price, qty, reason }),
  adjustPosition: (id: string, kind: AdjustmentKind, value: number) => api.act({ action: "adjust_position", id, kind, value }),
  upsertWatch: (data: WatchItem) => api.act({ action: "upsert_watch", data }),
  deleteWatch: (ticker: string) => api.act({ action: "delete_watch", ticker }),
  setConfig: (data: Partial<Omit<AppConfig, "nav_history">>) => api.act({ action: "set_config", data }),
  snapshotNav: (date: string, nav: number) => api.act({ action: "snapshot_nav", date, nav }),
  analyze: (payload: AIAnalysisRequestPayload, trigger: "manual" | "auto") =>
    request<AIAnalysisResponse & { skipped?: boolean; reason?: string }>("/api/ai-analyze", { method: "POST", body: JSON.stringify({ trigger, payload }) }),
};
