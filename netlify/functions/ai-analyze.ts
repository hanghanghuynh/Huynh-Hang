/** Gọi Gemini Pro để diễn giải căn cứ FA + TA + Tin tức. Cost Guard + cache 24h + rào chắn AI. Endpoint: /api/ai-analyze */
import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import { z } from "zod";
import { isMaterialSignal } from "../../src/core/ruleEngine";
import { AI_DISCLAIMER, type AIAnalysisResponse, type AIAnalysisResult, type AIAnalysisRequestPayload } from "../../src/types/investment";
import { errorResponse, isMockAi, json, requireAuth, requireJson, sha256Hex } from "./_lib/common";
import { aiRequestSchema } from "./_lib/schemas";
import { getStore, HttpError } from "./_lib/store";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const SYSTEM_INSTRUCTION = `Bạn là trợ lý diễn giải dữ liệu đầu tư cho một nhà đầu tư cá nhân Việt Nam. Bạn KHÔNG phải người ra quyết định.
KHUNG PHÂN TÍCH THAM CHIẾU:
- Phân tích cơ bản & định giá: GS. Aswath Damodaran (DCF & định giá tương đối), Benjamin Graham, Peter Lynch, Philip Fisher, William O'Neil (CANSLIM), chuẩn CFA (Financial Statement Analysis, Equity Valuation, Fixed Income, Portfolio Management).
- Phân tích kỹ thuật & quản trị rủi ro: John J. Murphy, Mark Minervini, Brett Steenbarger, chuẩn CMT.
QUY TẮC BẮT BUỘC (không có ngoại lệ):
1. Trạng thái màu (rule_status), lý do (rule_reasons) và hành động (rule_action) do hệ thống ruleEngine tính bằng code là BẤT BIẾN. Bạn chỉ được diễn giải nguyên nhân, bối cảnh FA/TA/Tin tức và đề xuất cách THỰC THI kỷ luật. Nếu rule_status = "RED" (cắt lỗ/gãy FA) tuyệt đối KHÔNG được khuyên giữ lệnh, gồng lỗ, bình quân giá xuống, nới/dời stop-loss hay trì hoãn thoát lệnh; chỉ hướng dẫn cách thoát lệnh có kỷ luật.
2. Cấm bịa dữ liệu. Chỉ dùng số liệu và tin tức có trong payload JSON. Mọi trường có giá trị null nghĩa là thiếu dữ liệu: phải ghi rõ "Chưa có dữ liệu" cho trường đó, không được suy diễn, ước đoán hay lấy số liệu từ kiến thức bên ngoài. Không bịa tin tức, không dự báo giá cụ thể.
3. Không tự tính lại P&L, tỷ trọng, position size; dùng đúng các giá trị đã cho.
4. Không đưa ra lệnh mua/bán chắc chắn; người dùng tự quyết định. Không hứa hẹn lợi nhuận.
5. Trả lời bằng tiếng Việt, ngắn gọn, súc tích (mỗi trường tối đa 3-4 câu), chỉ trả về JSON đúng schema.`;

const resultSchema = z.object({
  summary: z.string(),
  fa_evidence: z.string(),
  ta_evidence: z.string(),
  news_impact: z.string(),
  action_plan: z.string(),
  missing_data_notes: z.string(),
});

const responseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    summary: { type: SchemaType.STRING },
    fa_evidence: { type: SchemaType.STRING },
    ta_evidence: { type: SchemaType.STRING },
    news_impact: { type: SchemaType.STRING },
    action_plan: { type: SchemaType.STRING },
    missing_data_notes: { type: SchemaType.STRING },
  },
  required: ["summary", "fa_evidence", "ta_evidence", "news_impact", "action_plan", "missing_data_notes"],
};

