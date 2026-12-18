export const RINGTONE_IDS = [
  "classic",
  "pulse",
  "chime",
  "marimba",
  "radar",
  "soft",
  "nokia",
  "nokia_sms",
  "nokia_keypad",
  "nokia_alarm",
  "nokia_tri",
] as const;

export type RingtoneId = (typeof RINGTONE_IDS)[number];

export type RingtoneOption = {
  id: RingtoneId;
  label: string;
  hint: string;
};

export const RINGTONES: RingtoneOption[] = [
  { id: "classic", label: "Classic", hint: "Double phone ring" },
  { id: "nokia", label: "Nokia Tune", hint: "Iconic Grande Valse melody" },
  { id: "nokia_sms", label: "Nokia SMS", hint: "Old handset message beep" },
  { id: "nokia_keypad", label: "Nokia Keypad", hint: "T9 keypad chirps" },
  { id: "nokia_alarm", label: "Nokia Alarm", hint: "Sharp square wake-up" },
  { id: "nokia_tri", label: "Nokia Tri-tone", hint: "Three-step phone alert" },
  { id: "pulse", label: "Pulse", hint: "Quick modern beeps" },
  { id: "chime", label: "Chime", hint: "Bright two-note alert" },
  { id: "marimba", label: "Marimba", hint: "Soft melodic notes" },
  { id: "radar", label: "Radar", hint: "Sweeping ping" },
  { id: "soft", label: "Soft", hint: "Gentle low tone" },
];

export function normalizeRingtone(id?: string | null): RingtoneId {
  if (id && (RINGTONE_IDS as readonly string[]).includes(id)) {
    return id as RingtoneId;
  }
  return "classic";
}

type ToneHit = {
  offset: number;
  freq: number;
  dur?: number;
  type?: OscillatorType;
  gain?: number;
};

/** Approx note → Hz helpers for Nokia-style melodies */
const N = {
  E5: 659.25,
  D5: 587.33,
  Fs5: 739.99,
  Gs5: 830.61,
  Cs6: 1108.73,
  B5: 987.77,
  D6: 1174.66,
  E6: 1318.51,
  A5: 880.0,
  G5: 783.99,
  C6: 1046.5,
  A4: 440.0,
  C5: 523.25,
  E4: 329.63,
} as const;

