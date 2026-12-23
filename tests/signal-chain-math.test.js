'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const C = require('../js/core/signal-chain-math.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (tol ${tol})`);

// Motor de la estación (IIFE con window) para comprobar que las dos implementaciones no se separen
function loadEngine() {
  const win = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/signal-chain-station-engine.js'), 'utf8'), { window: win, console });
  return win.SignalChainStationEngine;
}

test('resistencia: 15 m de 2,5 mm² OFC a 20 °C ≈ 0,207 ohm (ida y vuelta)', () => {
  near(C.resistanceOhm(15, 2.5, 'OFC', 20), 1.724e-8 * 30 / 2.5e-6, 1e-12);
  near(C.resistanceOhm(15, 2.5, 'OFC', 20), 0.2069, 1e-3);
  assert.equal(C.resistanceOhm(0, 2.5), null);
  assert.equal(C.resistanceOhm(10, 0), null);
});

test('CCA tiene ~62 % más resistencia que OFC y la temperatura la sube', () => {
  const ofc = C.resistanceOhm(10, 1.5, 'OFC', 20);
  const cca = C.resistanceOhm(10, 1.5, 'CCA', 20);
  near(cca / ofc, 2.8 / 1.724, 1e-9);
  assert.ok(C.resistanceOhm(10, 1.5, 'OFC', 60) > ofc);
});

test('coincide con el motor de la estación (resistencia, pérdida, DF, calor)', () => {
  const eng = loadEngine();
  [[15, 2.08, 'OFC', 20, 8, 200, 300], [50, 1.31, 'CCA', 35, 4, 100, 500], [3, 0.823, 'OFC', 5, 16, 400, null]].forEach(([len, area, mat, t, z, df, pw]) => {
    const cable = eng.computeCableResistanceOhm(len, area, mat, t);
    const m = eng.evaluateLoadAndDamping({ resistanceOhm: cable.resistanceOhm, loadOhm: z, ampDf: df, powerWatts: pw });
    const r = C.resistanceOhm(len, area, mat, t);
    near(r, cable.resistanceOhm, 5e-5, 'R');
    near(C.lossDb(cable.resistanceOhm, z), m.lossDb, 0.006, 'dB');
    near(C.effectiveDf(cable.resistanceOhm, z, df), m.effectiveDf, 0.06, 'DF');
    if (pw) near(C.cableHeatW(cable.resistanceOhm, z, pw), m.thermal.cableHeatWatts, 0.006, 'W');
  });
});

test('la lista de calibres está ordenada, y AWG 14 ≈ 2,08 mm²', () => {
  for (let i = 1; i < C.GAUGES.length; i++) assert.ok(C.GAUGES[i].areaMm2 > C.GAUGES[i - 1].areaMm2);
  near(C.GAUGES.find((g) => g.id === 'awg14').areaMm2, 2.08, 0.01);
  near(C.GAUGES.find((g) => g.id === 'awg12').areaMm2, 3.31, 0.01);
});

test('sección mínima: al usarla, la pérdida es exactamente el objetivo', () => {
  [[10, 'OFC', 8, 0.5], [40, 'OFC', 4, 0.25], [25, 'CCA', 8, 1], [100, 'OFC', 4, 0.5]].forEach(([len, mat, z, target]) => {
    const a = C.minimumAreaMm2({ lengthM: len, material: mat, tempC: 20, loadOhm: z, maxLossDb: target });
    const r = C.resistanceOhm(len, a, mat, 20);
    near(Math.abs(C.lossDb(r, z)), target, 1e-9);
  });
  assert.equal(C.minimumAreaMm2({ lengthM: 0, maxLossDb: 0.5 }), null);
});

test('largo máximo y sección mínima son inversas entre sí', () => {
  const a = C.minimumAreaMm2({ lengthM: 37, material: 'OFC', tempC: 25, loadOhm: 4, maxLossDb: 0.5 });
  const l = C.maxLengthM({ areaMm2: a, material: 'OFC', tempC: 25, loadOhm: 4, maxLossDb: 0.5 });
  near(l, 37, 1e-9);
});

test('un valor conocido: 8 ohm y 0,5 dB admiten ≈0,47 ohm de cable', () => {
  near(C.maxResistanceForLoss(8, 0.5), 8 * (Math.pow(10, 0.025) - 1), 1e-12);
  near(C.maxResistanceForLoss(8, 0.5), 0.4745, 1e-3);
});

test('calibre estándar más fino que cumple', () => {
  assert.ok(C.smallestStandardGauge(1.0).areaMm2 >= 1.0);
  assert.equal(C.smallestStandardGauge(2.0).id, 'awg14');
  assert.equal(C.smallestStandardGauge(11), null);
  assert.equal(C.smallestStandardGauge(0), null);
});

test('comparador: más grueso = menos resistencia, menos pérdida, más DF; "passes" sigue el objetivo', () => {
  const rows = C.compareGauges({ lengthM: 20, material: 'OFC', tempC: 20, loadOhm: 8, ampDf: 200, powerW: 300, maxLossDb: 0.25 });
  assert.equal(rows.length, C.GAUGES.length);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].resistanceOhm < rows[i - 1].resistanceOhm);
    assert.ok(Math.abs(rows[i].lossDb) < Math.abs(rows[i - 1].lossDb));
    assert.ok(rows[i].effectiveDf > rows[i - 1].effectiveDf);
  }
  rows.forEach((r) => assert.equal(r.passes, Math.abs(r.lossDb) <= 0.25 + 1e-9));
  assert.ok(rows.some((r) => r.passes) && rows.some((r) => !r.passes));
  const first = rows.find((r) => r.passes);
  const need = C.minimumAreaMm2({ lengthM: 20, material: 'OFC', tempC: 20, loadOhm: 8, maxLossDb: 0.25 });
  assert.equal(C.smallestStandardGauge(need).id, first.id);
  assert.ok(rows[0].heatW > 0);
  assert.equal(C.compareGauges({ lengthM: 20, powerW: null })[0].heatW, null);
  assert.deepEqual(C.compareGauges({ lengthM: 0 }), []);
});
