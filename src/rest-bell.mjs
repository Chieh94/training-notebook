// Each mode of the metal bell rings at its own frequency and decay rate.
const modes = [
  { hz: 830, peak: 0.42, decay: 0.85 },
  { hz: 1543, peak: 0.29, decay: 0.62 },
  { hz: 2281, peak: 0.16, decay: 0.39 },
  { hz: 3419, peak: 0.08, decay: 0.19 },
];

export function playRestBell(context) {
  const firstStrike = context.currentTime;
  for (const offset of [0, 0.49, 0.98]) {
    const start = firstStrike + offset;
    for (const { hz, peak, decay } of modes) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(peak * 0.32, start + decay * 0.32);
      gain.gain.exponentialRampToValueAtTime(0.001, start + decay);
      gain.gain.linearRampToValueAtTime(0, start + decay + 0.01);
      tone.connect(gain);
      gain.connect(context.destination);
      tone.onended = () => { tone.disconnect(); gain.disconnect(); };
      tone.start(start);
      tone.stop(start + decay + 0.01);
    }
  }
}
