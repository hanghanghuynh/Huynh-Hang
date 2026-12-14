import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { AppData } from "../types/investment";
import { buildModel, type Model, type ScreenerPayload } from "../lib/model";
import { todayIso } from "../lib/format";

export type SyncStatusKind = "idle" | "saving" | "synced" | "error";

export interface SyncStatus {
  status: SyncStatusKind;
  lastSyncedAt: string | null;
  error: string | null;
}

const nowHHMM = (): string =>
  new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });

export function useAppData(): {
  model: Model | null;
  loading: boolean;
  screenerLoading: boolean;
  error: string | null;
  syncStatus: SyncStatus;
  reload: (force?: boolean) => Promise<void>;
  reloadScreener: () => Promise<void>;
  runAction: <T>(fn: () => Promise<T>, opts?: { reloadAfter?: boolean }) => Promise<T>;
} {
  const [data, setData] = useState<AppData | null>(null);
  const [screener, setScreener] = useState<ScreenerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [screenerLoading, setScreenerLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ status: "idle", lastSyncedAt: null, error: null });

  const reload = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const loaded = await api.loadAll(force);
      setData(loaded);
      setError(null);
      setSyncStatus({ status: "synced", lastSyncedAt: nowHHMM(), error: null });
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      setSyncStatus((prev) => ({ ...prev, status: "error", error: msg }));
    } finally {
      setLoading(false);
    }
  }, []);

  const reloadScreener = useCallback(async () => {
    setScreenerLoading(true);
    try {
      const sc = await api.screener();
      setScreener(sc);
    } catch {
      // Không chặn màn hình chính nếu Radar gặp lỗi mạng tạm thời
    } finally {
      setScreenerLoading(false);
    }
  }, []);

  const runAction = useCallback(
    async <T,>(fn: () => Promise<T>, opts: { reloadAfter?: boolean } = {}): Promise<T> => {
      setSyncStatus((prev) => ({ ...prev, status: "saving", error: null }));
      try {
        const res = await fn();
        if (opts.reloadAfter !== false) {
          const loaded = await api.loadAll();
          setData(loaded);
          setError(null);
        }
        setSyncStatus({ status: "synced", lastSyncedAt: nowHHMM(), error: null });
        return res;
      } catch (e) {
        const msg = (e as Error).message || "Mất kết nối khi lưu dữ liệu.";
        setSyncStatus((prev) => ({ ...prev, status: "error", error: msg }));
        throw e;
      }
    },
    [],
  );

  useEffect(() => {
    void reload();
    void reloadScreener();
  }, [reload, reloadScreener]);

  const model = useMemo(() => (data ? buildModel(data, screener) : null), [data, screener]);

  // Lưu 1 ảnh chụp NAV mỗi ngày để tính Max Drawdown.
  useEffect(() => {
    if (!model || model.nav.nav <= 0) return;
    const last = model.data.config.nav_history.at(-1)?.date;
    if (last !== todayIso()) void api.snapshotNav(todayIso(), model.nav.nav).catch(() => undefined);
  }, [model?.data.config.nav_history.length, model?.nav.nav]); // eslint-disable-line react-hooks/exhaustive-deps

  return { model, loading, screenerLoading, error, syncStatus, reload, reloadScreener, runAction };
}
