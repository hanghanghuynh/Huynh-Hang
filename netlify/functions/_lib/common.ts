import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const hasGoogleConfig = (): boolean =>
  Boolean(process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.GOOGLE_SHEET_ID);

/**
 * Chế độ dữ liệu: mặc định dùng Google Sheets thật khi đã cấu hình đủ biến môi trường.
 * Chỉ lùi về dữ liệu MẪU khi MOCK_MODE=true hoặc thiếu cấu hình Google Sheets.
 */
export function getDataMode(): { mode: "sheets" | "mock"; reason?: string } {
  if ((process.env.MOCK_MODE ?? "").toLowerCase() === "true") return { mode: "mock", reason: "MOCK_MODE=true (chế độ dữ liệu mẫu được bật thủ công)" };
  if (!hasGoogleConfig()) return { mode: "mock", reason: "Thiếu cấu hình Google Sheets (GOOGLE_SHEET_ID / GOOGLE_CLIENT_EMAIL / GOOGLE_PRIVATE_KEY)" };
  return { mode: "sheets" };
}
export const isMock = (): boolean => getDataMode().mode === "mock";
/** AI giả lập khi chạy mock thủ công hoặc chưa có GEMINI_API_KEY. */
export const isMockAi = (): boolean => (process.env.MOCK_MODE ?? "").toLowerCase() === "true" || !process.env.GEMINI_API_KEY;

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

export const errorResponse = (status: number, message: string, extra: Record<string, unknown> = {}): Response =>
  json({ error: message, ...extra }, status);

/* ---------------- Session (JWT HS256 ngắn hạn trong HTTP-only cookie) ---------------- */

export const COOKIE_NAME = "pm_session";
export const SESSION_TTL_SEC = 12 * 60 * 60;

const b64url = (b: Buffer | string): string => Buffer.from(b).toString("base64url");

function getSecret(): string {
  const s = process.env.APP_SESSION_SECRET;
  if (!s || s.length < 16) {
    if (isMock()) return "mock-mode-insecure-secret-only-for-local";
    throw new Error("APP_SESSION_SECRET chưa cấu hình (>= 16 ký tự).");
  }
  return s;
}

export function signSession(ttlSec = SESSION_TTL_SEC): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ sub: "owner", exp: Math.floor(Date.now() / 1000) + ttlSec }));
  const sig = createHmac("sha256", getSecret()).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

export function verifySession(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [h, p, s] = parts as [string, string, string];
  const expected = createHmac("sha256", getSecret()).update(`${h}.${p}`).digest();
  const given = Buffer.from(s, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as { exp?: number };
    return typeof payload.exp === "number" && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get("cookie");
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function sessionCookie(req: Request, token: string, maxAge: number): string {
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  return `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

/** Trả về Response 401 nếu chưa đăng nhập, ngược lại null. */
export function requireAuth(req: Request): Response | null {
  try {
    return verifySession(readCookie(req, COOKIE_NAME)) ? null : errorResponse(401, "Chưa xác thực.");
  } catch (e) {
    return errorResponse(500, (e as Error).message);
  }
}

export const sha256Hex = (s: string): string => createHash("sha256").update(s).digest("hex");

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Chặn CSRF cơ bản cho request ghi: bắt buộc JSON. */
export function requireJson(req: Request): Response | null {
  return (req.headers.get("content-type") ?? "").includes("application/json") ? null : errorResponse(415, "Content-Type phải là application/json.");
}
