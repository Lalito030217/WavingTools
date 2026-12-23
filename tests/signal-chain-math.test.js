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

test('cargas: paralelo, serie y serie-paralelo', () => {
  near(C.combineLoads({ zEach: 8, count: 2, wiring: 'parallel' }).totalOhm, 4, 1e-12);
  near(C.combineLoads({ zEach: 8, count: 4, wiring: 'parallel' }).totalOhm, 2, 1e-12);
  near(C.combineLoads({ zEach: 8, count: 2, wiring: 'series' }).totalOhm, 16, 1e-12);
  near(C.combineLoads({ zEach: 8, count: 4, wiring: 'seriesParallel' }).totalOhm, 8, 1e-12);
  near(C.combineLoads({ zEach: 4, count: 6, wiring: 'seriesParallel' }).totalOhm, 6, 1e-12);
  assert.equal(C.combineLoads({ zEach: 8, count: 1, wiring: 'series' }).totalOhm, 8);
  assert.equal(C.combineLoads({ zEach: 0, count: 2 }), null);
});

test('serie-paralelo con cantidad impar o < 4 cae a paralelo y lo avisa', () => {
  const r = C.combineLoads({ zEach: 8, count: 3, wiring: 'seriesParallel' });
  assert.equal(r.fallback, true);
  assert.equal(r.wiring, 'parallel');
  near(r.totalOhm, 8 / 3, 1e-12);
  assert.equal(C.combineLoads({ zEach: 8, count: 2, wiring: 'parallel' }).fallback, false);
});

test('reparto de potencia: cada parlante recibe 1/N', () => {
  near(C.combineLoads({ zEach: 8, count: 4, wiring: 'parallel' }).powerShare, 0.25, 1e-12);
});

test('modelo de parlante: pico en fs ≈ Re(1+Qms/Qes), baja y sube con Le', () => {
  const m = C.defaultSpeakerModel(8);
  const zfs = C.speakerImpedance(m.fs, m);
  near(zfs.re, m.re * (1 + m.qms / m.qes), 1e-6);
  near(zfs.im, 2 * Math.PI * m.fs * m.leH, 1e-6);
  const z20k = C.speakerImpedance(20000, m);
  assert.ok(Math.hypot(z20k.re, z20k.im) > m.re * 1.5, 'a 20 kHz domina la inductancia');
});

test('respuesta: sin cable (R=0, L=0) y DF enorme es plana', () => {
  const r = C.responseThroughCable({ resistanceOhm: 0, lengthM: 10, inductanceUhPerM: 0, ampDf: 1e9, zNominal: 8 });
  assert.ok(r.maxDb < 1e-6 && r.minDb > -1e-6);
});

test('respuesta: a baja frecuencia coincide con el divisor resistivo y con la fórmula de pérdida', () => {
  const R = 0.3;
  const r = C.responseThroughCable({ resistanceOhm: R, lengthM: 20, inductanceUhPerM: 0, ampDf: 1e9, zNominal: 8, points: 400 });
  // sin inductancia ni resonancia (muy por encima de fs, por debajo de Le): |Zspk|≈Re
  const re = r.model.re;
  const i = r.freqs.findIndex((f) => f > 400);
  const z = r.zAbs[i];
  near(r.db[i], 20 * Math.log10(z / Math.hypot(z + R, 0)) , 0.2, 'divisor');
  assert.ok(r.atFsDb > -0.5 && r.atFsDb < 0, 'en la resonancia (Z alta) la pérdida es mínima');
  assert.ok(r.at1kDb < r.atFsDb, 'donde la impedancia es baja se pierde más');
  assert.ok(re > 0);
});

test('respuesta: la inductancia del cable resta en agudos (con Le baja) y más largo = más caída', () => {
  const base = { resistanceOhm: 0.2, inductanceUhPerM: 0.7, ampDf: 200, zNominal: 8, model: { leH: 5e-6 } };
  const a = C.responseThroughCable({ ...base, lengthM: 10 });
  const b = C.responseThroughCable({ ...base, lengthM: 60 });
  assert.ok(a.cableAt20kDb < a.cableAt1kDb, 'a 20 kHz el cable pierde más que a 1 kHz');
  assert.ok(b.cableAt20kDb < a.cableAt20kDb);
  const c = C.responseThroughCable({ ...base, lengthM: 60, inductanceUhPerM: 0 });
  assert.ok(c.cableAt20kDb > b.cableAt20kDb);
  assert.ok(b.cableSpreadDb >= a.cableSpreadDb);
});

test('respuesta: el aporte del cable es nulo sin cable', () => {
  const r = C.responseThroughCable({ resistanceOhm: 0, lengthM: 5, inductanceUhPerM: 0, ampDf: 200, zNominal: 8 });
  assert.ok(Math.abs(r.cableSpreadDb) < 1e-9);
});

test('respuesta: carga de grupo escala la impedancia (2 parlantes en paralelo → Z menor → más pérdida)', () => {
  const base = { resistanceOhm: 0.25, lengthM: 20, inductanceUhPerM: 0, ampDf: 200, zNominal: 8 };
  const one = C.responseThroughCable({ ...base, totalOhm: 8 });
  const two = C.responseThroughCable({ ...base, totalOhm: 4 });
  assert.ok(two.at1kDb < one.at1kDb);
  near(two.zMinOhm / one.zMinOhm, 0.5, 1e-9);
});

test('respuesta: devuelve null con datos inválidos', () => {
  assert.equal(C.responseThroughCable({ resistanceOhm: 0.1, lengthM: 0 }), null);
});
