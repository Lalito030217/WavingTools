/**
 * WavingTools - Edición de la planta de una sala poligonal (sin DOM, sin estado).
 *
 *   - presets: rectángulo, L, trapecio, esquina cortada (a partir de largo y ancho)
 *   - check(poly): validación (cruces, aristas muy cortas, tamaño, cantidad de vértices)
 *   - nearestEdge / insertVertex / removeVertex: edición de vértices
 *   - makeView: transformación metros <-> píxeles para dibujar la planta
 *
 * Coordenadas en metros: x = largo (frente → fondo), y = ancho (izquierda → derecha), como room-station.js.
 * Disponible como window.WavingPlanEdit (navegador) y por module.exports (Node, para los tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./room-modes-poly.js'));
  else root.WavingPlanEdit = factory(root.WavingPolyModes);
})(typeof self !== 'undefined' ? self : this, function (poly) {
  'use strict';

  if (!poly) throw new Error('WavingPolyModes no está cargado: incluí js/core/room-modes-poly.js antes de room-plan-edit.js');

  const STEP_M = 0.05;
  const MIN_EDGE_M = 0.2;
  const MAX_VERTICES = 24;
  const MAX_SIZE_M = 30;
  const MIN_AREA_M2 = 2;

  function snap(v, step) {
    const s = step || STEP_M;
    return Number((Math.round(v / s) * s).toFixed(4));
  }

  function clone(p) { return p.map((v) => [v[0], v[1]]); }

  function presetPlan(kind, L, W) {
    const s = (a) => a.map((v) => [snap(v[0]), snap(v[1])]);
    switch (kind) {
      case 'lshape': return s([[0, 0], [L, 0], [L, 0.5 * W], [0.6 * L, 0.5 * W], [0.6 * L, W], [0, W]]);
      case 'trapezoid': return s([[0, 0.15 * W], [L, 0], [L, W], [0, 0.85 * W]]);
      case 'chamfer': return s([[0, 0], [L, 0], [L, 0.65 * W], [0.75 * L, W], [0, W]]);
      default: return s([[0, 0], [L, 0], [L, W], [0, W]]);
    }
  }

  function bbox(p) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    p.forEach((v) => { x0 = Math.min(x0, v[0]); y0 = Math.min(y0, v[1]); x1 = Math.max(x1, v[0]); y1 = Math.max(y1, v[1]); });
    return { x0, y0, x1, y1 };
  }

  /** null si es válida; si no, un código de error. */
  function check(p) {
    if (Array.isArray(p) && p.length > MAX_VERTICES) return 'too_many_vertices';
    const base = poly.validatePolygon(p);
    if (base) return base;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_EDGE_M - 1e-9) return 'edge_too_short';
    }
    const b = bbox(p);
    if (b.x1 - b.x0 > MAX_SIZE_M || b.y1 - b.y0 > MAX_SIZE_M) return 'too_large';
    if (poly.polygonArea(p) < MIN_AREA_M2) return 'too_small';
    return null;
  }

  function edgeLengths(p) {
    return p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
  }

  /** Arista más cercana a un punto: { index, dist, point:[x,y], t }. */
  function nearestEdge(p, pt) {
    let best = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const q = [a[0] + t * dx, a[1] + t * dy];
      const d = Math.hypot(pt[0] - q[0], pt[1] - q[1]);
      if (!best || d < best.dist) best = { index: i, dist: d, point: q, t };
    }
    return best;
  }

  /** Inserta un vértice en la arista `edgeIndex` (entre el vértice i e i+1). Devuelve { poly, index }. */
  function insertVertex(p, edgeIndex, pt) {
    const out = clone(p);
    out.splice(edgeIndex + 1, 0, [pt[0], pt[1]]);
    return { poly: out, index: edgeIndex + 1 };
  }

  /** Quita un vértice; devuelve null si quedarían menos de 3. */
  function removeVertex(p, i) {
    if (p.length <= 3 || i < 0 || i >= p.length) return null;
    const out = clone(p);
    out.splice(i, 1);
    return out;
  }

  function centroid(p) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < p.length; i++) {
      const u = p[i], v = p[(i + 1) % p.length];
      const f = u[0] * v[1] - v[0] * u[1];
      a += f; cx += (u[0] + v[0]) * f; cy += (u[1] + v[1]) * f;
    }
    if (Math.abs(a) < 1e-12) return [p[0][0], p[0][1]];
    return [cx / (3 * a), cy / (3 * a)];
  }

  /** Un punto dentro de la planta: el centroide si cae adentro; si no, el más cercano a él sobre una grilla. */
  function interiorPoint(p) {
    const c = centroid(p);
    if (poly.pointInPolygon(c[0], c[1], p)) return c;
    const b = bbox(p);
    let best = null;
    const n = 40;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        const x = b.x0 + ((b.x1 - b.x0) * i) / n, y = b.y0 + ((b.y1 - b.y0) * j) / n;
        if (!poly.pointInPolygon(x, y, p)) continue;
        const d = Math.hypot(x - c[0], y - c[1]);
        if (!best || d < best.d) best = { d, pt: [x, y] };
      }
    }
    return best ? best.pt : [p[0][0], p[0][1]];
  }

  /** Transformación metros <-> píxeles que centra la planta con un margen. */
  function makeView(p, width, height, margin) {
    const m = margin === undefined ? 30 : margin;
    const b = bbox(p);
    const w = Math.max(b.x1 - b.x0, 1e-6), h = Math.max(b.y1 - b.y0, 1e-6);
    const scale = Math.min((width - 2 * m) / w, (height - 2 * m) / h);
    const ox = (width - scale * w) / 2 - scale * b.x0;
    const oy = (height - scale * h) / 2 - scale * b.y0;
    return {
      scale, ox, oy,
      toCanvas: (pt) => [ox + scale * pt[0], oy + scale * pt[1]],
      toWorld: (c) => [(c[0] - ox) / scale, (c[1] - oy) / scale]
    };
  }

  return {
    STEP_M, MIN_EDGE_M, MAX_VERTICES, MAX_SIZE_M, MIN_AREA_M2,
    snap, clone, presetPlan, bbox, check, edgeLengths, nearestEdge, insertVertex, removeVertex,
    centroid, interiorPoint, makeView
  };
});
