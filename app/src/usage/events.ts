// Usage measurement allow-list (Phase B1). Shared by the device queue and the server route; docs/ANALYTICS.md lists the
// same. An event is {id, e, h, v, p, l} plus, only where allowed, `step` (fixed words) or `edits` (0–20).
// Never collected: product names, barcodes, values, search text, family data, photos or free text.
import { z } from "zod";

/** Completed useful actions (saved_reopened counts as a revisit, not a decision). */
export const USEFUL = ["scan_confirmed", "compare_done", "food_logged", "alternative_saved", "bill_items_confirmed", "saved_reopened"] as const;
/** Passive / process events: never counted as useful. */
export const PASSIVE = ["app_open", "scan_started", "scan_abandoned", "portion_changed", "compare_started", "alternatives_opened", "connect_opened", "share_opened", "reminder_opened", "bill_summary_viewed", "retail_bill_read"] as const;
export const EVENT_NAMES = [...USEFUL, ...PASSIVE] as const;
export type EventName = (typeof EVENT_NAMES)[number];
export const isUseful = (e: string) => (USEFUL as readonly string[]).includes(e);

/** The only `step` words, per event. */
export const STEPS = {
  saved_reopened: ["recent", "saved", "comparison", "alternative"],
  scan_abandoned: ["capture", "reading", "review"],
  reminder_opened: ["confirm", "log", "compare", "profile"],
} as const satisfies Partial<Record<EventName, readonly string[]>>;
export type StepFor<E extends EventName> = E extends keyof typeof STEPS ? (typeof STEPS)[E][number] : never;

const HOUR = /^\d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z$/;
export const EventZ = z
  .strictObject({
    id: z.string().uuid(),
    e: z.enum(EVENT_NAMES),
    h: z.string().regex(HOUR),
    v: z.string().regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/),
    p: z.enum(["web", "android"]),
    l: z.enum(["en", "kn"]),
    step: z.string().max(20).optional(),
    edits: z.number().int().min(0).max(20).optional(),
  })
  .superRefine((x, ctx) => {
    const allowed = (STEPS as Partial<Record<string, readonly string[]>>)[x.e];
    if (x.step !== undefined && !allowed?.includes(x.step)) ctx.addIssue({ code: "custom", message: "step not allowed for this event" });
    if (x.edits !== undefined && x.e !== "scan_confirmed") ctx.addIssue({ code: "custom", message: "edits only on scan_confirmed" });
  });
export type UsageEvent = z.infer<typeof EventZ>;

/** 32 random bytes, base64url (43 characters). */
const KEY = /^[A-Za-z0-9_-]{43}$/;
export const BatchZ = z.strictObject({ id: z.string().uuid(), key: z.string().regex(KEY), first: z.boolean().optional(), events: z.array(EventZ).min(1).max(100) });
export const MineZ = z.strictObject({ id: z.string().uuid(), key: z.string().regex(KEY), action: z.enum(["export", "delete"]) });

export const MAX_AGE_MS = 8 * 86_400_000;
/** The hour must be within the last 8 days and not in the future. */
export function hourOk(h: string, now = Date.now()): boolean {
  const t = Date.parse(h);
  return Number.isFinite(t) && t <= now && now - t <= MAX_AGE_MS;
}
export const hourOf = (d: Date) => `${d.toISOString().slice(0, 13)}:00:00.000Z`;
