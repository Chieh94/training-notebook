import test from 'node:test';
import assert from 'node:assert/strict';
import { createRestAlarm, playRestBell } from '../src/rest-bell.mjs';

function audioFixture() {
  const tones = [];
  const gains = [];
  let output = 4;
  const context = {
    currentTime: 4, state: 'running', destination: {},
    getOutputTimestamp() { return { contextTime: output }; },
    createGain() {
      const gain = {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() { this.connected = true; }, disconnect() { this.connected = false; },
      };
      gains.push(gain);
      return gain;
    },
    createOscillator() {
      const tone = {
        frequency: {},
        connect() { this.connected = true; }, disconnect() { this.connected = false; },
        start(time) { this.startTime = time; }, stop(time) { this.stopTime = time; },
      };
      tones.push(tone);
      return tone;
    },
  };
  function advance(renderTime, outputTime = renderTime) {
    context.currentTime = renderTime;
    output = outputTime;
    for (const tone of tones) {
      if (tone.connected && tone.stopTime <= renderTime) tone.onended();
    }
  }
  return { context, tones, gains, advance };
}

test('rest bell is scheduled ahead; only rendered output crossing onset confirms it started', () => {
  const { context, tones, advance } = audioFixture();
  const alarm = createRestAlarm();
  assert.equal(alarm.arm(context, 'beeps', 4000, 1000), true);
  assert.deepEqual(tones.map(tone => Math.round(tone.startTime * 1000)), [7000, 7000, 7280, 7280, 7560, 7560]);
  assert.equal(alarm.hasStarted(4000), false);
  assert.equal(alarm.arm(context, 'beeps', 4000, 2000), true);
  assert.equal(tones.length, 6);
  advance(7.2, 7); // The render clock is ahead of the output device.
  assert.equal(alarm.hasStarted(4000), false);
  advance(7.22, 7.01);
  assert.equal(alarm.hasStarted(4000), true);
  assert.equal(alarm.hasStarted(4001), false);
  context.state = 'interrupted';
  assert.equal(alarm.hasStarted(4000), false);
});

test('extending, changing the saved sound or replacing a frozen bell disconnects old voices before resume', () => {
  const { context, tones, gains, advance } = audioFixture();
  const alarm = createRestAlarm();
  alarm.arm(context, 'beeps', 4000, 1000);
  assert.equal(alarm.arm(context, 'beeps', 34000, 1000), true);
  assert.ok(tones.slice(0, 6).every(tone => !tone.connected && tone.stopTime === 4));
  assert.equal(alarm.arm(context, 'two-tone', 34000, 1000), true);
  assert.ok(tones.slice(6, 12).every(tone => !tone.connected));
  assert.deepEqual(tones.slice(12).map(tone => tone.frequency.value), [880, 1320, 880, 1320]);
  context.state = 'suspended'; // The audio clock is still 4 when the wall deadline passes.
  assert.equal(alarm.hasStarted(34000), false);
  alarm.cancel();
  assert.equal(alarm.endsAt, undefined);
  assert.ok(tones.every(tone => !tone.connected && tone.stopTime === 4));
  assert.ok(gains.every(gain => !gain.connected));
  context.state = 'running'; // The next confirmation unlocks audio.
  assert.equal(alarm.arm(context, 'boxing', 34000, 35000), false);
  assert.equal(alarm.arm(context, 'boxing', 38000, 35000), true);
  advance(5);
  assert.equal(alarm.hasStarted(34000), false);
  assert.equal(alarm.hasStarted(38000), false);
  assert.ok(tones.filter(tone => tone.connected).every(tone => tone.startTime >= 7));
});

test('zero-second rests and previews start immediately; absent output timestamps require a completed note', () => {
  const { context, tones, advance } = audioFixture();
  delete context.getOutputTimestamp;
  const alarm = createRestAlarm();
  assert.equal(alarm.arm(context, 'beeps', 1000, 1000), true);
  assert.equal(tones[0].startTime, 4);
  advance(4.002);
  assert.equal(alarm.hasStarted(1000), false);
  advance(4.18);
  assert.equal(alarm.hasStarted(1000), true);
  alarm.cancel();
  const stopPreview = playRestBell(context, 'two-tone');
  assert.equal(tones.at(-4).startTime, 4.18);
  stopPreview();
  assert.ok(tones.every(tone => !tone.connected));
});

test('an all-zero device timestamp needs a naturally ended note, even when the context says running', () => {
  const { context, advance } = audioFixture();
  context.getOutputTimestamp = () => ({ contextTime: 0, performanceTime: 0 });
  const alarm = createRestAlarm();
  alarm.arm(context, 'beeps', 4000, 1000);
  assert.equal(alarm.hasStarted(4000), false); // The render clock is frozen before onset.
  advance(7.01);
  assert.equal(alarm.hasStarted(4000), false);
  advance(7.18);
  assert.equal(alarm.hasStarted(4000), true);
  // Once the device supplies a real frame timestamp, use its output progress.
  context.getOutputTimestamp = () => ({ contextTime: 7, performanceTime: 9000 });
  assert.equal(alarm.hasStarted(4000), false);
});

test('a partially built audio graph is disconnected when scheduling fails', () => {
  const { context, tones, gains } = audioFixture();
  const create = context.createOscillator;
  context.createOscillator = () => {
    if (tones.length === 2) throw Error('interrupted during setup');
    return create();
  };
  const alarm = createRestAlarm();
  assert.equal(alarm.arm(context, 'boxing', 4000, 1000), false);
  assert.equal(alarm.endsAt, undefined);
  assert.ok(tones.every(tone => !tone.connected && tone.stopTime === 4));
  assert.ok(gains.every(gain => !gain.connected));
});
