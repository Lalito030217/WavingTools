'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/core/time-wave-math.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (tol ${tol})`);

test('peine con g = 1: pico de +6 dB en k/τ y nulo profundo en (k+½)/τ', () => {
  const tau = 1; // ms → picos en 1000, 2000… Hz; nulos en 500, 1500… Hz
  const [peak, nul] = T.combResponseDb([1000, 500], { delayMs: tau, gainDb: 0 });
  near(peak, 6.0206, 1e-3);
  assert.ok(nul < -100);
});

test('inversión de polaridad intercambia picos y nulos', () => {
  const [a, b] = T.combResponseDb([1000, 500], { delayMs: 1, gainDb: 0, invert: true });
  assert.ok(a < -100);
  near(b, 6.0206, 1e-3);
  const f = T.combFeatures(1, { invert: true, maxHz: 3000 });
  assert.deepEqual(f.nulls.map(Math.round), [1000, 2000, 3000]);
  assert.deepEqual(f.peaks.map(Math.round), [500, 1500, 2500]);
});

test('combFeatures: sin inversión, nulos en (k+½)/τ y espaciado 1/τ', () => {
  const f = T.combFeatures(2, { maxHz: 2000 }); // τ = 2 ms → espaciado 500 Hz
  assert.equal(f.spacingHz, 500);
  assert.deepEqual(f.nulls.map(Math.round), [250, 750, 1250, 1750]);
  assert.deepEqual(f.peaks.map(Math.round), [500, 1000, 1500, 2000]);
  assert.deepEqual(T.combFeatures(0).nulls, []);
});

test('la profundidad del ripple coincide con el máximo menos el mínimo de la curva', () => {
  [-3, -6, -10, -20].forEach((gainDb) => {
    const freqs = T.logFrequencies(20, 20000, 4000);
    const resp = T.combResponseDb(freqs, { delayMs: 0.7, gainDb });
    const measured = Math.max(...resp) - Math.min(...resp);
    near(measured, T.combRippleDb(gainDb), 0.15, `g=${gainDb} dB`);
  });
  assert.equal(T.combRippleDb(0), Infinity);
});

test('el signo del retardo no cambia la magnitud', () => {
  const f = [200, 777, 3100];
  assert.deepEqual(T.combResponseDb(f, { delayMs: 1.3, gainDb: -4 }), T.combResponseDb(f, { delayMs: -1.3, gainDb: -4 }));
});

test('regla 3:1: fuga a ≈ −10 dB y ripple ≈ 5,7 dB con d2 = 3·d1', () => {
  const r = T.threeToOneLeak(0.3, 0.9, 343);
  near(r.leakPathM, 0.3 * Math.sqrt(10), 1e-9);
  near(r.gainDb, -10.0, 1e-9);
  near(r.rippleDb, 20 * Math.log10((1 + 1 / Math.sqrt(10)) / (1 - 1 / Math.sqrt(10))), 1e-9);
  near(r.rippleDb, 5.7, 0.05);
  near(r.delayMs, ((r.leakPathM - 0.3) / 343) * 1000, 1e-12);
});

test('regla 3:1: más separación entre micrófonos, menos ripple', () => {
  const a = T.threeToOneLeak(0.3, 0.45, 343).rippleDb;
  const b = T.threeToOneLeak(0.3, 0.9, 343).rippleDb;
  const c = T.threeToOneLeak(0.3, 1.8, 343).rippleDb;
  assert.ok(a > b && b > c);
  assert.equal(T.threeToOneLeak(0, 1, 343), null);
});

test('tabla rítmica: 120 BPM, negra = 500 ms, corchea = 250 ms, tresillo de negra = 333,33 ms', () => {
  const t = Object.fromEntries(T.tempoTable(120, 48000).map((r) => [r.id, r]));
  near(t['1/4'].delayMs, 500, 1e-9);
  near(t['1/8'].delayMs, 250, 1e-9);
  near(t['1/4T'].delayMs, 1000 / 3, 1e-9);
  near(t['1/4.'].delayMs, 750, 1e-9);
  near(t['1/64'].delayMs, 31.25, 1e-9);
  assert.equal(t['1/4'].samples, 24000);
  near(t['1/4'].freqHz, 2, 1e-9);
  assert.equal(T.tempoTable(0).length, 0);
});

test('latencia de buffer: 256 samples a 48 kHz = 5,33 ms', () => {
  const row = T.bufferLatencyTable(48000).find((r) => r.samples === 256);
  near(row.ms, 5.3333, 1e-3);
  assert.equal(T.bufferLatencyTable(0).length, 0);
});
