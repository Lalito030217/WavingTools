/**
 * WavingTools - Modos propios de una sala con planta poligonal y techo plano (sin DOM, sin estado).
 *
 * Una sala prismática (planta cualquiera + altura constante) separa variables:
 *   p(x,y,z) = ψ(x,y)·cos(nz·π·z/H)      con      k² = λ_xy + (nz·π/H)²
 * donde λ_xy son los autovalores del laplaciano 2D de la planta con paredes rígidas (Neumann).
 * Esos autovalores se calculan por volúmenes finitos sobre una grilla (celdas cuyo centro cae dentro
 * del polígono) y un Lanczos con shift-and-invert sobre un Cholesky de banda.
 *
 * Modelo: paredes perfectamente rígidas.  Es una estimación para graves, no una medición.
 * Las paredes oblicuas quedan "en escalera" en la grilla: el error depende de la celda (ver tests).
 *
 * Disponible como window.WavingPolyModes (navegador) y por module.exports (Node, para los tests).
 * Coordenadas en metros: x, y en la planta, z = altura (igual que acoustics-core.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WavingPolyModes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- geometría de la planta ----------

  function polygonArea(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
  }

  function polygonPerimeter(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      s += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return s;
  }

  function pointInPolygon(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function orient(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }

  function segmentsCross(p1, p2, p3, p4) {
    const d1 = orient(p3, p4, p1), d2 = orient(p3, p4, p2), d3 = orient(p1, p2, p3), d4 = orient(p1, p2, p4);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  }

  /** Devuelve null si la planta es válida; si no, un código de error. */
  function validatePolygon(poly) {
    if (!Array.isArray(poly) || poly.length < 3) return 'too_few_vertices';
    for (const p of poly) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return 'bad_vertex';
    }
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) return 'repeated_vertex';
    }
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (j === i + 1 || (i === 0 && j === n - 1)) continue;
        if (segmentsCross(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return 'self_intersection';
      }
    }
    if (polygonArea(poly) < 1e-6) return 'zero_area';
    return null;
  }

  /** true si alguna pared no es paralela a los ejes (la grilla la aproxima en escalera). */
  function hasObliqueEdges(poly) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
      if (dx > 1e-9 && dy > 1e-9 && Math.min(dx, dy) > 1e-6 * Math.max(dx, dy)) return true;
    }
    return false;
  }

  // ---------- grilla ----------

  function buildGrid(poly, cellM) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of poly) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const nx = Math.max(4, Math.round((x1 - x0) / cellM));
    const ny = Math.max(4, Math.round((y1 - y0) / cellM));
    const hx = (x1 - x0) / nx, hy = (y1 - y0) / ny;
    const index = new Int32Array(nx * ny).fill(-1);
    let n = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        if (pointInPolygon(x0 + (i + 0.5) * hx, y0 + (j + 0.5) * hy, poly)) index[j * nx + i] = n++;
      }
    }
    return { x0, y0, x1, y1, nx, ny, hx, hy, index, n };
  }

  function isConnected(g) {
    if (g.n === 0) return false;
    const seen = new Uint8Array(g.nx * g.ny);
    let start = -1;
    for (let c = 0; c < g.index.length; c++) if (g.index[c] >= 0) { start = c; break; }
    const stack = [start]; seen[start] = 1; let count = 0;
    while (stack.length) {
      const c = stack.pop(); count++;
      const i = c % g.nx, j = (c - i) / g.nx;
      const nb = [];
      if (i > 0) nb.push(c - 1);
      if (i < g.nx - 1) nb.push(c + 1);
      if (j > 0) nb.push(c - g.nx);
      if (j < g.ny - 1) nb.push(c + g.nx);
      for (const q of nb) if (g.index[q] >= 0 && !seen[q]) { seen[q] = 1; stack.push(q); }
    }
    return count === g.n;
  }

  // ---------- álgebra: Cholesky de banda ----------

  /** Matriz del laplaciano (Neumann) + shift, en almacenamiento de banda inferior. */
  function assembleBand(g, shift) {
    const n = g.n, wx = 1 / (g.hx * g.hx), wy = 1 / (g.hy * g.hy);
    let bw = 0;
    const cells = new Int32Array(n);
    for (let c = 0; c < g.index.length; c++) if (g.index[c] >= 0) cells[g.index[c]] = c;
    for (let k = 0; k < n; k++) {
      const c = cells[k];
      const i = c % g.nx;
      if (i < g.nx - 1 && g.index[c + 1] >= 0) bw = Math.max(bw, g.index[c + 1] - k);
      if (c + g.nx < g.index.length && g.index[c + g.nx] >= 0) bw = Math.max(bw, g.index[c + g.nx] - k);
    }
    const w = bw + 1;
    const M = new Float64Array(n * w);
    const at = (i, j) => i * w + (j - i + bw);
    for (let k = 0; k < n; k++) {
      const c = cells[k];
      const i = c % g.nx, j = (c - i) / g.nx;
      let diag = shift;
      if (i > 0 && g.index[c - 1] >= 0) diag += wx;
      if (i < g.nx - 1 && g.index[c + 1] >= 0) { diag += wx; M[at(g.index[c + 1], k)] = -wx; }
      if (j > 0 && g.index[c - g.nx] >= 0) diag += wy;
      if (j < g.ny - 1 && g.index[c + g.nx] >= 0) { diag += wy; M[at(g.index[c + g.nx], k)] = -wy; }
      M[at(k, k)] = diag;
    }
    return { M, n, bw, w, at };
  }

  function choleskyBand(B) {
    const { M: L, n, bw, at } = B;
    for (let i = 0; i < n; i++) {
      const jmin = Math.max(0, i - bw);
      for (let j = jmin; j <= i; j++) {
        let s = L[at(i, j)];
        for (let k = jmin; k < j; k++) s -= L[at(i, k)] * L[at(j, k)];
        if (j < i) L[at(i, j)] = s / L[at(j, j)];
        else {
          if (!(s > 0)) throw new Error('not_positive_definite');
          L[at(i, i)] = Math.sqrt(s);
        }
      }
    }
  }

  function solveBand(B, b, out) {
    const { M: L, n, bw, at } = B;
    for (let i = 0; i < n; i++) {
      let s = b[i];
      for (let k = Math.max(0, i - bw); k < i; k++) s -= L[at(i, k)] * out[k];
      out[i] = s / L[at(i, i)];
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = out[i];
      const kmax = Math.min(n - 1, i + bw);
      for (let k = i + 1; k <= kmax; k++) s -= L[at(k, i)] * out[k];
      out[i] = s / L[at(i, i)];
    }
    return out;
  }

  // ---------- autovalores de una tridiagonal simétrica (QL implícito) ----------

  /** d: diagonal (n), e: e[i] = T[i][i+1], e[n-1] = 0.  Modifica d y e; devuelve z[fila][columna-autovector]. */
  function tridiagonalEigen(d, e) {
    const n = d.length;
    const z = [];
    for (let i = 0; i < n; i++) { z.push(new Float64Array(n)); z[i][i] = 1; }
    for (let l = 0; l < n; l++) {
      let iter = 0, m;
      do {
        for (m = l; m < n - 1; m++) {
          const dd = Math.abs(d[m]) + Math.abs(d[m + 1]);
          if (Math.abs(e[m]) <= 2.2e-16 * dd) break;
        }
        if (m !== l) {
          if (iter++ === 80) throw new Error('tqli_no_converge');
          let g = (d[l + 1] - d[l]) / (2 * e[l]);
          let r = Math.hypot(g, 1);
          g = d[m] - d[l] + e[l] / (g + (g >= 0 ? Math.abs(r) : -Math.abs(r)));
          let s = 1, c = 1, p = 0, i, early = false;
          for (i = m - 1; i >= l; i--) {
            let f = s * e[i];
            const b = c * e[i];
            r = Math.hypot(f, g);
            e[i + 1] = r;
            if (r === 0) { d[i + 1] -= p; e[m] = 0; early = true; break; }
            s = f / r; c = g / r;
            g = d[i + 1] - p;
            r = (d[i] - g) * s + 2 * c * b;
            p = s * r;
            d[i + 1] = g + p;
            g = c * r - b;
            for (let k = 0; k < n; k++) {
              f = z[k][i + 1];
              z[k][i + 1] = s * z[k][i] + c * f;
              z[k][i] = c * z[k][i] - s * f;
            }
          }
          if (early) continue;
          d[l] -= p; e[l] = g; e[m] = 0;
        }
      } while (m !== l);
    }
    return z;
  }

  // ---------- Lanczos con shift-and-invert ----------

  function makeRng(seed) {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }

  function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

  /** Los `nev` autovalores más chicos de A (laplaciano Neumann) y sus autovectores (norma 2 = 1). */
  function smallestEigenpairs(g, nev) {
    const n = g.n;
    nev = Math.min(nev, n - 1);
    const sigma = -0.01;
    const B = assembleBand(g, -sigma);
    choleskyBand(B);
    const rng = makeRng(12345);
    let steps = Math.min(n, Math.ceil(2.2 * nev + 40));
    for (;;) {
      const V = [];
      const alpha = new Float64Array(steps), beta = new Float64Array(steps);
      let v = new Float64Array(n);
      for (let i = 0; i < n; i++) v[i] = rng() - 0.5;
      let nv = Math.sqrt(dot(v, v)); for (let i = 0; i < n; i++) v[i] /= nv;
      V.push(v);
      let m = 0;
      for (let j = 0; j < steps; j++) {
        const w = solveBand(B, V[j], new Float64Array(n));
        alpha[j] = dot(w, V[j]);
        for (let pass = 0; pass < 2; pass++) {
          for (let q = 0; q <= j; q++) {
            const c = dot(w, V[q]);
            for (let i = 0; i < n; i++) w[i] -= c * V[q][i];
          }
        }
        m = j + 1;
        const bj = Math.sqrt(dot(w, w));
        beta[j] = bj;
        if (bj < 1e-11 || j === steps - 1) break;
        for (let i = 0; i < n; i++) w[i] /= bj;
        V.push(w);
      }
      const d = Float64Array.from(alpha.subarray(0, m));
      const e = new Float64Array(m);
      for (let i = 0; i < m - 1; i++) e[i] = beta[i];
      const lastBeta = beta[m - 1];
      const Z = tridiagonalEigen(d, e);
      const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => d[b] - d[a]);
      const take = Math.min(nev, m);
      let worst = 0;
      for (let t = 0; t < take; t++) {
        const col = order[t];
        worst = Math.max(worst, Math.abs(lastBeta * Z[m - 1][col]) * Math.abs(d[col]));
      }
      const converged = worst < 1e-7 || steps >= n || m < steps;
      if (!converged) { steps = Math.min(n, Math.ceil(steps * 1.5)); continue; }
      const values = [], vectors = [];
      for (let t = 0; t < take; t++) {
        const col = order[t];
        const x = new Float64Array(n);
        for (let q = 0; q < m; q++) {
          const c = Z[q][col];
          if (c === 0) continue;
          const vq = V[q];
          for (let i = 0; i < n; i++) x[i] += c * vq[i];
        }
        values.push(Math.max(0, 1 / d[col] + sigma));
        vectors.push(x);
      }
      return { values, vectors, steps: m };
    }
  }

  // ---------- API ----------

  /**
   * Calcula los modos de una sala de planta poligonal y techo plano.
   * @param {{polygon:number[][], heightM:number, cMps?:number, maxHz?:number, cellM?:number}} opts
   * @returns {{modes:Array, fields:Float64Array[], grid:Object, areaM2:number, perimeterM:number,
   *            volumeM3:number, cellM:number, unknowns:number, ms:number}}
   */
  function solveModes(opts) {
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    const poly = opts.polygon, H = opts.heightM, c = opts.cMps || 343, maxHz = opts.maxHz || 300;
    const bad = validatePolygon(poly);
    if (bad) throw new Error(bad);
    if (!(H > 0)) throw new Error('bad_height');
    if (!(c > 0) || !(maxHz > 0)) throw new Error('bad_parameters');

    const area = polygonArea(poly), per = polygonPerimeter(poly);
    let cell = opts.cellM || 0.08;
    let g = buildGrid(poly, cell);
    while (g.n > 14000) { cell *= 1.25; g = buildGrid(poly, cell); }
    if (g.n < 12 || !isConnected(g)) throw new Error('grid_too_coarse');

    const kmax = (2 * Math.PI * maxHz) / c;
    const weyl = (area * kmax * kmax) / (4 * Math.PI) + (per * kmax) / (4 * Math.PI);
    let nev = Math.min(g.n - 1, Math.ceil(1.35 * weyl) + 10);
    let eig;
    for (;;) {
      eig = smallestEigenpairs(g, nev);
      const reached = eig.values[eig.values.length - 1] >= kmax * kmax || nev >= g.n - 1;
      if (reached) break;
      nev = Math.min(g.n - 1, Math.ceil(nev * 1.5));
    }

    // Paredes oblicuas: la grilla las aproxima en escalera y el error de frecuencia baja como O(celda).
    // Con una segunda grilla del doble de celda se extrapola λ ≈ 2·λ(h) − λ(2h) y el error cae a O(celda²).
    let extrapolated = false;
    const refine = opts.refine === undefined ? 'auto' : opts.refine;
    if (refine === true || (refine === 'auto' && hasObliqueEdges(poly))) {
      const gc = buildGrid(poly, cell * 2);
      if (gc.n >= 12 && isConnected(gc)) {
        const coarse = smallestEigenpairs(gc, eig.values.length);
        if (coarse.values.length === eig.values.length) {
          for (let q = 1; q < eig.values.length; q++) {
            const ext = 2 * eig.values[q] - coarse.values[q];
            if (ext > 0) eig.values[q] = ext;
          }
          extrapolated = true;
        }
      }
    }

    // Campo de cada autovector: máx |ψ| = 1 (para mapas) y escala de masa unitaria sobre el área.
    const fields = eig.vectors.map((x) => {
      let peak = 0;
      for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
      const f = new Float64Array(x.length);
      if (peak > 0) for (let i = 0; i < x.length; i++) f[i] = x[i] / peak;
      return f;
    });

    const modes = [];
    const maxNz = Math.ceil((2 * maxHz * H) / c);
    for (let q = 0; q < eig.values.length; q++) {
      for (let nz = 0; nz <= maxNz; nz++) {
        if (q === 0 && nz === 0) continue; // modo constante (presión uniforme)
        const k2 = eig.values[q] + Math.pow((nz * Math.PI) / H, 2);
        const f = (c / (2 * Math.PI)) * Math.sqrt(k2);
        if (f <= maxHz) modes.push({ freqHz: f, nz, xy: q, lambdaXY: eig.values[q] });
      }
    }
    modes.sort((a, b) => a.freqHz - b.freqHz);

    const now = (typeof performance !== 'undefined' ? performance : Date).now();
    return {
      modes, fields, grid: g, areaM2: area, perimeterM: per, volumeM3: area * H,
      heightM: H, cellM: cell, unknowns: g.n, lanczosSteps: eig.steps, extrapolated, ms: now - t0
    };
  }

  /** ψ(x,y) del campo `q` en un punto de la planta (bilineal sobre centros de celda; 0 fuera de la sala). */
  function sampleField(result, q, x, y) {
    const g = result.grid, f = result.fields[q];
    if (!pointInPolygonCell(g, x, y)) return 0;
    const fx = (x - g.x0) / g.hx - 0.5, fy = (y - g.y0) / g.hy - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fy);
    const tx = fx - i0, ty = fy - j0;
    let sum = 0, wsum = 0;
    for (let dj = 0; dj <= 1; dj++) {
      for (let di = 0; di <= 1; di++) {
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= g.nx || j >= g.ny) continue;
        const k = g.index[j * g.nx + i];
        if (k < 0) continue;
        const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty);
        sum += w * f[k]; wsum += w;
      }
    }
    return wsum > 0 ? sum / wsum : 0;
  }

  function pointInPolygonCell(g, x, y) {
    if (x < g.x0 || x > g.x1 || y < g.y0 || y > g.y1) return false;
    const i = Math.min(g.nx - 1, Math.floor((x - g.x0) / g.hx));
    const j = Math.min(g.ny - 1, Math.floor((y - g.y0) / g.hy));
    if (g.index[j * g.nx + i] >= 0) return true;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii >= 0 && jj >= 0 && ii < g.nx && jj < g.ny && g.index[jj * g.nx + ii] >= 0) return true;
    }
    return false;
  }

  /** Presión relativa (−1…1) del modo `mode` (de result.modes) en (x, y, z). */
  function modePressure(result, mode, x, y, z) {
    return sampleField(result, mode.xy, x, y) * Math.cos((mode.nz * Math.PI * z) / result.heightM);
  }

  /**
   * Respuesta modal (suma de modos) en dB relativos al campo directo del primer emisor, igual que
   * WavingRoom.modalResponseDb pero con los modos de la planta poligonal:
   *   p(f) ∝ Σ_n ψ_n(emisor)·ψ_n(oyente) / (k_n² − k² + j·2δk/c),   ψ normalizados a ∫ψ²dV = 1.
   * sources: [{pos:{x,y,z}, gain(f)}]. dampingDelta: constante de amortiguamiento δ = 3·ln10/T60 [1/s].
   * Solo cuenta los modos de `result` (los calculados hasta su maxHz): por encima de ese tope la suma queda
   * incompleta, así que conviene usarla hasta ~80 % de ese tope.
   */
  function modalResponseDb(result, sources, listener, cMps, dampingDelta, freqs) {
    const modes = result.modes, nm = modes.length;
    // norma de cada autofunción 2D (la integral de f² sobre la planta, con f de pico 1)
    const g = result.grid, cellA = g.hx * g.hy;
    const xyNorm = result.fields.map((f) => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return s * cellA; });
    const H = result.heightM;
    const shape = (m, p) => {
      const nrm = xyNorm[m.xy] * H * (m.nz === 0 ? 1 : 0.5);
      return nrm > 0 ? modePressure(result, m, p.x, p.y, p.z) / Math.sqrt(nrm) : 0;
    };
    const kn2 = new Float64Array(nm), psiR = new Float64Array(nm);
    const psiS = sources.map(() => new Float64Array(nm));
    modes.forEach((m, i) => {
      const kn = (2 * Math.PI * m.freqHz) / cMps;
      kn2[i] = kn * kn;
      psiR[i] = shape(m, listener);
      sources.forEach((s, si) => { psiS[si][i] = shape(m, s.pos); });
    });
    const ref = sources[0].pos;
    const rDirect = Math.max(0.05, Math.hypot(ref.x - listener.x, ref.y - listener.y, ref.z - listener.z));
    const g0 = Math.exp((-dampingDelta * rDirect) / cMps) / (4 * Math.PI * rDirect);
    return freqs.map((f) => {
      const k = (2 * Math.PI * f) / cMps, k2 = k * k, damp = (2 * dampingDelta * k) / cMps;
      let re = 0, im = 0;
      for (let i = 0; i < nm; i++) {
        let w = 0;
        for (let si = 0; si < sources.length; si++) w += sources[si].gain(f) * psiS[si][i];
        const a = kn2[i] - k2, den = a * a + damp * damp, num = w * psiR[i];
        re += (num * a) / den;
        im += (-num * damp) / den;
      }
      return 20 * Math.log10(Math.max(1e-6, Math.hypot(re, im) / g0));
    });
  }

  return {
    solveModes, modePressure, sampleField, modalResponseDb,
    polygonArea, polygonPerimeter, pointInPolygon, validatePolygon, hasObliqueEdges,
    _internals: { buildGrid, assembleBand, choleskyBand, solveBand, tridiagonalEigen, smallestEigenpairs }
  };
});
