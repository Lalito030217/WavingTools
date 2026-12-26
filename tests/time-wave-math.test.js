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

// ---------------------------------------------------------------------------------------
// Sub–altavoz con LR4, PA con retardo, temperatura
// ---------------------------------------------------------------------------------------
const Room = require('../js/core/room-acoustics.js');

test('LR4 complejo: la magnitud coincide con la fórmula del núcleo de Room y cada rama vale −6 dB en fc', () => {
  [30, 80, 160, 400].forEach((f) => {
    const lp = T.lr4Complex(f, 80, 'low');
    const hp = T.lr4Complex(f, 80, 'high');
    near(Math.hypot(lp.re, lp.im), Room.linkwitzRiley4(f, 80, 'low'), 1e-9, `LP ${f}`);
    near(Math.hypot(hp.re, hp.im), Room.linkwitzRiley4(f, 80, 'high'), 1e-9, `HP ${f}`);
  });
  const lp = T.lr4Complex(80, 80, 'low');
  near(20 * Math.log10(Math.hypot(lp.re, lp.im)), -6.0206, 1e-3);
});

test('LR4: pasa-bajos y pasa-altos están en fase (suma plana sin retardos)', () => {
  const f = T.logFrequencies(20, 2000, 200);
  const db = T.subMainSumDb(f, { fcHz: 80 });
  db.forEach((v) => near(v, 0, 1e-6));
});

test('un retardo igual en ambos caminos no cambia la suma', () => {
  const f = T.logFrequencies(20, 2000, 100);
  const db = T.subMainSumDb(f, { fcHz: 100, subDelayMs: 7, mainDelayMs: 7 });
  db.forEach((v) => near(v, 0, 1e-6));
});

test('desalineación de medio período en fc con polaridad normal cancela; invertir el sub lo arregla', () => {
  const fc = 100; // período 10 ms → medio período = 5 ms
  const bad = T.subMainSumDb([fc], { fcHz: fc, subDelayMs: 5 })[0];
  assert.ok(bad < -40, `suma ${bad}`);
  const fixed = T.subMainSumDb([fc], { fcHz: fc, subDelayMs: 5, invertSub: true })[0];
  near(fixed, 0, 1e-6);
});

test('suma en fc con desfase τ vale 20·log10|cos(π·fc·τ)| (ramas iguales en magnitud)', () => {
  const fc = 80;
  [0.5, 1, 2, 3].forEach((tauMs) => {
    const v = T.subMainSumDb([fc], { fcHz: fc, subDelayMs: tauMs })[0];
    // |0.5·e^(-jθ) + 0.5| = |cos(θ/2)| con θ = 2π·fc·τ
    near(v, 20 * Math.log10(Math.abs(Math.cos(Math.PI * fc * tauMs / 1000))), 1e-6, `τ=${tauMs}`);
  });
});

test('subMainAlignment: sub más lejos que el principal → el sub llega tarde, hay que retrasar el principal', () => {
  const c = 343;
  const r = T.subMainAlignment({ distSubM: 4.43, distMainM: 3.0, fcHz: 80, cMps: c });
  near(r.geometricMs, (1.43 / c) * 1000, 1e-9);
  assert.equal(r.toAddTo, 'main');
  near(r.toAddMs, r.geometricMs, 1e-9);
  // Al aplicar el retardo recomendado, la suma en fc vuelve a ~0 dB
  const r2 = T.subMainAlignment({ distSubM: 4.43, distMainM: 3.0, fcHz: 80, cMps: c, mainDelayMs: r.toAddMs });
  near(r2.residualMs, 0, 1e-9);
  near(r2.sumAtFcDb, 0, 1e-6);
});