function patternFor(id: RingtoneId): ToneHit[] {
  switch (id) {
    case "pulse":
      return [
        { offset: 0, freq: 740, dur: 0.1, type: "square", gain: 0.08 },
        { offset: 0.16, freq: 740, dur: 0.1, type: "square", gain: 0.08 },
        { offset: 0.32, freq: 740, dur: 0.1, type: "square", gain: 0.08 },
      ];
    case "chime":
      return [
        { offset: 0, freq: 1046, dur: 0.22, type: "sine", gain: 0.14 },
        { offset: 0.2, freq: 1318, dur: 0.35, type: "sine", gain: 0.12 },
      ];
    case "marimba":
      return [
        { offset: 0, freq: 523, dur: 0.28, type: "triangle", gain: 0.14 },
        { offset: 0.22, freq: 659, dur: 0.28, type: "triangle", gain: 0.13 },
        { offset: 0.44, freq: 784, dur: 0.4, type: "triangle", gain: 0.12 },
      ];
    case "radar":
      return [
        { offset: 0, freq: 620, dur: 0.55, type: "sine", gain: 0.11 },
        { offset: 0.08, freq: 980, dur: 0.45, type: "sine", gain: 0.08 },
      ];
    case "soft":
      return [
        { offset: 0, freq: 440, dur: 0.4, type: "sine", gain: 0.1 },
        { offset: 0.45, freq: 494, dur: 0.45, type: "sine", gain: 0.09 },
      ];
    case "nokia": {
      // Classic Nokia Tune (Grande Valse) — tinny mono melody
      const notes: { f: number; t: number; d: number }[] = [
        { f: N.E5, t: 0, d: 0.14 },
        { f: N.D5, t: 0.15, d: 0.14 },
        { f: N.Fs5, t: 0.3, d: 0.14 },
        { f: N.Gs5, t: 0.45, d: 0.28 },
        { f: N.Cs6, t: 0.78, d: 0.14 },
        { f: N.B5, t: 0.93, d: 0.14 },
        { f: N.D6, t: 1.08, d: 0.14 },
        { f: N.E6, t: 1.23, d: 0.28 },
        { f: N.B5, t: 1.56, d: 0.14 },
        { f: N.A5, t: 1.71, d: 0.14 },
        { f: N.Cs6, t: 1.86, d: 0.14 },
        { f: N.E6, t: 2.01, d: 0.28 },
        { f: N.A5, t: 2.34, d: 0.42 },
      ];
      return notes.map((n) => ({
        offset: n.t,
        freq: n.f,
        dur: n.d,
        type: "square" as OscillatorType,
        gain: 0.07,
      }));
    }
    case "nokia_sms":
      // Short dual “message received” chirp
      return [
        { offset: 0, freq: N.E6, dur: 0.08, type: "square", gain: 0.09 },
        { offset: 0.1, freq: N.C6, dur: 0.1, type: "square", gain: 0.08 },
        { offset: 0.28, freq: N.E6, dur: 0.08, type: "square", gain: 0.09 },
        { offset: 0.38, freq: N.C6, dur: 0.12, type: "square", gain: 0.08 },
      ];
    case "nokia_keypad":
      // Ascending keypad / T9 taps
      return [
        { offset: 0, freq: N.C5, dur: 0.06, type: "square", gain: 0.07 },
        { offset: 0.1, freq: N.E5, dur: 0.06, type: "square", gain: 0.07 },
        { offset: 0.2, freq: N.G5, dur: 0.06, type: "square", gain: 0.07 },
        { offset: 0.3, freq: N.C6, dur: 0.06, type: "square", gain: 0.07 },
        { offset: 0.45, freq: N.E6, dur: 0.08, type: "square", gain: 0.08 },
        { offset: 0.7, freq: N.G5, dur: 0.06, type: "square", gain: 0.06 },
        { offset: 0.8, freq: N.E5, dur: 0.06, type: "square", gain: 0.06 },
        { offset: 0.9, freq: N.C5, dur: 0.08, type: "square", gain: 0.07 },
      ];
    case "nokia_alarm":
      // Sharp repeating alarm (old Nokia wake-up vibe)
      return [
        { offset: 0, freq: 880, dur: 0.12, type: "square", gain: 0.1 },
        { offset: 0.14, freq: 880, dur: 0.12, type: "square", gain: 0.1 },
        { offset: 0.28, freq: 880, dur: 0.12, type: "square", gain: 0.1 },
        { offset: 0.55, freq: 1175, dur: 0.12, type: "square", gain: 0.1 },
        { offset: 0.69, freq: 1175, dur: 0.12, type: "square", gain: 0.1 },
        { offset: 0.83, freq: 1175, dur: 0.12, type: "square", gain: 0.1 },
      ];
    case "nokia_tri":
      // Classic three-step ascending phone alert
      return [
        { offset: 0, freq: N.A4, dur: 0.18, type: "square", gain: 0.09 },
        { offset: 0.2, freq: N.C5, dur: 0.18, type: "square", gain: 0.09 },
        { offset: 0.4, freq: N.E5, dur: 0.28, type: "square", gain: 0.1 },
        { offset: 0.85, freq: N.A4, dur: 0.18, type: "square", gain: 0.09 },
        { offset: 1.05, freq: N.C5, dur: 0.18, type: "square", gain: 0.09 },
        { offset: 1.25, freq: N.E5, dur: 0.32, type: "square", gain: 0.1 },
      ];
    case "classic":
    default:
      return [
        { offset: 0, freq: 920, dur: 0.16, type: "triangle", gain: 0.16 },
        { offset: 0.18, freq: 780, dur: 0.16, type: "triangle", gain: 0.14 },
        { offset: 0.55, freq: 920, dur: 0.16, type: "triangle", gain: 0.16 },
        { offset: 0.73, freq: 780, dur: 0.16, type: "triangle", gain: 0.14 },
      ];
  }
}

export function playRingtoneOnce(
  audioCtx: AudioContext,
  id: RingtoneId = "classic",
) {
  const now = audioCtx.currentTime;
  for (const hit of patternFor(id)) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const dur = hit.dur ?? 0.16;
    osc.type = hit.type || "triangle";
    osc.frequency.setValueAtTime(hit.freq, now + hit.offset);
    if (id === "radar") {
      osc.frequency.linearRampToValueAtTime(
        hit.freq * 1.35,
        now + hit.offset + dur,
      );
    }
    const peak = hit.gain ?? 0.12;
    gain.gain.setValueAtTime(0.0001, now + hit.offset);
    gain.gain.exponentialRampToValueAtTime(peak, now + hit.offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      now + hit.offset + dur,
    );
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now + hit.offset);
    osc.stop(now + hit.offset + dur + 0.02);
  }
}

export function ringtoneLoopMs(id: RingtoneId): number {
  switch (id) {
    case "pulse":
      return 1600;
    case "chime":
      return 2200;
    case "marimba":
      return 2600;
    case "radar":
      return 2400;
    case "soft":
      return 2500;
    case "nokia":
      return 3600;
    case "nokia_sms":
      return 2000;
    case "nokia_keypad":
      return 2200;
    case "nokia_alarm":
      return 2000;
    case "nokia_tri":
      return 2800;
    case "classic":
    default:
      return 2800;
  }
}
