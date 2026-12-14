import { describe, expect, it } from "vitest";
import { AI_DISCLAIMER, type AIAnalysisRequestPayload } from "../../src/types/investment";
import { computeSignalHash, enforceGuardrails, listMissing } from "./ai-analyze";

const payload = (o: Partial<AIAnalysisRequestPayload> = {}): AIAnalysisRequestPayload => ({
  ticker: "HPG", strategy: "SWING", asset_type: "STOCK", rule_status: "RED",
  rule_reasons: ["Giá chạm cắt lỗ"], rule_reason_codes: ["STOP_LOSS_HIT"], rule_action: "CẮT LỖ KHẨN CẤP: bán toàn bộ.",
  position: null,
  market: { price: 25800, change_pct: null, volume: null, avg_vol_20: null, ma20: 27000, ma50: null, ma200: null, rsi14: 34, macd: null, atr14: null, updated_at: "x" },
  fundamentals: null, news: [], ...o,
});
const raw = { summary: "s", fa_evidence: "f", ta_evidence: "t", news_impact: "n", action_plan: "a", missing_data_notes: "" };

describe("ai guardrails", () => {
  it("RED: loại bỏ lời khuyên giữ lệnh/gồng lỗ và ép hành động của rule engine", () => {
    const r = enforceGuardrails({ ...raw, action_plan: "Nên giữ lệnh và chờ hồi, nới stop-loss." }, payload());
    expect(r.action_plan).toContain("CẮT LỖ KHẨN CẤP");
    expect(r.action_plan).not.toMatch(/giữ lệnh/);
  });
  it("RED: luôn gắn hành động rule engine ở đầu kế hoạch", () => {
    const r = enforceGuardrails({ ...raw, action_plan: "Đặt lệnh bán chia 2 phiên." }, payload());
    expect(r.action_plan.startsWith("[Rule Engine")).toBe(true);
  });
  it("luôn gắn miễn trừ và ghi chú dữ liệu thiếu", () => {
    const r = enforceGuardrails(raw, payload());
    expect(r.disclaimer).toBe(AI_DISCLAIMER);
    expect(r.missing_data_notes).toMatch(/Chưa có dữ liệu/);
    expect(r.missing_data_notes).toMatch(/FA/);
  });
  it("listMissing liệt kê trường null", () => {
    expect(listMissing(payload())).toEqual(expect.arrayContaining(["TA: rsi14".replace("rsi14", "macd"), "Toàn bộ dữ liệu cơ bản (FA)", "Tin tức liên quan"]));
  });
  it("signal_hash ổn định khi giá đổi, đổi khi tín hiệu đổi", () => {
    const a = computeSignalHash(payload());
    const b = computeSignalHash(payload({ market: { ...payload().market!, price: 25000 } }));
    const c = computeSignalHash(payload({ rule_status: "BLUE", rule_reason_codes: ["TARGET_HIT"] }));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
