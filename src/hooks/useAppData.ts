import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { AppData } from "../types/investment";
import { buildModel, type Model } from "../lib/model";
import { todayIso } from "../lib/format";

export function useAppData(): { model: Model | null; loading: boolean; error: string | null; reload: () => Promise<void> } {
  const [data, setData] = useState<AppData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.loadAll());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void reload(), [reload]);

  const model = useMemo(() => (data ? buildModel(data) : null), [data]);

  // Lưu 1 ảnh chụp NAV mỗi ngày để tính Max Drawdown.
  useEffect(() => {
    if (!model || model.nav.nav <= 0) return;
    const last = model.data.config.nav_history.at(-1)?.date;
    if (last !== todayIso()) void api.snapshotNav(todayIso(), model.nav.nav).catch(() => undefined);
  }, [model?.data.config.nav_history.length, model?.nav.nav]); // eslint-disable-line react-hooks/exhaustive-deps

  return { model, loading, error, reload };
}
