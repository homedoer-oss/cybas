let audioCtx: AudioContext | null = null;
let muted = localStorage.getItem("cb_muted") === "1";

function ctx(): AudioContext | null {
  if (muted) return null;
  if (!audioCtx && typeof window !== "undefined") {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) audioCtx = new AudioCtor();
  }
  if (audioCtx?.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq: number, endFreq: number, durationSec: number, type: OscillatorType, gainVal = 0.08) {
  const c = ctx();
  if (!c) return;
  const now = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + durationSec);
}

export function isSoundMuted(): boolean {
  return muted;
}

export function toggleSoundMute(): boolean {
  muted = !muted;
  localStorage.setItem("cb_muted", muted ? "1" : "0");
  return muted;
}

export function playCollectSfx(): void {
  tone(520, 980, 0.14, "triangle", 0.09);
}

export function playUpgradeSfx(): void {
  tone(380, 760, 0.16, "sine", 0.08);
  window.setTimeout(() => tone(620, 1140, 0.12, "triangle", 0.06), 70);
}

export function playLaserSfx(): void {
  tone(780, 210, 0.08, "sawtooth", 0.04);
}

export function playSkillSfx(): void {
  tone(260, 880, 0.22, "square", 0.06);
}

export function playVictorySfx(): void {
  tone(440, 554, 0.12, "triangle", 0.08);
  window.setTimeout(() => tone(554, 659, 0.12, "triangle", 0.08), 110);
  window.setTimeout(() => tone(659, 880, 0.24, "triangle", 0.09), 220);
}