/** Hash ổn định của tín hiệu: không phụ thuộc giá nhảy từng phút, chỉ đổi khi tín hiệu/FA/tin thay đổi. */
export function computeSignalHash(p: AIAnalysisRequestPayload): string {
  const stable = {
    t: p.ticker,
    s: p.rule_status,
    c: [...p.rule_reason_codes].sort(),
    fa: p.fundamentals,
    n: p.news.map((n) => n.title).sort(),
  };
  return sha256Hex(JSON.stringify(stable)).slice(0, 32);
}

export function listMissing(p: AIAnalysisRequestPayload): string[] {
  const out: string[] = [];
  if (!p.market) out.push("Toàn bộ dữ liệu thị trường/kỹ thuật (TA)");
  else for (const [k, v] of Object.entries(p.market)) if (v === null) out.push(`TA: ${k}`);
  if (!p.fundamentals) out.push("Toàn bộ dữ liệu cơ bản (FA)");
  else for (const [k, v] of Object.entries(p.fundamentals)) if (v === null) out.push(`FA: ${k}`);
  if (p.news.length === 0) out.push("Tin tức liên quan");
  return out;
}

const HOLD_PATTERN = /(gồng lỗ|giữ lệnh|tiếp tục nắm giữ|bình quân giá|trung bình giá xuống|nới (stop|cắt lỗ)|dời (stop|cắt lỗ)|hạ (stop|cắt lỗ)|chưa cần cắt lỗ|không cần cắt lỗ|chờ hồi|hold)/i;

/** Rào chắn bằng code: ép bất biến rule engine, thêm ghi chú thiếu dữ liệu, gắn miễn trừ. */
export function enforceGuardrails(raw: z.infer<typeof resultSchema>, p: AIAnalysisRequestPayload): AIAnalysisResult {
  const r = { ...raw };
  const missing = listMissing(p);
  if (p.rule_status === "RED") {
    const combined = `${r.summary} ${r.action_plan} ${r.ta_evidence} ${r.fa_evidence}`;
    const prefix = `[Rule Engine – BẤT BIẾN] ${p.rule_action}`;
    if (HOLD_PATTERN.test(combined)) {
      r.action_plan = `${prefix} (Nội dung AI trái kỷ luật quản trị rủi ro đã bị loại bỏ.)`;
      r.summary = `Trạng thái ĐỎ do ruleEngine xác định: ${p.rule_reasons.join(" ") || p.rule_action}`;
    } else if (!r.action_plan.startsWith("[Rule Engine")) {
      r.action_plan = `${prefix}\n${r.action_plan}`;
    }
  }
  if (missing.length > 0) {
    r.missing_data_notes = `Chưa có dữ liệu: ${missing.join(", ")}.${r.missing_data_notes ? " " + r.missing_data_notes : ""}`;
  } else if (!r.missing_data_notes) r.missing_data_notes = "Không có trường dữ liệu bị thiếu.";
  return { ...r, disclaimer: AI_DISCLAIMER };
}

function mockResult(p: AIAnalysisRequestPayload): z.infer<typeof resultSchema> {
  const m = p.market;
  return {
    summary: `[MOCK] ${p.ticker}: trạng thái ${p.rule_status}. ${p.rule_reasons[0] ?? "Không có lý do nổi bật."}`,
    fa_evidence: p.fundamentals
      ? `CFO/LNST: ${p.fundamentals.cfo_to_profit ?? "Chưa có dữ liệu"}; ROE: ${p.fundamentals.roe ?? "Chưa có dữ liệu"}; P/E: ${p.fundamentals.pe ?? "Chưa có dữ liệu"}.`
      : "Chưa có dữ liệu FA.",
    ta_evidence: m ? `Giá ${m.price ?? "Chưa có dữ liệu"}, RSI14 ${m.rsi14 ?? "Chưa có dữ liệu"}, MA20 ${m.ma20 ?? "Chưa có dữ liệu"}.` : "Chưa có dữ liệu TA.",
    news_impact: p.news.length ? `Có ${p.news.length} tin liên quan: "${p.news[0]!.title}".` : "Chưa có dữ liệu tin tức liên quan.",
    action_plan: "[MOCK] Thực thi đúng kế hoạch đã đặt; chia nhỏ lệnh nếu thanh khoản mỏng.",
    missing_data_notes: "",
  };
}

