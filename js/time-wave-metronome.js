/**
 * WavingTools - Metrónomo de la estación Time/Wave/Phase.
 *
 * - Un golpe por cada subdivisión elegida (respeta puntillos y tresillos).
 * - El primer golpe del ciclo suena más agudo: marca la referencia (ver WavingTimeWave.accentCycle).
 * - En compases compuestos / asimétricos (6/8, 9/8, 12/8, 5/8, 7/8, 5/4, 7/4) el inicio de cada grupo suena con un acento medio.
 * - Se agenda con el reloj de audio (lookahead), no con setInterval, para que el pulso no tiemble.
 */
(function (window) {
  'use strict';

  const TW = window.WavingTimeWave;
  if (!TW) return;

  const LOOKAHEAD_S = 0.12;
  const TICK_MS = 25;
  const FREQ_ACCENT = 1760;
  const FREQ_MID = 1320;
  const FREQ_NORMAL = 1000;

  let ctx = null;
  let timer = null;
  let running = false;
  let nextTime = 0;
  let pulseIndex = 0;
  let params = { bpm: 120, subdivision: '1/4', beatsPerBar: 4, meter: '4/4', muted: false };
  let onPulse = null;

  function click(time, level) {
    const accent = level === 2;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? FREQ_ACCENT : (level === 1 ? FREQ_MID : FREQ_NORMAL), time);
    const peak = accent ? 0.28 : (level === 1 ? 0.2 : 0.14);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peak, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + (accent ? 0.06 : 0.045));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.07);
  }

  function schedule() {
    if (!running || !ctx) return;
    while (nextTime < ctx.currentTime + LOOKAHEAD_S) {
      const intervalMs = TW.pulseIntervalMs(params.bpm, params.subdivision);
      const meter = TW.getMeter(params.meter);
      const cycle = TW.accentCycle(params.subdivision, meter ? meter.quarters : params.beatsPerBar);
      if (!intervalMs || !cycle) { stop(); return; }
      const level = meter ? TW.accentLevel(pulseIndex, params.subdivision, params.meter) : (pulseIndex % cycle.pulses === 0 ? 2 : 0);
      const accent = level === 2;
      if (!params.muted) click(nextTime, level);
      if (onPulse) {
        const delayMs = Math.max(0, (nextTime - ctx.currentTime) * 1000);
        const info = { accent, mid: level === 1, indexInCycle: pulseIndex % cycle.pulses, cycle };
        setTimeout(() => { if (running && onPulse) onPulse(info); }, delayMs);
      }
      pulseIndex += 1;
      nextTime += intervalMs / 1000;
    }
  }

  function start() {
    if (running) return true;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) {
      return false;
    }
    if (!TW.pulseIntervalMs(params.bpm, params.subdivision)) return false;
    running = true;
    pulseIndex = 0;
    nextTime = ctx.currentTime + 0.06;
    schedule();
    timer = setInterval(schedule, TICK_MS);
    return true;
  }

  function stop() {
    running = false;
    if (timer) { clearInterval(timer); timer = null; }
  }

  /** Actualiza BPM, subdivisión y compás. Si cambian la subdivisión o el compás, el ciclo vuelve a empezar. */
  function update(next) {
    const merged = Object.assign({}, params, next);
    if (merged.subdivision !== params.subdivision || merged.beatsPerBar !== params.beatsPerBar || merged.meter !== params.meter) pulseIndex = 0;
    params = merged;
    if (running && !TW.pulseIntervalMs(params.bpm, params.subdivision)) stop();
  }

  window.WavingMetronome = {
    start,
    stop,
    update,
    isRunning: () => running,
    onPulse: (fn) => { onPulse = fn; }
  };
})(window);
