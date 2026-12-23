/** Keep in sync with CHAT_RINGTONES in backend/src/modules/auth/auth.routes.ts */
export const RINGTONE_IDS = ["classic", "nokia", "marimba", "chime", "pulse"] as const;

export type RingtoneId = (typeof RINGTONE_IDS)[number];

/** Unknown and retired ids fall back to the classic ring. */
export function normalizeRingtone(id?: string | null): RingtoneId {
  return RINGTONE_IDS.find((tone) => tone === id) ?? "classic";
}

type Note = { at: number; freq: number; dur: number };

type Voice = {
  type: OscillatorType;
  /** [multiple of the note's pitch, level]. Upper partials carry on small phone speakers. */
  partials: [number, number][];
  /** Struck notes fade from the start; held notes keep their level until the end. */
  struck: boolean;
  level: number;
};

type Ringtone = { voice: Voice; notes: Note[]; loopMs: number };

const N = {
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  G5: 783.99,
  Gs5: 830.61,
  A5: 880,
  B5: 987.77,
  C6: 1046.5,
  Cs6: 1108.73,
  D6: 1174.66,
  E6: 1318.51,
  G6: 1567.98,
} as const;

/** One burst of an old telephone bell: two gongs struck in quick turns. */
function bellBurst(start: number): Note[] {
  return Array.from({ length: 10 }, (_, i) => ({
    at: start + i * 0.045,
    freq: i % 2 ? 1320 : 1050,
    dur: 0.09,
  }));
}

function beeps(start: number): Note[] {
  return [0, 0.14, 0.28].map((at, i) => ({
    at: start + at,
    freq: i === 2 ? N.G6 : N.C6,
    dur: 0.1,
  }));
}

const TONES: Record<RingtoneId, Ringtone> = {
  classic: {
    voice: { type: "triangle", partials: [[1, 1], [2.4, 0.35]], struck: true, level: 0.6 },
    notes: [...bellBurst(0), ...bellBurst(0.65)],
    loopMs: 2800,
  },
  nokia: {
    voice: { type: "square", partials: [[1, 1]], struck: false, level: 0.3 },
    notes: [
      { at: 0, freq: N.E6, dur: 0.14 },
      { at: 0.15, freq: N.D6, dur: 0.14 },
      { at: 0.3, freq: N.Fs5, dur: 0.28 },
      { at: 0.6, freq: N.Gs5, dur: 0.28 },
      { at: 0.9, freq: N.Cs6, dur: 0.14 },
      { at: 1.05, freq: N.B5, dur: 0.14 },
      { at: 1.2, freq: N.D5, dur: 0.28 },
      { at: 1.5, freq: N.E5, dur: 0.28 },
      { at: 1.8, freq: N.B5, dur: 0.14 },
      { at: 1.95, freq: N.A5, dur: 0.14 },
      { at: 2.1, freq: N.Cs5, dur: 0.28 },
      { at: 2.4, freq: N.E5, dur: 0.28 },
      { at: 2.7, freq: N.A5, dur: 0.6 },
    ],
    loopMs: 4300,
  },
  marimba: {
    voice: { type: "sine", partials: [[1, 1], [4, 0.3]], struck: true, level: 0.7 },
    notes: [
      { at: 0, freq: N.G5, dur: 0.4 },
      { at: 0.16, freq: N.C6, dur: 0.4 },
      { at: 0.32, freq: N.E6, dur: 0.45 },
      { at: 0.56, freq: N.C6, dur: 0.4 },
      { at: 0.8, freq: N.G5, dur: 0.4 },
      { at: 0.96, freq: N.C6, dur: 0.4 },
      { at: 1.12, freq: N.G6, dur: 0.45 },
      { at: 1.36, freq: N.E6, dur: 0.6 },
    ],
    loopMs: 2600,
  },
  chime: {
    voice: { type: "sine", partials: [[1, 1], [2, 0.4], [3, 0.2]], struck: true, level: 0.55 },
    notes: [
      { at: 0, freq: N.E6, dur: 0.9 },
      { at: 0.3, freq: N.C6, dur: 0.9 },
      { at: 0.6, freq: N.G5, dur: 0.9 },
      { at: 0.9, freq: N.C6, dur: 1.3 },
    ],
    loopMs: 3000,
  },
  pulse: {
    voice: { type: "triangle", partials: [[1, 1], [2, 0.4]], struck: false, level: 0.6 },
    notes: [...beeps(0), ...beeps(0.6)],
    loopMs: 2000,
  },
};

const SILENT = 0.0001;

export function playRingtoneOnce(audioCtx: AudioContext, id: RingtoneId = "classic") {
  const { voice, notes } = TONES[id];
  const now = audioCtx.currentTime + 0.02;

  // Evens out overlapping notes so the tone can be loud without crackling
  const limiter = audioCtx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  limiter.connect(audioCtx.destination);

  for (const note of notes) {
    const start = now + note.at;
    const end = start + note.dur;
    for (const [multiple, partialLevel] of voice.partials) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const peak = voice.level * partialLevel;
      osc.type = voice.type;
      osc.frequency.value = note.freq * multiple;
      gain.gain.setValueAtTime(SILENT, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
      if (!voice.struck) gain.gain.setValueAtTime(peak, end - 0.03);
      gain.gain.exponentialRampToValueAtTime(SILENT, end);
      osc.connect(gain);
      gain.connect(limiter);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  }
}

/** How long one play lasts, without the pause before it repeats. */
export function ringtoneLengthMs(id: RingtoneId): number {
  return Math.max(...TONES[id].notes.map((note) => note.at + note.dur)) * 1000;
}

export function ringtoneLoopMs(id: RingtoneId): number {
  return TONES[id].loopMs;
}
