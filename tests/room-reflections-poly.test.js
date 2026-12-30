'use strict';
const test = require('node:test');
const assert = require('node:assert');
const RP = require('../js/core/room-reflections-poly.js');
const R = require('../js/core/room-acoustics.js');

const C = 343;
const RECT = [[0, 0], [6, 0], [6, 4], [0, 4]];
const L_SHAPE = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 5], [0, 5]];
const freqs = [];
for (let f = 20; f <= 300; f += 4) freqs.push(f);

test('rectángulo: coincide con la respuesta de fronteras de la sala rectangular (6 imágenes)', () => {
  const room = { length: 6, width: 4, height: 3 };
  const src = { x: 0.8, y: 1.3, z: 1.2 };
  const lis = { x: 3.2, y: 2.1, z: 1.2 };
  const a = RP.responseDb({ polygon: RECT, heightM: 3, src, lis }, freqs, C, { reflection: 0.8 });
  const b = R.boundaryResponseDb(room, src, lis, C, freqs, 0.8);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `f=${freqs[i]}: ${v} vs ${b[i]}`));
});

test('rectángulo: 4 paredes + piso + techo, todas válidas, distancias de imagen exactas', () => {
  const src = { x: 1, y: 1, z: 1 }, lis = { x: 3, y: 2, z: 1.2 };
  const r = RP.firstOrder({ polygon: RECT, heightM: 3, src, lis });
  assert.strictEqual(r.reflections.length, 6);
  assert.ok(r.reflections.every((x) => x.valid));
  assert.strictEqual(r.direct.blocked, false);
  // pared x=0 (arista 3: (0,4)→(0,0)): imagen en x=-1
  const front = r.reflections.find((x) => x.wall === 3);
  assert.ok(Math.abs(front.imageDistM - Math.hypot(4, 1, 0.2)) < 1e-9);
  assert.ok(Math.abs(front.srcDistM - 1) < 1e-9);
  const floor = r.reflections.find((x) => x.surface === 'floor');
  assert.ok(Math.abs(floor.imageDistM - Math.hypot(2, 1, 2.2)) < 1e-9);
});

test('rotar la sala no cambia el resultado (invariancia)', () => {
  const th = 0.6, c = Math.cos(th), s = Math.sin(th);
  const rot = (x, y) => [x * c - y * s + 3, x * s + y * c - 1];
  const poly = RECT.map(([x, y]) => rot(x, y));
  const p1 = { x: 1, y: 1.3, z: 1.1 }, p2 = { x: 3.4, y: 2.2, z: 1.2 };
  const q = (p) => { const [x, y] = rot(p.x, p.y); return { x, y, z: p.z }; };
  const a = RP.responseDb({ polygon: RECT, heightM: 3, src: p1, lis: p2 }, freqs, C);
  const b = RP.responseDb({ polygon: poly, heightM: 3, src: q(p1), lis: q(p2) }, freqs, C);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9));
});

test('sala en L: un rebote que la esquina tapa se descarta; el que sí existe se conserva', () => {
  // Emisor en el brazo horizontal (y<2), oyente en el brazo vertical (x<2, y>2)
  const src = { x: 4.5, y: 1, z: 1.2 }, lis = { x: 1, y: 4, z: 1.2 };
  const r = RP.firstOrder({ polygon: L_SHAPE, heightM: 3, src, lis });
  assert.strictEqual(r.direct.blocked, true, 'la esquina interior tapa el directo');
  const walls = r.reflections.filter((x) => x.surface === 'wall');
  assert.strictEqual(walls.length, 6);
  // la pared x=6 (arista 1): emisor y oyente del mismo lado, pero el rebote cae fuera del tramo (y∈[0,2])
  // y además el rayo atraviesa la esquina: no debe ser válida
  assert.strictEqual(walls[1].valid, false);
  // el piso y el techo siempre valen
  assert.ok(r.reflections.filter((x) => x.surface !== 'wall').every((x) => x.valid));
  // todas las válidas tienen camino mayor que el directo
  r.reflections.filter((x) => x.valid).forEach((x) => assert.ok(x.deltaM > 0));
});

