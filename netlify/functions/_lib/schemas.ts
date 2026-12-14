import { z } from "zod";

const ticker = z.string().trim().toUpperCase().regex(/^[A-Z0-9._-]{1,20}$/, "Mã không hợp lệ");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Ngày phải dạng YYYY-MM-DD").max(35);
const money = z.number().finite().nonnegative();
const nullableMoney = z.number().finite().positive().nullable();
const text = (max: number) => z.string().max(max).default("");

export const positionSchema = z
  .object({
    id: z.string().max(40).optional(),
    ticker,
    asset_type: z.enum(["STOCK", "GOLD", "BOND"]),
    strategy: z.enum(["SWING", "LONG_TERM"]),
    exchange: z.enum(["HOSE", "HNX", "UPCOM", "OTHER"]),
    buy_date: date,
    avg_price: z.number().finite().positive(),
    qty: z.number().finite().positive(),
    stop_loss: nullableMoney,
    target_price: nullableMoney,
    thesis: text(1000),
    status: z.enum(["OPEN", "CLOSED"]).default("OPEN"),
  })
  .refine((p) => p.stop_loss === null || p.stop_loss < p.avg_price, { message: "Stop-loss phải thấp hơn giá vốn", path: ["stop_loss"] })
  .refine((p) => p.target_price === null || p.target_price > p.avg_price, { message: "Giá mục tiêu phải cao hơn giá vốn", path: ["target_price"] });

export const watchSchema = z
  .object({
    ticker,
    strategy: z.enum(["SWING", "LONG_TERM"]),
    buy_zone_low: z.number().finite().positive(),
    buy_zone_high: z.number().finite().positive(),
    notes: text(1000),
    added_date: date,
  })
  .refine((w) => w.buy_zone_low <= w.buy_zone_high, { message: "Vùng mua: thấp ≤ cao", path: ["buy_zone_low"] });

export const configPatchSchema = z
  .object({
    total_nav: money,
    start_date: date,
    target_stock: z.number().min(0).max(100),
    target_bond: z.number().min(0).max(100),
    target_gold: z.number().min(0).max(100),
    risk_per_trade_pct: z.number().min(0.1).max(5),
    max_position_pct: z.number().min(1).max(100),
    max_sector_pct: z.number().min(1).max(100),
    drift_threshold_pct: z.number().min(0).max(50),
    target_return_low: z.number().min(0).max(100),
    target_return_high: z.number().min(0).max(100),
  })
  .partial()
  .strict();

export const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("upsert_position"), data: positionSchema }),
  z.object({ action: z.literal("delete_position"), id: z.string().min(1).max(40) }),
  z.object({
    action: z.literal("close_position"),
    id: z.string().min(1).max(40),
    price: z.number().finite().positive(),
    qty: z.number().finite().positive().optional(),
    reason: text(300),
    date: date.optional(),
  }),
  z.object({ action: z.literal("adjust_position"), id: z.string().min(1).max(40), kind: z.enum(["SPLIT", "STOCK_DIVIDEND", "CASH_DIVIDEND"]), value: z.number().finite().positive() }),
  z.object({ action: z.literal("upsert_watch"), data: watchSchema }),
  z.object({ action: z.literal("delete_watch"), ticker }),
  z.object({ action: z.literal("set_config"), data: configPatchSchema }),
  z.object({ action: z.literal("snapshot_nav"), date, nav: z.number().finite().positive() }),
]);

export type SheetAction = z.infer<typeof actionSchema>;

/** Payload gửi tới ai-analyze. */
export const aiRequestSchema = z.object({
  trigger: z.enum(["manual", "auto"]),
  payload: z.object({
    ticker,
    strategy: z.enum(["SWING", "LONG_TERM"]).nullable(),
    asset_type: z.enum(["STOCK", "GOLD", "BOND"]).nullable(),
    rule_status: z.enum(["RED", "ORANGE", "BLUE", "GREEN", "GRAY", "BUY_ZONE", "BREAKOUT", "NONE"]),
    rule_reasons: z.array(z.string().max(300)).max(10),
    rule_reason_codes: z.array(z.string().max(40)).max(10),
    rule_action: z.string().max(400),
    position: z
      .object({
        avg_price: z.number().finite(),
        qty: z.number().finite(),
        stop_loss: z.number().finite().nullable(),
        target_price: z.number().finite().nullable(),
        pnl_pct: z.number().finite().nullable(),
        thesis: z.string().max(1000),
      })
      .nullable(),
    market: z
      .object({
        price: z.number().finite().nullable(),
        change_pct: z.number().finite().nullable(),
        volume: z.number().finite().nullable(),
        avg_vol_20: z.number().finite().nullable(),
        ma20: z.number().finite().nullable(),
        ma50: z.number().finite().nullable(),
        ma200: z.number().finite().nullable(),
        rsi14: z.number().finite().nullable(),
        macd: z.number().finite().nullable(),
        atr14: z.number().finite().nullable(),
        updated_at: z.string().max(40),
      })
      .nullable(),
    fundamentals: z
      .object({
        period: z.string().max(20),
        cfo: z.number().finite().nullable(),
        net_profit: z.number().finite().nullable(),
        cfo_to_profit: z.number().finite().nullable(),
        roe: z.number().finite().nullable(),
        debt_to_equity: z.number().finite().nullable(),
        pe: z.number().finite().nullable(),
        pe_5y_avg: z.number().finite().nullable(),
        pb: z.number().finite().nullable(),
        div_yield: z.number().finite().nullable(),
      })
      .nullable(),
    news: z.array(z.object({ published_at: z.string().max(40), source: z.string().max(60), title: z.string().max(300) })).max(5),
  }),
});
