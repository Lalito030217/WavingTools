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
