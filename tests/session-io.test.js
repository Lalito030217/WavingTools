const test = require('node:test');
const assert = require('node:assert/strict');
const IO = require('../js/core/session-io.js');

const state = {
  meta: { projectName: 'Sala A', notes: 'hola', unit: 'm', tempC: 21, sampleRate: 48000, isPro: true, proLicenseKey: 'SECRET-123', lastValidatedAt: 5 },
  room: { length: 5.5, width: 4.2, height: 2.8, subMode: 'on', alphaOverride: { 125: 0.3 }, lastTool: 'room' },
  timeWave: { bpm: 100 },
  signalChain: { cableLength: 10, gaugeAwg: 14 },
  report: { includedDomains: ['room'] }
};

test('exportProject nunca incluye licencia ni datos de Pro', () => {
  const p = IO.exportProject(state);
  const txt = JSON.stringify(p);
  assert.ok(!txt.includes('SECRET-123'));
  assert.ok(!('isPro' in p.meta) && !('proLicenseKey' in p.meta) && !('lastValidatedAt' in p.meta));
  assert.equal(p.format, 'wavingtools-project');
  assert.equal(p.room.length, 5.5);
});

test('ida y vuelta conserva los datos', () => {
  const r = IO.importProject(JSON.stringify(IO.exportProject(state)));
  assert.ok(r.ok);
  assert.equal(r.project.meta.projectName, 'Sala A');
  assert.deepEqual(r.project.room.alphaOverride, { 125: 0.3 });
  assert.equal(r.project.signalChain.gaugeAwg, 14);
});

test('importProject rechaza archivos inválidos', () => {
  assert.equal(IO.importProject('no json').error, 'json');
  assert.equal(IO.importProject('{"a":1}').error, 'format');
  assert.equal(IO.importProject(JSON.stringify({ format: 'wavingtools-project', version: 99, room: { length: 1 } })).error, 'version');
  assert.equal(IO.importProject(JSON.stringify({ format: 'wavingtools-project', version: 1 })).error, 'empty');
  assert.equal(IO.importProject('x'.repeat(400 * 1024)).error, 'size');
});

test('importProject sanea claves y tipos peligrosos', () => {
  const evil = '{"format":"wavingtools-project","version":1,"meta":{"isPro":true,"proLicenseKey":"x","unit":"km","projectName":"p"},' +
    '"room":{"length":3,"__proto__":{"polluted":1},"bad key":2,"fn":{"a":[1,{"b":2}]}},"timeWave":[1,2]}';
  const r = IO.importProject(evil);
  assert.ok(r.ok);
  assert.equal(r.project.meta.isPro, undefined);
  assert.equal(r.project.meta.unit, undefined);
  assert.equal(r.project.room['bad key'], undefined);
  assert.equal(({}).polluted, undefined);
  assert.deepEqual(r.project.timeWave, {});
});

test('mergeIntoState reemplaza datos y conserva la licencia', () => {
  const cur = { meta: { isPro: true, proLicenseKey: 'K', tempC: 20, projectName: 'x' }, room: { length: 9, extra: 1 }, timeWave: {}, signalChain: {}, report: { includedDomains: [] } };
  const p = IO.importProject(JSON.stringify(IO.exportProject(state))).project;
  const next = IO.mergeIntoState(cur, p);
  assert.equal(next.meta.proLicenseKey, 'K');
  assert.equal(next.meta.isPro, true);
  assert.equal(next.meta.projectName, 'Sala A');
  assert.equal(next.room.length, 5.5);
  assert.equal(next.room.extra, undefined);
});

test('summaryToMarkdown arma secciones y limpia HTML', () => {
  const tr = (k, v) => k + (v ? JSON.stringify(v) : '');
  const md = IO.summaryToMarkdown({
    project: 'Sala A', notes: 'ojo', exportedAt: '2026-12-23T10:00:00Z', meta: { unit: 'm', tempC: 20 },
    room: { kpis: [['RT60', '0.5 s']], lines: ['x'], inputs: 'length=5', alerts: [{ severity: 'warning', title: 'A <strong>b</strong>', detail: 'menos &lt; 0.4' }] },
    timeWave: null, signalChain: null
  }, tr);
  assert.match(md, /^# Sala A/);
  assert.match(md, /- ⚠ \*\*A b\*\* — menos < 0.4/);
  assert.match(md, /prj\.s_nodata/);
  assert.match(md, /RT60: \*\*0\.5 s\*\*/);
});
