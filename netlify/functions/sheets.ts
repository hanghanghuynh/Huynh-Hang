/** CRUD Google Sheets (hoặc Mock) — endpoint: /api/sheets */
import { actionSchema } from "./_lib/schemas";
import { errorResponse, json, requireAuth, requireJson } from "./_lib/common";
import { applyAction, getStore, HttpError } from "./_lib/store";

export default async (req: Request): Promise<Response> => {
  const denied = requireAuth(req);
  if (denied) return denied;
  try {
    const store = getStore();
    const url = new URL(req.url);

    if (req.method === "GET") {
      const resource = url.searchParams.get("resource") ?? "all";
      if (resource === "all") return json(await store.loadAll(url.searchParams.get("refresh") === "1"));
      if (resource === "screener") {
        return json(await store.loadScreener());
      }
      if (resource === "candles") {
        const t = (url.searchParams.get("ticker") ?? "").toUpperCase();
        if (!/^[A-Z0-9._-]{1,20}$/.test(t)) return errorResponse(400, "Mã không hợp lệ.");
        return json({ ticker: t, candles: await store.getCandles(t) });
      }
      return errorResponse(400, "resource không hợp lệ.");
    }

    if (req.method === "POST") {
      const notJson = requireJson(req);
      if (notJson) return notJson;
      const parsed = actionSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) {
        return errorResponse(400, "Dữ liệu không hợp lệ.", { issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
      }
      return json({ result: await applyAction(store, parsed.data) });
    }
    return errorResponse(405, "Method not allowed");
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e.status, e.message);
    console.error("sheets error", e);
    return errorResponse(500, "Lỗi máy chủ khi truy cập dữ liệu.");
  }
};
