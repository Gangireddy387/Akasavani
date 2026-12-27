/** Short incoming-message chime. Separate from the video-call ringtone. */

let audioCtx: AudioContext | null = null;
let unlocked = false;
let lastPlayedAt = 0;

function context() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  return audioCtx;
}

/** Browsers block sound until the person has tapped the page. */
export function unlockMessageSound() {
  const ctx = context();
  if (!ctx) return;
  unlocked = true;
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
}

export function playMessageAlert() {
  if (!unlocked) return;
  const now = Date.now();
  if (now - lastPlayedAt < 900) return;
  lastPlayedAt = now;
  const ctx = context();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);

  const start = ctx.currentTime + 0.01;
  const notes = [
    { at: 0, freq: 880, dur: 0.12 },
    { at: 0.14, freq: 1174.66, dur: 0.18 },
  ];
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = start + note.at;
    const t1 = t0 + note.dur;
    osc.type = "sine";
    osc.frequency.value = note.freq;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.18, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }
}