// Giới hạn số lần gọi Gemini thật theo giờ (best-effort theo instance).
const callLog: number[] = [];
function overBudget(): boolean {
  const limit = Number(process.env.AI_MAX_CALLS_PER_HOUR ?? 20);
  const cutoff = Date.now() - 3_600_000;
  while (callLog.length && callLog[0]! < cutoff) callLog.shift();
  return callLog.length >= limit;
}

async function callGemini(p: AIAnalysisRequestPayload): Promise<z.infer<typeof resultSchema>> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new HttpError(500, "GEMINI_API_KEY chưa được cấu hình trên server.");
  const model = new GoogleGenerativeAI(key).getGenerativeModel(
    {
      model: process.env.GEMINI_MODEL || "gemini-2.5-pro",
      systemInstruction: SYSTEM_INSTRUCTION,
      generationConfig: { responseMimeType: "application/json", responseSchema, temperature: 0.2, maxOutputTokens: 4096 },
    },
    { timeout: 24_000 },
  );
  // Payload gọn (không format) để tiết kiệm token.
  const prompt = `Phân tích mã theo payload JSON sau, tuân thủ nghiêm systemInstruction.\n${JSON.stringify(p)}`;
  const res = await model.generateContent(prompt);
  const parsed = resultSchema.safeParse(JSON.parse(res.response.text()));
  if (!parsed.success) throw new HttpError(502, "AI trả về dữ liệu sai cấu trúc.");
  return parsed.data;
}

export default async (req: Request): Promise<Response> => {
  const denied = requireAuth(req);
  if (denied) return denied;
  if (req.method !== "POST") return errorResponse(405, "Method not allowed");
  const notJson = requireJson(req);
  if (notJson) return notJson;

  try {
    const parsed = aiRequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return errorResponse(400, "Dữ liệu không hợp lệ.", { issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
    const { trigger, payload } = parsed.data;
    const store = getStore();
    const hash = computeSignalHash(payload);

    // 1) Cache 24h theo ticker + signal_hash
    const hit = await store.getCache(payload.ticker, hash, CACHE_TTL_MS);
    if (hit) {
      try {
        const body: AIAnalysisResponse = { result: JSON.parse(hit.ai_response_json) as AIAnalysisResult, cached: true, created_at: hit.created_at, mock: isMockAi() };
        return json(body);
      } catch {
        /* cache hỏng => tiếp tục gọi mới */
      }
    }

    // 2) Cost Guard: gọi tự động chỉ khi bật + tín hiệu trọng yếu
    if (trigger === "auto") {
      if (process.env.AI_AUTO_ENABLED !== "true") return json({ skipped: true, reason: "Gọi tự động đang tắt (AI_AUTO_ENABLED)." });
      if (!isMaterialSignal(payload.rule_status)) return json({ skipped: true, reason: "Tín hiệu không trọng yếu." });
    }
    if (!isMockAi() && overBudget()) return errorResponse(429, "Đã đạt giới hạn số lần gọi AI mỗi giờ.");

    // 3) Gọi AI (hoặc mock)
    let raw: z.infer<typeof resultSchema>;
    if (isMockAi()) raw = mockResult(payload);
    else {
      callLog.push(Date.now());
      raw = await callGemini(payload);
    }
    const result = enforceGuardrails(raw, payload);
    const created_at = new Date().toISOString();
    await store.putCache({ ticker: payload.ticker, signal_hash: hash, ai_response_json: JSON.stringify(result), created_at });
    const body: AIAnalysisResponse = { result, cached: false, created_at, mock: isMockAi() };
    return json(body);
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e.status, e.message);
    console.error("ai-analyze error", e);
    return errorResponse(502, "Không gọi được dịch vụ AI. Thử lại sau.");
  }
};
