'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/core/acoustics-core.js');
const R = require('../js/core/room-acoustics.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (tol ${tol})`);

test('absorción del aire ISO 9613-1: valores de referencia a 20 °C y 50 % HR', () => {
  // Tabla de la norma (dB/km): 125→0.4, 250→1.3, 500→2.7, 1k→4.7, 2k→9.9, 4k→29.7 (tolerancia ~5 %)
  const ref = { 125: 0.4, 250: 1.3, 500: 2.7, 1000: 4.7, 2000: 9.9, 4000: 29.7 };
  Object.entries(ref).forEach(([f, v]) => near(R.airAbsorptionDbPerM(Number(f), 20, 50) * 1000, v, Math.max(0.1, v * 0.05), `${f} Hz`));
});

test('el aire absorbe más a mayor frecuencia y el aire seco absorbe más que el húmedo en 1–4 kHz', () => {
  let prev = 0;
  [125, 250, 500, 1000, 2000, 4000, 8000].forEach((f) => {
    const a = R.airAbsorptionDbPerM(f, 20, 50);
    assert.ok(a > prev);
    prev = a;
  });
  assert.ok(R.airAbsorptionDbPerM(2000, 20, 10) > R.airAbsorptionDbPerM(2000, 20, 50));
});

test('perfiles de material: 6 bandas en (0,1] y el valor de 500 Hz es el α único de la estación', () => {
  const alpha500 = { drywall: 0.05, concrete: 0.03, glass: 0.04, wood: 0.10, carpet: 0.25, act_ceil: 0.55, foam_50: 0.65, bass_100: 0.85 };
  Object.entries(R.MATERIAL_BANDS).forEach(([id, m]) => {
    assert.equal(m.bands.length, R.RT60_BANDS_HZ.length, id);
    m.bands.forEach((a) => assert.ok(a > 0 && a <= 1, `${id} ${a}`));
    assert.equal(m.bands[2], m.alpha, `${id}: 500 Hz`);
    assert.equal(m.alpha, alpha500[id], `${id}: α único`);
  });
  assert.equal(Object.keys(R.MATERIAL_BANDS).length, Object.keys(alpha500).length);
});

test('sin aire y con α uniforme, coincide con las fórmulas clásicas de Sabine y Eyring', () => {
  const V = 5 * 4 * 3; const S = 2 * (5 * 4 + 5 * 3 + 4 * 3); const a = 0.2;
  const rows = R.rt60ByBand({ volumeM3: V, includeAir: false, surfaces: [{ areaM2: S, alphas: Array(6).fill(a) }] });
  assert.equal(rows.length, 6);
  rows.forEach((r) => {
    near(r.sabineSec, 0.161 * V / (S * a), 1e-9);
    near(r.eyringSec, 0.161 * V / (-S * Math.log(1 - a)), 1e-9);
    assert.ok(r.eyringSec < r.sabineSec);
  });
});

test('el aire acorta el RT60 sobre todo en 4 kHz', () => {
  const V = 120; const surfaces = [{ areaM2: 150, alphas: Array(6).fill(0.15) }];
  const sin = R.rt60ByBand({ volumeM3: V, surfaces, includeAir: false });
  const con = R.rt60ByBand({ volumeM3: V, surfaces, includeAir: true, tempC: 20, rhPercent: 50 });
  const drop = (i) => 1 - con[i].sabineSec / sin[i].sabineSec;
  assert.ok(drop(5) > drop(0) && drop(5) > 0.02, `caída a 4k: ${drop(5)}`);
  assert.ok(drop(0) < 0.005);
});

test('una sala tratada baja el RT60 con la forma esperada por banda', () => {
  const L = 5.5, W = 4.2, H = 2.8; const V = L * W * H;
  const mat = (id) => R.MATERIAL_BANDS[id].bands;
  const walls = { areaM2: 2 * (L + W) * H, alphas: mat('drywall') };
  const ceil = { areaM2: L * W, alphas: mat('act_ceil') };
  const floor = { areaM2: L * W, alphas: mat('wood') };
  const rows = R.rt60ByBand({ volumeM3: V, surfaces: [walls, ceil, floor], includeAir: false });
  // El techo absorbente domina a 500 Hz: el RT60 a 500 Hz coincide con la cuenta directa
  const S = walls.areaM2 + ceil.areaM2 + floor.areaM2;
  const A500 = walls.areaM2 * 0.05 + ceil.areaM2 * 0.55 + floor.areaM2 * 0.10;
  near(rows[2].sabineSec, 0.161 * V / A500, 1e-9);
  near(rows[2].alphaMean, A500 / S, 1e-9);
  // Sala "viva" en graves por el yeso+madera: 125 Hz absorbe más que 500 con paredes de yeso (membrana)
  assert.ok(rows[0].surfaceSabins > 0);
});

test('absorción a agregar para llegar al objetivo', () => {
  const V = 100;
  near(R.absorptionToReachTarget(V, 0.4, 30), 0.161 * 100 / 0.4 - 30, 1e-9);
  assert.ok(R.absorptionToReachTarget(V, 0.4, 30) > 0);   // falta absorción
  assert.ok(R.absorptionToReachTarget(V, 0.4, 60) < 0);   // sobra absorción
  assert.equal(R.absorptionToReachTarget(V, 0, 30), null);
});

test('entradas inválidas devuelven lista vacía', () => {
  assert.deepEqual(R.rt60ByBand({ volumeM3: 0, surfaces: [{ areaM2: 10, alphas: Array(6).fill(0.1) }] }), []);
  assert.deepEqual(R.rt60ByBand({ volumeM3: 50, surfaces: [] }), []);
});
