const sounds = {
  boxing: {
    strikes: [0, 0.49, 0.98],
    attack: 0.004, bodyFraction: 0.37, bodyLevel: 0.46,
    // Inharmonic partials ring together; higher frequencies die away first.
    notes: [
      { hz: 830, peak: 0.43, decay: 0.85 },
      { hz: 1543, peak: 0.30, decay: 0.62 },
      { hz: 2281, peak: 0.16, decay: 0.39 },
      { hz: 3419, peak: 0.08, decay: 0.19 },
    ],
  },
  beeps: {
    strikes: [0, 0.28, 0.56],
    attack: 0.008, bodyFraction: 0.78, bodyLevel: 0.94,
    notes: [
      { hz: 1160, peak: 0.72, decay: 0.16 },
      { hz: 2320, peak: 0.14, decay: 0.16 },
    ],
  },
  'two-tone': {
    strikes: [0, 0.64],
    attack: 0.008, bodyFraction: 0.48, bodyLevel: 0.70,
    notes: [
      { hz: 880, peak: 0.80, decay: 0.19 },
      { hz: 1320, peak: 0.80, decay: 0.26, offset: 0.21 },
    ],
  },
};

export const DEFAULT_REST_SOUND = 'boxing';
export const REST_SOUND_IDS = Object.freeze(Object.keys(sounds));

function scheduleBell(context, sound, firstStrike) {
  const pattern = REST_SOUND_IDS.includes(sound) ? sounds[sound] : sounds[DEFAULT_REST_SOUND];
  const active = new Map();
  let renderedNote = false;
  function cancel() {
    for (const [tone, gain] of active) {
      tone.onended = null;
      tone.disconnect();
      gain.disconnect();
      try { tone.stop(context.currentTime); } catch { /* Scheduling may have failed before start(). */ }
    }
    active.clear();
  }
  try {
    for (const strike of pattern.strikes) {
      for (const { hz, peak, decay, offset = 0 } of pattern.notes) {
        const start = firstStrike + strike + offset;
        const tone = context.createOscillator();
        const gain = context.createGain();
        active.set(tone, gain);
        tone.frequency.value = hz;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(peak, start + pattern.attack);
        gain.gain.exponentialRampToValueAtTime(peak * pattern.bodyLevel, start + decay * pattern.bodyFraction);
        gain.gain.exponentialRampToValueAtTime(0.001, start + decay);
        gain.gain.linearRampToValueAtTime(0, start + decay + 0.01);
        tone.connect(gain);
        gain.connect(context.destination);
        tone.onended = () => {
          renderedNote = true;
          active.delete(tone);
          tone.disconnect();
          gain.disconnect();
        };
        tone.start(start);
        tone.stop(start + decay + 0.01);
      }
    }
  } catch (error) {
    cancel();
    throw error;
  }
  return { cancel, get renderedNote() { return renderedNote; } };
}

export function playRestBell(context, sound = DEFAULT_REST_SOUND, firstStrike = context.currentTime) {
  return scheduleBell(context, sound, firstStrike).cancel;
}

export function createRestAlarm() {
  let alarm;
  function cancel() {
    alarm?.bell.cancel();
    alarm = undefined;
  }
  function arm(context, sound = DEFAULT_REST_SOUND, endsAt, nowMs = Date.now()) {
    if (alarm && alarm.context === context && alarm.endsAt === endsAt && alarm.sound === sound && context.state === 'running') return true;
    cancel();
    if (context?.state !== 'running' || !Number.isFinite(endsAt) || !Number.isFinite(nowMs) || endsAt < nowMs) return false;
    const onset = context.currentTime + (endsAt - nowMs) / 1000;
    try {
      alarm = { context, sound, endsAt, onset, bell: scheduleBell(context, sound, onset) };
      return true;
    } catch { return false; }
  }
  function hasStarted(endsAt) {
    if (!alarm || alarm.endsAt !== endsAt) return false;
    const { context, onset, bell } = alarm;
    if (context.state !== 'running' || context.currentTime <= onset) return false;
    try {
      const stamp = context.getOutputTimestamp?.();
      const outputTime = stamp?.contextTime;
      // Both fields are zero before an output device reports its first frame.
      if (Number.isFinite(outputTime) && (outputTime > 0 || stamp.performanceTime > 0)) return outputTime > onset;
    } catch { /* Some outputs do not expose the hardware timestamp. */ }
    // Without an output clock, wait for the first naturally completed note.
    return bell.renderedNote;
  }
  return { arm, cancel, hasStarted, get endsAt() { return alarm?.endsAt; } };
}
