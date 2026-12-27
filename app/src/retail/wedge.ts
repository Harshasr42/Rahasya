// Keyboard-wedge barcode scanners type the digits as a fast burst of keys, then Enter. This pure parser tells a scan
// from ordinary typing: keys more than GAP_MS apart restart the buffer, and Enter completes a scan only if the burst
// was long enough. A scan can land in a text box: createWedge says what the box held before, so it can be put back.
export const GAP_MS = 50;
export const MIN_LEN = 8;
export const MAX_LEN = 14;

export interface WedgeState {
  buf: string;
  last: number;
}
export const wedgeStart = (): WedgeState => ({ buf: "", last: 0 });

/** Feed one key press. `code` is set only when Enter ends a burst of 8–14 digits typed quickly. */
export function wedgeKey(s: WedgeState, key: string, now: number): { state: WedgeState; code: string | null } {
  const fresh = now - s.last > GAP_MS ? "" : s.buf;
  if (key === "Enter") {
    const ok = fresh.length >= MIN_LEN && fresh.length <= MAX_LEN;
    return { state: { buf: "", last: now }, code: ok ? fresh : null };
  }
  if (/^\d$/.test(key)) return { state: { buf: (fresh + key).slice(0, MAX_LEN + 1), last: now }, code: null };
  return { state: { buf: "", last: now }, code: null };
}

/**
 * Feed every key press with the focused box's text BEFORE that key (null when no box has the focus). When a scan
 * completes, `restore` is what the box held before the scan's first digit.
 */
export function createWedge() {
  let s = wedgeStart();
  let before: string | null = null;
  return (key: string, now: number, text: string | null): { code: string | null; restore: string | null } => {
    const r = wedgeKey(s, key, now);
    s = r.state;
    if (s.buf.length === 1) before = text;
    return r.code ? { code: r.code, restore: before } : { code: null, restore: null };
  };
}

export const isTypingTarget = (el: EventTarget | null): boolean => {
  const e = el as HTMLElement | null;
  return !!e && (e.tagName === "INPUT" || e.tagName === "TEXTAREA" || e.tagName === "SELECT" || e.isContentEditable === true);
};