test('sala en L, emisor y oyente en el mismo brazo: la reflexión en la pared del fondo vale', () => {
  const src = { x: 1, y: 0.8, z: 1.2 }, lis = { x: 3.5, y: 1.2, z: 1.2 };
  const r = RP.firstOrder({ polygon: L_SHAPE, heightM: 3, src, lis });
  assert.strictEqual(r.direct.blocked, false);
  assert.strictEqual(r.reflections[0].valid, true); // pared y=0
  assert.strictEqual(r.reflections[1].valid, true); // pared x=6 (rebote en y≈0.9)
  assert.strictEqual(r.reflections[2].valid, true); // pared y=2 (tramo x∈[2,6])
  assert.strictEqual(r.reflections[3].valid, false); // pared x=2 (tramo y∈[2,5]): rebote fuera del tramo
});

test('triángulo: rebote contra la hipotenusa con el rayo verificado por geometría', () => {
  const tri = [[0, 0], [6, 0], [0, 6]];
  const src = { x: 1, y: 1, z: 1 }, lis = { x: 2, y: 1.5, z: 1 };
  const r = RP.firstOrder({ polygon: tri, heightM: 3, src, lis });
  const hyp = r.reflections[1];
  assert.ok(hyp.valid);
  // ley de reflexión: el punto de rebote está sobre x+y=6 y los ángulos son iguales
  assert.ok(Math.abs(hyp.hit.x + hyp.hit.y - 6) < 1e-9);
  const n = [Math.SQRT1_2, Math.SQRT1_2];
  const un = (v) => { const m = Math.hypot(...v); return [v[0] / m, v[1] / m]; };
  const vin = un([hyp.hit.x - src.x, hyp.hit.y - src.y]), vout = un([lis.x - hyp.hit.x, lis.y - hyp.hit.y]);
  const dot = (v) => v[0] * n[0] + v[1] * n[1];
  const tang = (v) => v[0] * -n[1] + v[1] * n[0];
  assert.ok(Math.abs(dot(vin) + dot(vout)) < 1e-9, 'la componente normal se invierte');
  assert.ok(Math.abs(tang(vin) - tang(vout)) < 1e-9, 'la componente tangencial se conserva');
});

test('sbirCandidates: nulos = (2k−1)c/(2Δ), ordenados por Δ, solo reflexiones válidas', () => {
  const src = { x: 0.7, y: 1.3, z: 1.2 }, lis = { x: 3.2, y: 2.1, z: 1.2 };
  const c = RP.sbirCandidates({ polygon: RECT, heightM: 3, src, lis }, C, { maxHz: 400, max: 6 });
  assert.ok(c.length >= 3);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].deltaM >= c[i - 1].deltaM);
  c.forEach((x) => x.nulls.forEach((f, k) => assert.ok(Math.abs(f - ((2 * k + 1) * C) / (2 * x.deltaM)) < 1e-9)));
});

test('nearestInside: deja igual lo que está dentro y lleva lo de afuera a la pared más cercana, adentro', () => {
  const inside = RP.nearestInside(L_SHAPE, 1, 1);
  assert.deepStrictEqual(inside, { x: 1, y: 1, moved: false });
  // (4,3.5) cae en el recorte de la L: la pared más cercana es y=2 (tramo x∈[2,6]) o x=2: ambas a 1.5 y 2 m
  const p = RP.nearestInside(L_SHAPE, 4, 3.5);
  assert.strictEqual(p.moved, true);
  assert.ok(RP.pointInPolygon(p.x, p.y, L_SHAPE));
  assert.ok(Math.hypot(p.x - 4, p.y - 3.5) < 2.1);
  // un punto fuera del rectángulo va a la pared, no más lejos
  const q = RP.nearestInside(RECT, 7, 2);
  assert.ok(Math.abs(q.x - 6) < 0.05 && Math.abs(q.y - 2) < 1e-9 && RP.pointInPolygon(q.x, q.y, RECT));
});

