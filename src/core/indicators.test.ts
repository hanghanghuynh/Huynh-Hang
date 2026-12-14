import { describe, expect, it } from "vitest";
import { atr14, computeMarketFromBars, macdLine, rsi14, sma, type OhlcvBar } from "./indicators";

const mkBars = (closes: number[], vol = 1000): OhlcvBar[] =>
  closes.map((c, i) => ({
    time: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`,
    open: c - 0.5,
    high: c + 1,
    low: c - 1,
    close: c,
    volume: vol,
  }));

describe("indicators (TA pure functions)", () => {
  it("sma trả về null khi thiếu nến và tính đúng khi đủ", () => {
    expect(sma([10, 20], 3)).toBeNull();
    expect(sma([10, 20, 30, 40], 3)).toBe(30);
  });

  it("rsi14 = 100 khi tăng liên tục, 0 khi giảm liên tục, null khi thiếu nến", () => {
    expect(rsi14([1, 2, 3])).toBeNull();
    const up = Array.from({ length: 20 }, (_, i) => 100 + i);
    const down = Array.from({ length: 20 }, (_, i) => 100 - i);
    expect(rsi14(up)).toBe(100);
    expect(rsi14(down)).toBe(0);
  });

  it("macdLine dương trong xu hướng tăng và null khi < 26 nến", () => {
    expect(macdLine(Array.from({ length: 20 }, (_, i) => i))).toBeNull();
    const up = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
    expect(macdLine(up)!).toBeGreaterThan(0);
  });

  it("atr14 tính đúng với biên độ cố định", () => {
    const bars = mkBars(Array.from({ length: 20 }, () => 100));
    expect(atr14(bars)).toBe(2); // high=101, low=99 => TR=2
  });

  it("computeMarketFromBars xử lý mảng rỗng an toàn và tính đủ chỉ báo khi >= 200 nến", () => {
    const empty = computeMarketFromBars("HPG", [], "2026-12-14");
    expect(empty.price).toBeNull();
    expect(empty.ma200).toBeNull();

    const bars = mkBars(Array.from({ length: 210 }, (_, i) => 20000 + i * 50), 500000);
    const md = computeMarketFromBars("HPG", bars, "2026-12-14");
    expect(md.price).toBe(20000 + 209 * 50);
    expect(md.change_pct).toBeGreaterThan(0);
    expect(md.ma20).not.toBeNull();
    expect(md.ma50).not.toBeNull();
    expect(md.ma200).not.toBeNull();
    expect(md.ma20!).toBeGreaterThan(md.ma200!);
    expect(md.avg_vol_20).toBe(500000);
  });
});