test('subMainAlignment: sub más cerca → se retrasa el sub; invertHelps con medio período de error', () => {
  const r = T.subMainAlignment({ distSubM: 2, distMainM: 3, fcHz: 100, cMps: 343 });
  assert.equal(r.toAddTo, 'sub');
  const half = T.subMainAlignment({ distSubM: 3, distMainM: 3, fcHz: 100, cMps: 343, subDelayMs: 5 });
  assert.equal(half.invertHelps, true);
  assert.equal(T.subMainAlignment({ distSubM: 0, distMainM: 3, fcHz: 100, cMps: 343 }), null);
});

test('PA con retardo: 34,3 m a 343 m/s = 100 ms; con Haas se suman 10 ms', () => {
  const r = T.paDelay(34.3, 343, 10);
  near(r.alignedMs, 100, 1e-9);
  near(r.withHaasMs, 110, 1e-9);
  assert.equal(T.paDelay(0, 343), null);
});

test('temperatura: 50 m, +10 °C acorta el viaje unos 2,4 ms; el signo es negativo si sube la temperatura', () => {
  const r = T.temperatureDelayShift(50, 20, 10);
  near(r.cBase, 343.2, 0.3);
  assert.ok(r.shiftMs < 0);
  near(r.shiftMs, -2.42, 0.05);
  assert.ok(T.temperatureDelayShift(50, 20, -10).shiftMs > 0);
});

test('frecuencia de cuarto de período: 1 ms de error ⇒ 250 Hz', () => {
  near(T.freqAtQuarterPeriod(1), 250, 1e-9);
  assert.equal(T.freqAtQuarterPeriod(0), Infinity);
});

test('subMainAlignment con invertSub: "actual" refleja la polaridad elegida y "otra" la contraria', () => {
  const base = { distSubM: 3, distMainM: 3, fcHz: 100, cMps: 343, subDelayMs: 5 };
  const normal = T.subMainAlignment(base);
  const inv = T.subMainAlignment(Object.assign({}, base, { invertSub: true }));
  assert.ok(normal.sumAtFcDb < -40 && normal.invertHelps);
  near(inv.sumAtFcDb, 0, 1e-6);
  assert.equal(inv.invertHelps, false);
  near(inv.sumAtFcOtherDb, normal.sumAtFcDb, 1e-9);
});

test('metrónomo: la duración en negras es coherente con el factor de cada subdivisión', () => {
  T.SUBDIVISIONS.forEach((s) => {
    const [p, q] = T.SUBDIVISION_BEATS[s.id];
    near(p / q, 1 / s.factor, 1e-12, s.id);
  });
});

test('metrónomo: intervalo entre golpes respeta puntillos y tresillos', () => {
  near(T.pulseIntervalMs(120, '1/4'), 500, 1e-9);
  near(T.pulseIntervalMs(120, '1/4.'), 750, 1e-9);
  near(T.pulseIntervalMs(120, '1/4T'), 1000 / 3, 1e-9);
  near(T.pulseIntervalMs(120, '1/8.'), 375, 1e-9);
  near(T.pulseIntervalMs(90, '1/8T'), 60000 / 90 / 3, 1e-9);
  assert.equal(T.pulseIntervalMs(0, '1/4'), null);
  assert.equal(T.pulseIntervalMs(120, 'x'), null);
});

test('metrónomo: ciclo de acento en 4 negras por compás', () => {
  assert.deepEqual(T.accentCycle('1/4', 4), { pulses: 4, cycleBeats: 4, bars: 1 });
  assert.deepEqual(T.accentCycle('1/8', 4), { pulses: 8, cycleBeats: 4, bars: 1 });
  assert.deepEqual(T.accentCycle('1/4T', 4), { pulses: 6, cycleBeats: 4, bars: 1 });
  assert.deepEqual(T.accentCycle('1/4.', 4), { pulses: 8, cycleBeats: 12, bars: 3 });
  assert.deepEqual(T.accentCycle('1/1', 4), { pulses: 1, cycleBeats: 4, bars: 1 });
  assert.deepEqual(T.accentCycle('1/16T', 4), { pulses: 24, cycleBeats: 4, bars: 1 });
});