test('con reflexión 0 la respuesta es plana (0 dB) y con R>0 aparecen valles', () => {
  const o = { polygon: L_SHAPE, heightM: 3, src: { x: 1, y: 0.8, z: 1.2 }, lis: { x: 3.5, y: 1.2, z: 1.2 } };
  RP.responseDb(o, freqs, C, { reflection: 0 }).forEach((v) => assert.ok(Math.abs(v) < 1e-9));
  const withR = RP.responseDb(o, freqs, C, { reflection: 0.9 });
  assert.ok(Math.min(...withR) < -1);
});

test('planGeometry: rectángulo y L con área, perímetro, volumen y superficie exactos', () => {
  const r = RP.planGeometry(RECT, 3);
  assert.ok(Math.abs(r.areaM2 - 24) < 1e-9 && Math.abs(r.perimeterM - 20) < 1e-9 && Math.abs(r.volumeM3 - 72) < 1e-9);
  assert.ok(Math.abs(r.surfaceAreaM2 - 2 * (24 + 6 * 3 + 4 * 3)) < 1e-9);
  const l = RP.planGeometry(L_SHAPE, 3); // 6×2 + 2×3 = 18 m²; perímetro 6+2+4+3+2+5 = 22
  assert.ok(Math.abs(l.areaM2 - 18) < 1e-9 && Math.abs(l.perimeterM - 22) < 1e-9 && Math.abs(l.volumeM3 - 54) < 1e-9);
});

test('wallClass: rectángulo → front, rear, left, right según a qué lado mira cada pared', () => {
  const cls = RECT.map((_, i) => RP.wallClass(RECT, i));
  assert.deepStrictEqual(cls, ['left', 'rear', 'right', 'front']);
});

test('rayDistance: desde adentro hasta la pared de atrás y hasta el recorte de la L', () => {
  assert.ok(Math.abs(RP.rayDistance(RECT, 2, 2, 1, 0) - 4) < 1e-9);
  assert.ok(Math.abs(RP.rayDistance(RECT, 2, 2, -1, 0) - 2) < 1e-9);
  // L: desde (1,1) hacia +x la pared está en x=6; desde (1,3) hacia +x está el recorte en x=2
  assert.ok(Math.abs(RP.rayDistance(L_SHAPE, 1, 1, 1, 0) - 5) < 1e-9);
  assert.ok(Math.abs(RP.rayDistance(L_SHAPE, 1, 3, 1, 0) - 1) < 1e-9);
});

test('nearestBoundariesPoly: en un rectángulo coincide con WavingCore.nearestBoundaries', () => {
  const core = require('../js/core/acoustics-core.js');
  const room = { length: 6, width: 4, height: 3 };
  const src = { x: 0.8, y: 1.3, z: 1.2 }, lis = { x: 3.2, y: 2.1, z: 1.2 };
  [lis, null].forEach((l) => {
    const a = core.nearestBoundaries(room, src, l);
    const b = RP.nearestBoundariesPoly({ polygon: RECT, heightM: 3, src, lis: l });
    ['front', 'side', 'floor_ceil'].forEach((k) => {
      assert.ok(b[k], k);
      assert.strictEqual(b[k].boundary, a[k].boundary);
      assert.ok(Math.abs(b[k].distanceM - a[k].distanceM) < 1e-9, k + ' d');
      assert.ok(Math.abs(b[k].deltaM - a[k].deltaM) < 1e-9, k + ' Δ');
      assert.strictEqual(b[k].exact, a[k].exact);
    });
  });
});

test('nearestBoundariesPoly: en la L la pared frontal más cercana puede no existir para ese rebote', () => {
  const src = { x: 3, y: 1, z: 1.2 }, lis = { x: 4.5, y: 1.2, z: 1.2 };
  const b = RP.nearestBoundariesPoly({ polygon: L_SHAPE, heightM: 3, src, lis });
  assert.ok(b.front && b.front.distanceM > 2.9 && b.front.distanceM < 3.1); // pared x=0 (tramo y∈[0,5]) a 3 m... pared x=0 existe
  assert.ok(b.side && b.side.distanceM <= 1.0 + 1e-9);
});
