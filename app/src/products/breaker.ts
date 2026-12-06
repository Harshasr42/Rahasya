// A small circuit breaker: after `threshold` failures within `windowMs` the source is skipped for `openMs` (so a down
// provider is not hammered and users do not wait on its timeout), then ONE probe is allowed. Pure, clock injected.
export interface Breaker {
  allow(): boolean;
  success(): void;
  failure(): void;
  state(): "closed" | "open" | "half_open";
}

export function createBreaker(o: { threshold?: number; windowMs?: number; openMs?: number; now?: () => number } = {}): Breaker {
  const { threshold = 3, windowMs = 60_000, openMs = 60_000, now = Date.now } = o;
  let fails: number[] = [];
  let openedAt: number | null = null;
  let probing = false;
  const state = (): "closed" | "open" | "half_open" => (openedAt === null ? "closed" : now() - openedAt < openMs ? "open" : "half_open");
  return {
    state,
    allow() {
      const s = state();
      if (s === "closed") return true;
      if (s === "open") return false;
      if (probing) return false; // one probe at a time
      probing = true;
      return true;
    },
    success() {
      fails = [];
      openedAt = null;
      probing = false;
    },
    failure() {
      const t = now();
      if (state() === "half_open") {
        openedAt = t;
        probing = false;
        return;
      }
      fails = [...fails.filter((x) => t - x < windowMs), t];
      if (fails.length >= threshold) openedAt = t;
    },
  };
}
