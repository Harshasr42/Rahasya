"use client";
// The beep and buzz after a scan. High and short: counted. Low and longer: look at the screen (no price, bad code).
let ctx: AudioContext | null = null;

export function scanFeedback(ok: boolean): void {
  navigator.vibrate?.(ok ? 60 : [120, 60, 120]);
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const at = ctx.currentTime;
    const tone = ctx.createOscillator();
    const volume = ctx.createGain();
    tone.frequency.value = ok ? 1050 : 260;
    volume.gain.setValueAtTime(0.25, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + (ok ? 0.12 : 0.35));
    tone.connect(volume).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + (ok ? 0.12 : 0.35));
  } catch {
    /* no sound on this device: the screen shows the same thing */
  }
}
