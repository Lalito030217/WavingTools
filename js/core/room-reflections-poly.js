/**
 * WavingTools - Reflexiones de primer orden (fuentes imagen) en una sala de planta poligonal y techo plano.
 *
 * Sin DOM y sin estado. Coordenadas en metros: x, y en la planta, z = altura (igual que room-modes-poly.js).
 * Cada pared vertical (arista del polígono) y el piso y el techo producen UNA fuente imagen. Una reflexión
 * en pared solo vale si el rayo real existe:
 *   - emisor y oyente del mismo lado de la pared,
 *   - el punto de rebote cae dentro del tramo de pared (no en su prolongación),
 *   - ni emisor→rebote ni rebote→oyente cruzan otra pared (salas no convexas: L, U, etc.).
 * Piso y techo siempre valen (el techo es plano). Si el camino directo está tapado por una pared
 * (planta no convexa) se avisa con `directBlocked`; el modelo no calcula difracción.
 *
 * Modelo de rayos con paredes rígidas y un coeficiente de reflexión de presión R: sirve para graves/medios
 * graves, donde la pared es grande frente a la longitud de onda. No es una medición.
 *
 * Disponible como window.WavingPolyReflections y por module.exports (Node, tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WavingPolyReflections = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EPS = 1e-9;

  function pointInPolygon(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  /** Cruce propio (no en extremos) entre los segmentos p→q y a→b. */
  function properCross(p, q, a, b) {
    const d1x = q[0] - p[0], d1y = q[1] - p[1];
    const d2x = b[0] - a[0], d2y = b[1] - a[1];
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < EPS) return false;
    const t = ((a[0] - p[0]) * d2y - (a[1] - p[1]) * d2x) / den;
    const u = ((a[0] - p[0]) * d1y - (a[1] - p[1]) * d1x) / den;
    const m = 1e-7;
    return t > m && t < 1 - m && u > m && u < 1 - m;
  }

  function blocked(p, q, poly, skipEdge) {
    for (let i = 0; i < poly.length; i++) {
      if (i === skipEdge) continue;
      if (properCross(p, q, poly[i], poly[(i + 1) % poly.length])) return true;
    }
    return false;
  }

  /**
   * Reflexiones de primer orden de un emisor hacia un oyente.
   * @param {{polygon:number[][], heightM:number, src:{x,y,z}, lis:{x,y,z}}} o
   * @returns {{direct:{distM:number, blocked:boolean}, reflections:Array}}
   *  reflections: { surface:'wall'|'floor'|'ceiling', wall:number|null, valid, imageDistM, deltaM, delayMs?, hit?:{x,y},
   *                 wallLengthM?, srcDistM (distancia del emisor a la pared/piso/techo, perpendicular) }
   */
  function firstOrder(o) {
    const poly = o.polygon, H = o.heightM, S = o.src, L = o.lis;
    const dx = L.x - S.x, dy = L.y - S.y, dz = L.z - S.z;
    const direct = Math.hypot(dx, dy, dz);
    const sP = [S.x, S.y], lP = [L.x, L.y];
    const out = [];

    const directBlocked = blocked(sP, lP, poly, -1);

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const len = Math.hypot(ex, ey);
      if (len < EPS) continue;
      const nx = -ey / len, ny = ex / len; // normal unitaria
      const dS = (S.x - a[0]) * nx + (S.y - a[1]) * ny; // distancia con signo emisor→recta
      const dL = (L.x - a[0]) * nx + (L.y - a[1]) * ny;
      const item = { surface: 'wall', wall: i, valid: false, imageDistM: NaN, deltaM: NaN, wallLengthM: len, srcDistM: Math.abs(dS) };
      if (dS * dL > 0) { // mismo lado
        const img = [S.x - 2 * dS * nx, S.y - 2 * dS * ny]; // espejo del emisor
        const imgDist = Math.hypot(L.x - img[0], L.y - img[1], dz);
        // punto de rebote: intersección de oyente→imagen con la recta de la pared
        // oyente a distancia dL de la recta, imagen a -dS del otro lado: la recta se cruza en s = dL / (dL + |dS|)
        const s = Math.abs(dL) / (Math.abs(dL) + Math.abs(dS));
        const hit = [L.x + (img[0] - L.x) * s, L.y + (img[1] - L.y) * s];
        const along = ((hit[0] - a[0]) * ex + (hit[1] - a[1]) * ey) / (len * len);
        item.imageDistM = imgDist;
        item.deltaM = imgDist - direct;
        item.hit = { x: hit[0], y: hit[1] };
        if (along > 1e-6 && along < 1 - 1e-6 &&
            !blocked(sP, hit, poly, i) && !blocked(hit, lP, poly, i)) {
          item.valid = true;
        }
      }
      out.push(item);
    }

    // Piso (z = 0) y techo (z = H): imagen en el eje z.
    [['floor', -S.z, 0], ['ceiling', 2 * H - S.z, H]].forEach(([surface, zi, zPlane]) => {
      const img = Math.hypot(dx, dy, L.z - zi);
      out.push({ surface, wall: null, valid: true, imageDistM: img, deltaM: img - direct, srcDistM: Math.abs(S.z - zPlane) });
    });

    return { direct: { distM: direct, blocked: directBlocked }, reflections: out };
  }

  /**
   * Respuesta en dB (relativa al campo directo solo) con directo + reflexiones válidas, igual que
   * WavingRoom.boundaryResponseDb pero para una planta cualquiera.
   * opts.reflection: número (0..1) o función (item)→R. Por defecto 0.9.
   * opts.src puede ser un emisor {x,y,z} o una lista [{pos, gain(f)}] (monitor + sub); el primero es la referencia.
   */
  function responseDb(o, freqs, cMps, opts) {
    const op = opts || {};
    const Rf = typeof op.reflection === 'function'
      ? op.reflection
      : () => (Number.isFinite(op.reflection) ? Math.min(1, Math.max(0, op.reflection)) : 0.9);
    const list = Array.isArray(o.src) ? o.src : [{ pos: o.src, gain: () => 1 }];
    const dmin = 0.05;
    const prepared = list.map((s) => {
      const r = firstOrder({ polygon: o.polygon, heightM: o.heightM, src: s.pos, lis: o.lis });
      return {
        gain: s.gain || (() => 1),
        direct: Math.max(dmin, r.direct.distM),
        images: r.reflections.filter((x) => x.valid).map((x) => ({ d: Math.max(dmin, x.imageDistM), R: Rf(x) }))
      };
    });
    const r0 = prepared[0].direct;
    return freqs.map((f) => {
      const k = (2 * Math.PI * f) / cMps;
      let re = 0, im = 0;
      prepared.forEach((s) => {
        const g = s.gain(f);
        re += (g * Math.cos(k * s.direct)) / s.direct;
        im -= (g * Math.sin(k * s.direct)) / s.direct;
        s.images.forEach((m) => {
          re += (g * m.R * Math.cos(k * m.d)) / m.d;
          im -= (g * m.R * Math.sin(k * m.d)) / m.d;
        });
      });
      return 20 * Math.log10(Math.max(1e-6, Math.hypot(re, im) * r0));
    });
  }

  /**
   * Las reflexiones válidas más relevantes para SBIR: las de menor diferencia de camino (que son las que
   * caen en graves) con sus primeros nulos f_k = (2k−1)·c/(2Δ).
   */
  function sbirCandidates(o, cMps, opts) {
    const op = opts || {};
    const maxHz = op.maxHz || 300;
    const maxDelta = op.maxDeltaM || 12;
    const r = firstOrder(o);
    return r.reflections
      .filter((x) => x.valid && x.deltaM > 0.05 && x.deltaM <= maxDelta)
      .sort((a, b) => a.deltaM - b.deltaM)
      .slice(0, op.max || 4)
      .map((x) => {
        const nulls = [];
        for (let k = 1; k <= 3; k++) {
          const f = ((2 * k - 1) * cMps) / (2 * x.deltaM);
          if (f > maxHz) break;
          nulls.push(f);
        }
        return Object.assign({}, x, { nulls });
      });
  }

  /**
   * Punto de la planta más cercano a (x, y) que cae dentro del polígono: el mismo punto si ya está dentro; si no,
   * el de la pared más cercana, corrido `insetM` hacia adentro. Devuelve { x, y, moved }.
   */
  function nearestInside(poly, x, y, insetM) {
    if (pointInPolygon(x, y, poly)) return { x, y, moved: false };
    const inset = insetM === undefined ? 0.03 : insetM;
    let best = null;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const len2 = ex * ex + ey * ey;
      if (len2 < EPS) continue;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / len2));
      const cx = a[0] + t * ex, cy = a[1] + t * ey;
      const d = Math.hypot(x - cx, y - cy);
      if (!best || d < best.d) best = { d, cx, cy, ex, ey, len: Math.sqrt(len2) };
    }
    if (!best) return { x, y, moved: false };
    // normal de esa pared que apunta hacia adentro: probamos ambos lados
    const nx = -best.ey / best.len, ny = best.ex / best.len;
    let px = best.cx + nx * inset, py = best.cy + ny * inset;
    if (!pointInPolygon(px, py, poly)) { px = best.cx - nx * inset; py = best.cy - ny * inset; }
    return { x: px, y: py, moved: true };
  }

  /** Lado de la sala al que mira una pared: 'front' (x mínimo), 'rear', 'left' (y mínimo) o 'right'. */
  function wallClass(poly, i) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    let nx = -ey / len, ny = ex / len;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (pointInPolygon(mx + nx * 0.02, my + ny * 0.02, poly)) { nx = -nx; ny = -ny; } // normal hacia afuera
    if (Math.abs(nx) >= Math.abs(ny)) return nx < 0 ? 'front' : 'rear';
    return ny < 0 ? 'left' : 'right';
  }

  /** Superficie, perímetro y volumen de la sala prismática (techo plano). */
  function planGeometry(poly, heightM) {
    let s2 = 0, per = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      s2 += a[0] * b[1] - b[0] * a[1];
      per += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const area = Math.abs(s2) / 2;
    return {
      areaM2: area,
      perimeterM: per,
      wallAreaM2: per * heightM,
      volumeM3: area * heightM,
      surfaceAreaM2: 2 * area + per * heightM,
      edgeLengthM: 2 * per + poly.length * heightM
    };
  }

  /** Distancia desde (x,y) hasta la pared más cercana en la dirección (dx,dy), o null si no hay. */
  function rayDistance(poly, x, y, dx, dy) {
    let best = null;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < EPS) continue;
      const t = ((a[0] - x) * ey - (a[1] - y) * ex) / den; // a lo largo del rayo
      const u = ((a[0] - x) * dy - (a[1] - y) * dx) / den; // a lo largo de la pared
      if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && (best === null || t < best)) best = t;
    }
    return best;
  }

  /**
   * Equivalente a WavingCore.nearestBoundaries para una planta: para cada grupo (front, side, floor_ceil) la
   * pared real más cercana al emisor (distancia perpendicular) con su diferencia de camino exacta hacia el oyente.
   * Con oyente, solo cuentan paredes cuyo rebote existe; sin oyente, las que tienen el pie de la perpendicular
   * dentro del tramo (Δ ≈ 2d). Devuelve { front?, side?, floor_ceil? } con { boundary, distanceM, deltaM, exact, wall? }.
   */
  function nearestBoundariesPoly(o) {
    const poly = o.polygon, H = o.heightM, S = o.src, L = o.lis || null;
    const cand = { front: [], side: [], floor_ceil: [] };
    const group = { front: 'front', left: 'side', right: 'side', floor: 'floor_ceil', ceiling: 'floor_ceil' };
    if (L) {
      firstOrder({ polygon: poly, heightM: H, src: S, lis: L }).reflections.forEach((x) => {
        if (!x.valid) return;
        const name = x.surface === 'wall' ? wallClass(poly, x.wall) : x.surface;
        const key = group[name];
        if (key) cand[key].push({ boundary: name, distanceM: x.srcDistM, deltaM: x.deltaM, exact: true, wall: x.wall });
      });
    } else {
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length];
        const ex = b[0] - a[0], ey = b[1] - a[1];
        const len2 = ex * ex + ey * ey;
        if (len2 < EPS) return;
        const t = ((S.x - a[0]) * ex + (S.y - a[1]) * ey) / len2;
        if (t <= 0 || t >= 1) return;
        const d = Math.abs((S.x - a[0]) * (-ey) + (S.y - a[1]) * ex) / Math.sqrt(len2);
        const name = wallClass(poly, i);
        const key = group[name];
        if (key && d > 0) cand[key].push({ boundary: name, distanceM: d, deltaM: 2 * d, exact: false, wall: i });
      });
      [['floor', S.z], ['ceiling', H - S.z]].forEach(([name, d]) => {
        if (d > 0) cand.floor_ceil.push({ boundary: name, distanceM: d, deltaM: 2 * d, exact: false });
      });
    }
    const out = {};
    Object.keys(cand).forEach((k) => {
      if (!cand[k].length) return;
      out[k] = cand[k].reduce((m, c) => (c.distanceM < m.distanceM ? c : m));
    });
    return out;
  }

  return { firstOrder, responseDb, sbirCandidates, pointInPolygon, nearestInside, wallClass, planGeometry, rayDistance, nearestBoundariesPoly };
});
