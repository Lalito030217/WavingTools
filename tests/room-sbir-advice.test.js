const test = require('node:test');
const assert = require('node:assert/strict');

// --- Criterios SBIR (paridad con la calculadora suelta) ---
const WR = require('../js/core/room-acoustics.js');
test('sbirZone: semáforo igual al de la calculadora SBIR', () => {
  assert.equal(WR.sbirZone(88.1, 1.0), 'red');
  assert.equal(WR.sbirZone(60, 3), 'red');
  assert.equal(WR.sbirZone(170, 3), 'red');
  assert.equal(WR.sbirZone(250, 3), 'amber');
  assert.equal(WR.sbirZone(40, 1.2), 'amber');
  assert.equal(WR.sbirZone(40, 2.5), 'green');
  assert.equal(WR.sbirZone(null, 1), null);
});
test('sbirDistanceBand y deskBounceHz', () => {
  assert.equal(WR.sbirDistanceBand(0.5), 'close');
  assert.equal(WR.sbirDistanceBand(1.35), 'mid');
  assert.equal(WR.sbirDistanceBand(1.4), 'far');
  assert.equal(WR.deskBounceHz(343, 1.1, 0.75), 122);
  assert.equal(WR.deskBounceHz(343, NaN, 0.75), null);
});

// --- Simulador de tratamiento (RT60 antes/después) ---
test('applyTreatments: reemplaza material y limita al área disponible', () => {
  const WRm = require('../js/core/room-acoustics.js');
  const dry = WRm.MATERIAL_BANDS.drywall.bands;
  const surfaces = [
    { key: 'walls', areaM2: 40, alphas: dry },
    { key: 'ceil', areaM2: 20, alphas: dry },
    { key: 'floor', areaM2: 20, alphas: dry }
  ];
  const r = WRm.applyTreatments(surfaces, [
    { group: 'walls', mat: 'foam_50', areaM2: 30 },
    { group: 'walls', mat: 'bass_100', areaM2: 30 }
  ]);
  const wallsLeft = r.surfaces.find((s) => s.key === 'walls');
  assert.ok(!wallsLeft, 'toda la pared tratada: no queda superficie base');
  const treated = r.surfaces.filter((s) => s.key === 'walls-treated');
  assert.equal(treated.reduce((a, s) => a + s.areaM2, 0), 40);
  assert.equal(r.applied[1].appliedM2, 10);
  // el área total se conserva al reemplazar
  assert.equal(r.surfaces.reduce((a, s) => a + s.areaM2, 0), 80);
});

test('applyTreatments + rt60ByBand: tratar baja el RT60; free suma superficie; sin tratamiento no cambia', () => {
  const WRm = require('../js/core/room-acoustics.js');
  const dry = WRm.MATERIAL_BANDS.drywall.bands;
  const surfaces = [
    { key: 'walls', areaM2: 40, alphas: dry },
    { key: 'ceil', areaM2: 20, alphas: dry },
    { key: 'floor', areaM2: 20, alphas: dry }
  ];
  const V = 60;
  const before = WRm.rt60ByBand({ volumeM3: V, surfaces });
  const same = WRm.rt60ByBand({ volumeM3: V, surfaces: WRm.applyTreatments(surfaces, []).surfaces });
  assert.deepEqual(same.map((r) => r.sabineSec), before.map((r) => r.sabineSec));
  const after = WRm.rt60ByBand({ volumeM3: V, surfaces: WRm.applyTreatments(surfaces, [{ group: 'walls', mat: 'foam_50', areaM2: 10 }]).surfaces });
  assert.ok(after[3].sabineSec < before[3].sabineSec * 0.8, '1 kHz baja con espuma');
  assert.ok(Math.abs(after[0].sabineSec - before[0].sabineSec) / before[0].sabineSec < 0.25, 'la espuma fina casi no toca los 125 Hz');
  const trap = WRm.rt60ByBand({ volumeM3: V, surfaces: WRm.applyTreatments(surfaces, [{ group: 'free', mat: 'bass_100', areaM2: 20 }]).surfaces });
  assert.ok(trap[0].sabineSec < before[0].sabineSec * 0.75, 'la trampa de graves baja mucho los 125 Hz');
  // Sabine exacta: Σ S·α sumada + aire
  const expectedSabins = 40 * dry[3] + 20 * dry[3] + 20 * dry[3] + 20 * WRm.MATERIAL_BANDS.bass_100.bands[3];
  const trapRow = trap[3];
  assert.ok(Math.abs(trapRow.surfaceSabins - expectedSabins) < 1e-9);
});