test('metrónomo: ciclo de acento en otros compases', () => {
  assert.deepEqual(T.accentCycle('1/8.', 3), { pulses: 4, cycleBeats: 3, bars: 1 });
  assert.deepEqual(T.accentCycle('1/2', 3), { pulses: 3, cycleBeats: 6, bars: 2 });
  assert.deepEqual(T.accentCycle('1/4.', 3), { pulses: 2, cycleBeats: 3, bars: 1 });
  assert.equal(T.accentCycle('1/4', 0), null);
});

test('metrónomo: en todo ciclo el acento vuelve a caer exactamente sobre el inicio de un compás', () => {
  Object.keys(T.SUBDIVISION_BEATS).forEach((id) => {
    [2, 3, 4, 5, 6, 7].forEach((bar) => {
      const c = T.accentCycle(id, bar);
      const [p, q] = T.SUBDIVISION_BEATS[id];
      assert.ok(Number.isInteger(c.pulses) && c.pulses >= 1, `${id}/${bar}`);
      assert.equal((c.pulses * p) % q, 0, `${id}/${bar} entero`);
      assert.equal(c.cycleBeats % bar, 0, `${id}/${bar} múltiplo del compás`);
      for (let k = 1; k < c.pulses; k++) assert.notEqual(((k * p) / q) % bar, 0, `${id}/${bar} k=${k}`);
    });
  });
});

test('metrónomo: variantes extra de la calculadora suelta (1/2., 1/32., 1/32T)', () => {
  near(T.pulseIntervalMs(120, '1/2.'), 1500, 1e-9);
  near(T.pulseIntervalMs(120, '1/32.'), 93.75, 1e-9);
  near(T.pulseIntervalMs(120, '1/32T'), 500 / 12 * 1, 1e-9);
  assert.deepEqual(T.accentCycle('1/2.', 4), { pulses: 4, cycleBeats: 12, bars: 3 });
});

test('accentCycle admite compases de media negra (6/8, 7/8)', () => {
  assert.deepEqual(T.accentCycle('1/8', 3), { pulses: 6, cycleBeats: 3, bars: 1 });
  assert.deepEqual(T.accentCycle('1/8', 3.5), { pulses: 7, cycleBeats: 3.5, bars: 1 });
  assert.deepEqual(T.accentCycle('1/4', 4.5), { pulses: 9, cycleBeats: 9, bars: 2 });
  assert.equal(T.accentCycle('1/4T', 3).pulses, 9);
});

test('accentLevel: 6/8 y 7/8 con corcheas marcan grupos 3+3 y 2+2+3', () => {
  const lv = (n, sub, m) => Array.from({ length: n }, (_, i) => T.accentLevel(i, sub, m));
  assert.deepEqual(lv(12, '1/8', '6/8'), [2, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0]);
  assert.deepEqual(lv(14, '1/8', '7/8'), [2, 0, 1, 0, 1, 0, 0, 2, 0, 1, 0, 1, 0, 0]);
  assert.deepEqual(lv(8, '1/4', '4/4'), [2, 0, 0, 0, 2, 0, 0, 0]);
  assert.deepEqual(lv(12, '1/8', '12/8').filter((x) => x > 0).length, 4);
  // tresillo de corcheas en 6/8: 3 golpes por negra → grupo cada 4,5 golpes; solo el inicio del ciclo es agudo
  assert.equal(T.accentLevel(0, '1/8T', '6/8'), 2);
  // negra con puntillo en 6/8 = un golpe por grupo: agudo al inicio del compás, medio en el segundo grupo
  assert.deepEqual(lv(4, '1/4.', '6/8'), [2, 1, 2, 1]);
});

test('METERS: duración y agrupaciones suman el compás', () => {
  for (const m of T.METERS) {
    assert.equal(m.quarters, (m.num * 4) / m.den);
    if (m.groups) assert.equal(m.groups.reduce((a, b) => a + b, 0), m.quarters, m.id);
  }
});
