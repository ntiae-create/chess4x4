let ctx: AudioContext | null = null;
let enabled = true;

export function soundEnabled() {
  return enabled;
}

export function setSoundEnabled(on: boolean) {
  enabled = on;
  if (on) void unlockAudio();
}

export function unlockAudio() {
  if (typeof window === "undefined") return Promise.resolve();
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") return ctx.resume();
  return Promise.resolve();
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, gain: number) {
  if (!ctx || !enabled) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur);
}

export function playMove(capture: boolean) {
  if (!ctx || !enabled) return;
  const at = ctx.currentTime;
  if (capture) tone(170, at, 0.12, "triangle", 0.05);
  else {
    tone(520, at, 0.07, "sine", 0.035);
    tone(700, at + 0.045, 0.07, "sine", 0.02);
  }
}

export function playCheck() {
  if (!ctx || !enabled) return;
  const at = ctx.currentTime;
  tone(640, at, 0.08, "triangle", 0.03);
  tone(860, at + 0.09, 0.12, "triangle", 0.03);
}

export function playEnd() {
  if (!ctx || !enabled) return;
  const at = ctx.currentTime;
  tone(392, at, 0.18, "sine", 0.04);
  tone(523, at + 0.1, 0.22, "sine", 0.04);
  tone(659, at + 0.2, 0.32, "sine", 0.035);
}
