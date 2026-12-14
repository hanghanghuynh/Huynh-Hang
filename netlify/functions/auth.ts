import { z } from "zod";
import {
  COOKIE_NAME,
  errorResponse,
  isMock,
  json,
  readCookie,
  safeEqualHex,
  sessionCookie,
  sha256Hex,
  signSession,
  verifySession,
  SESSION_TTL_SEC,
} from "./_lib/common";

// Giới hạn thử PIN (best-effort, theo instance serverless).
const attempts = new Map<string, { n: number; until: number }>();
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

const body = z.object({ pin: z.string().min(1).max(64) });

export default async (req: Request): Promise<Response> => {
  try {
    if (req.method === "GET") {
      return json({ authenticated: verifySession(readCookie(req, COOKIE_NAME)), mock: isMock() });
    }
    if (req.method === "DELETE") {
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(req, "", 0) });
    }
    if (req.method !== "POST") return errorResponse(405, "Method not allowed");

    const ip = req.headers.get("x-nf-client-connection-ip") ?? req.headers.get("x-forwarded-for") ?? "local";
    const rec = attempts.get(ip);
    if (rec && rec.until > Date.now()) return errorResponse(429, "Thử sai quá nhiều lần. Vui lòng quay lại sau 15 phút.");

    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return errorResponse(400, "Dữ liệu không hợp lệ.");

    const expected = process.env.APP_PIN_HASH || (isMock() ? sha256Hex("1234") : "");
    if (!expected) return errorResponse(500, "APP_PIN_HASH chưa được cấu hình trên server.");

    if (!safeEqualHex(sha256Hex(parsed.data.pin), expected.toLowerCase())) {
      const n = (rec?.n ?? 0) + 1;
      attempts.set(ip, { n, until: n >= MAX_FAILS ? Date.now() + LOCK_MS : 0 });
      await new Promise((r) => setTimeout(r, 400));
      return errorResponse(401, "Mã PIN không đúng.");
    }
    attempts.delete(ip);
    return json({ authenticated: true, mock: isMock() }, 200, { "set-cookie": sessionCookie(req, signSession(), SESSION_TTL_SEC) });
  } catch (e) {
    return errorResponse(500, (e as Error).message);
  }
};
