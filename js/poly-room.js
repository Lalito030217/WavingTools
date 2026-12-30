/**
 * WavingTools - Forma personalizada de la sala (estación Room, Pro).
 * Editor de la planta (vértices arrastrables), modos propios por solver en un Web Worker
 * y mapa de presión de cada modo sobre la planta.  Usa WavingPolyModes y WavingPlanEdit.
 */
(function () {
  'use strict';

  var PE = window.WavingPlanEdit, PM = window.WavingPolyModes, core = window.WavingCore, bridge = window.WavingBridge;
  var block = document.getElementById('poly-block');
  if (!block || !PE || !PM) return;

  var $ = function (id) { return document.getElementById(id); };
  var tr = function (k, v) { return window.WavingI18N ? window.WavingI18N.tr(k, v) : k; };
  var els = {
    canvas: $('pr-canvas'), msg: $('pr-msg'), area: $('pr-area'), vol: $('pr-vol'), per: $('pr-per'),
    mode: $('pr-mode'), info: $('pr-info'), modes: $('pr-modes'), del: $('pr-del'),
    rect: $('pr-rect'), l: $('pr-l'), trap: $('pr-trap'), chamfer: $('pr-chamfer')
  };
  if (!els.canvas) return;
  var ctx = els.canvas.getContext('2d');

  var MAX_HZ = 250;
  var S = {
    kind: 'rectangle',     // rectangle | lshape | trapezoid | chamfer | custom
    poly: null,            // [[x,y],...] en metros
    lastValid: null,
    selected: -1,
    dragging: false,
    frozenView: null,
    invalid: null,
    geom: null,            // { L, W, H, lisX, lisY, lisZ, spkX, spkY } en metros
    unit: 'm',
    tempC: 20,
    result: null,
    modeIdx: -1,
    mapCanvas: null,
    reqId: 0,
    timer: 0,
    worker: null,
    solveKey: '',
    pending: false,
    cb: null,
    msgTimer: 0
  };

  var CONV = function () { return S.unit === 'ft' ? 0.3048 : 1; };
  var fmt = function (v, d) { return Number(v).toFixed(d === undefined ? 2 : d); };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  void reduced;

  // ---------- estado guardado ----------

  function loadSaved() {
    try {
      var room = (bridge && bridge.loadState().room) || {};
      var kind = ['rectangle', 'lshape', 'trapezoid', 'chamfer', 'custom'].indexOf(room.polyKind) >= 0 ? room.polyKind : null;
      if (kind === 'custom' && Array.isArray(room.polyM)) {
        var p = room.polyM.map(function (v) { return [Number(v[0]), Number(v[1])]; });
        if (!PE.check(p)) { S.kind = 'custom'; S.poly = p; S.lastValid = PE.clone(p); return; }
      }
      if (kind && kind !== 'custom') S.kind = kind;
      else if (document.documentElement.classList.contains('wt-preview')) S.kind = 'lshape';
    } catch (_) { /* sin estado guardado */ }
  }

  function persist() {
    if (!bridge) return;
    try {
      bridge.updateSection('room', { polyKind: S.kind, polyM: S.kind === 'custom' ? S.poly : null });
    } catch (_) { /* almacenamiento no disponible */ }
  }

  // ---------- mensajes ----------

  function showMsg(text, ms) {
    els.msg.textContent = text || '';
    els.msg.style.display = text ? 'flex' : 'none';
    clearTimeout(S.msgTimer);
    if (text && ms) S.msgTimer = setTimeout(function () { els.msg.style.display = 'none'; }, ms);
  }

  function errText(code) {
    var key = 'pr.err.' + code;
    var t = tr(key);
    return t === key ? tr('pr.err.generic') : t;
  }

  // ---------- geometría que llega de la estación ----------

  function geomKey() {
    var g = S.geom;
    return g ? [g.L, g.W, g.H, S.tempC].join('|') : '';
  }

  function onGeometry(detail) {
    if (!detail || !detail.g) return;
    var g = detail.g, k = detail.unit === 'ft' ? 0.3048 : 1;
    var m = function (v) { return Number.isFinite(v) && v > 0 ? v * k : null; };
    var pos = function (v) { return Number.isFinite(v) && v >= 0 ? v * k : null; };
    var prevKey = geomKey();
    S.unit = detail.unit === 'ft' ? 'ft' : 'm';
    S.tempC = Number.isFinite(detail.tempC) ? detail.tempC : 20;
    S.geom = {
      L: m(g.length), W: m(g.width), H: m(g.height),
      lisX: pos(g.lisX), lisY: pos(g.lisY), lisZ: pos(g.lisZ),
      spkX: pos(g.spkX), spkY: pos(g.spkY)
    };
    if (!S.geom.L || !S.geom.W) { S.result = null; draw(); renderResults(); showMsg(tr('pr.need')); return; }
    showMsg('');
    if (S.kind !== 'custom' && (!S.poly || geomKey() !== prevKey)) {
      S.poly = PE.presetPlan(S.kind, S.geom.L, S.geom.W);
      S.lastValid = PE.clone(S.poly);
    } else if (!S.poly) {
      S.poly = PE.presetPlan('rectangle', S.geom.L, S.geom.W);
      S.lastValid = PE.clone(S.poly);
    }
    if (geomKey() !== prevKey || (!S.result && !S.pending)) scheduleSolve(0);
    draw();
    renderResults();
  }

  // ---------- solver (Web Worker con respaldo en el hilo principal) ----------

  function solveOpts() {
    return {
      polygon: S.poly, heightM: S.geom.H, cMps: core ? core.speedOfSound(S.tempC) : 343,
      maxHz: MAX_HZ, cellM: 0.08
    };
  }

  function scheduleSolve(delay) {
    clearTimeout(S.timer);
    S.mapCanvas = null; // el mapa anterior ya no corresponde a esta planta
    S.pending = true;
    document.dispatchEvent(new CustomEvent('waving:poly-shape'));
    S.timer = setTimeout(solveNow, delay === undefined ? 150 : delay);
  }

  function solveNow() {
    if (!S.poly || !S.geom || !S.geom.H || PE.check(S.poly)) { S.pending = false; renderResults(); return; }
    var opts = solveOpts();
    var key = JSON.stringify([opts.polygon, opts.heightM, opts.cMps]);
    if (key === S.solveKey && S.result) {
      S.pending = false; buildMap(); draw(); renderResults();
      document.dispatchEvent(new CustomEvent('waving:poly-solved'));
      return;
    }
    S.solveKey = key;
    var id = ++S.reqId;
    renderResults();
    var done = function (res) {
      if (id !== S.reqId) return;
      S.pending = false;
      res._polygon = opts.polygon.map(function (v) { return [v[0], v[1]]; });
      S.result = res;
      refreshModeList();
      document.dispatchEvent(new CustomEvent('waving:poly-solved'));
      buildMap();
      draw();
      renderResults();
    };
    var fail = function (msg) {
      if (id !== S.reqId) return;
      S.pending = false;
      S.result = null;
      S.solveKey = '';
      document.dispatchEvent(new CustomEvent('waving:poly-solved'));
      showMsg(errText(msg), 4000);
      draw();
      renderResults();
    };
    var inline = function () {
      try { done(PM.solveModes(opts)); } catch (e) { fail(String(e && e.message || e)); }
    };
    S.cb = { done: done, fail: fail, inline: inline }; // el worker se reutiliza: siempre responde a la solicitud vigente
    if (typeof Worker === 'undefined') { inline(); return; }
    try {
      if (!S.worker) {
        S.worker = new Worker('../js/poly-worker.js');
        S.worker.onmessage = function (e) {
          var d = e.data || {};
          if (!S.cb || d.id !== S.reqId) return;
          if (d.ok) S.cb.done(d.result); else S.cb.fail(d.error);
        };
        S.worker.onerror = function () { S.worker = null; if (S.cb) S.cb.inline(); };
      }
      S.worker.postMessage({ id: id, opts: opts });
    } catch (_) {
      S.worker = null;
      inline();
    }
  }

  // ---------- lista de modos y mapa de presión ----------

  function modeLabel(m) {
    var kind = m.nz === 0 ? tr('pr.mt_h') : tr('pr.mt_v', { n: m.nz });
    return fmt(m.freqHz, 1) + ' Hz · ' + kind;
  }

  function refreshModeList() {
    var prev = S.modeIdx;
    var r = S.result;
    els.mode.innerHTML = '';
    var off = document.createElement('option');
    off.value = '-1'; off.textContent = tr('pr.mode_off');
    els.mode.appendChild(off);
    var list = r ? r.modes.slice(0, 14) : [];
    list.forEach(function (m, i) {
      var o = document.createElement('option');
      o.value = String(i); o.textContent = modeLabel(m);
      els.mode.appendChild(o);
    });
    S.modeIdx = prev >= 0 && prev < list.length ? prev : (list.length ? 0 : -1);
    els.mode.value = String(S.modeIdx);
  }

  function buildMap() {
    S.mapCanvas = null;
    var r = S.result;
    if (!r || S.modeIdx < 0) return;
    var m = r.modes[S.modeIdx];
    if (!m) return;
    var g = r.grid, f = r.fields[m.xy];
    var cv = document.createElement('canvas');
    cv.width = g.nx; cv.height = g.ny;
    var cx = cv.getContext('2d');
    var img = cx.createImageData(g.nx, g.ny);
    for (var c = 0; c < g.nx * g.ny; c++) {
      var k = g.index[c];
      if (k < 0) continue;
      var p = f[k], a = Math.abs(p), o = c * 4;
      if (a < 0.03) { img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255; img.data[o + 3] = 150; continue; }
      if (p > 0) { img.data[o] = 244; img.data[o + 1] = 70; img.data[o + 2] = 120; }
      else { img.data[o] = 56; img.data[o + 1] = 140; img.data[o + 2] = 235; }
      img.data[o + 3] = Math.round(255 * Math.min(0.9, 0.15 + 0.8 * Math.pow(a, 0.8)));
    }
    cx.putImageData(img, 0, 0);
    S.mapCanvas = cv;
  }

  // ---------- resultados en pantalla ----------

  function listenerPoint() {
    var g = S.geom;
    if (!g || !S.poly || PE.check(S.poly)) return null;
    var x = g.lisX, y = g.lisY, out = false;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !PM.pointInPolygon(x, y, S.poly)) {
      var ip = PE.interiorPoint(S.poly);
      out = Number.isFinite(x) && Number.isFinite(y);
      x = ip[0]; y = ip[1];
    }
    return { x: x, y: y, z: Number.isFinite(g.lisZ) ? g.lisZ : 1.2, outside: out };
  }

  function renderResults() {
    var k = CONV();
    var area = S.poly && !PE.check(S.poly) ? PM.polygonArea(S.poly) : null;
    var per = area !== null ? PM.polygonPerimeter(S.poly) : null;
    var H = S.geom && S.geom.H;
    var u = S.unit === 'ft' ? 'ft' : 'm';
    els.area.textContent = area === null ? '–' : fmt(area / (k * k), 1) + ' ' + u + '²';
    els.vol.textContent = area === null || !H ? '–' : fmt((area * H) / (k * k * k), 1) + ' ' + u + '³';
    els.per.textContent = per === null ? '–' : fmt(per / k, 1) + ' ' + u;
    els.del.disabled = !(S.selected >= 0 && S.poly && S.poly.length > 3);

    var r = S.result;
    els.modes.textContent = r ? r.modes.slice(0, 14).map(function (m) { return fmt(m.freqHz, 1); }).join(' · ') : '–';

    els.info.removeAttribute('data-state');
    if (S.geom && S.geom.L && S.geom.W && !S.geom.H) { els.info.textContent = tr('pr.need'); return; }
    if (S.pending || !r || S.modeIdx < 0) { els.info.textContent = S.pending ? tr('pr.computing') : ''; return; }
    var m = r.modes[S.modeIdx], lp = listenerPoint();
    if (!m || !lp) { els.info.textContent = ''; return; }
    var a = Math.abs(PM.sampleField(r, m.xy, lp.x, lp.y));
    var b = Math.abs(Math.cos((m.nz * Math.PI * lp.z) / r.heightM));
    var p = a * b;
    var state = p < 0.2 ? 'node' : p > 0.8 ? 'anti' : 'mid';
    var verdict = tr(state === 'node' ? 'pr.node' : state === 'anti' ? 'pr.anti' : 'pr.mid');
    var text = tr('pr.info', { f: fmt(m.freqHz, 1), p: Math.round(p * 100), a: Math.round(a * 100), b: Math.round(b * 100) }) + ' ' + verdict;
    if (lp.outside) text += ' ' + tr('pr.lis_out');
    els.info.textContent = text;
    els.info.setAttribute('data-state', state);
  }

  // ---------- dibujo ----------

  function sizeCanvas() {
    var dpr = window.devicePixelRatio || 1;
    var rect = els.canvas.getBoundingClientRect();
    var w = Math.max(200, rect.width), h = Math.max(200, rect.height);
    if (els.canvas.width !== Math.round(w * dpr) || els.canvas.height !== Math.round(h * dpr)) {
      els.canvas.width = Math.round(w * dpr);
      els.canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h };
  }

  function currentView(size) {
    if (S.frozenView) return S.frozenView;
    return PE.makeView(S.poly, size.w, size.h, 36);
  }

  function pathPoly(view) {
    ctx.beginPath();
    S.poly.forEach(function (p, i) {
      var c = view.toCanvas(p);
      if (i === 0) ctx.moveTo(c[0], c[1]); else ctx.lineTo(c[0], c[1]);
    });
    ctx.closePath();
  }

  function draw() {
    var size = sizeCanvas();
    ctx.clearRect(0, 0, size.w, size.h);
    ctx.fillStyle = '#060b14';
    ctx.fillRect(0, 0, size.w, size.h);
    if (!S.poly) return;
    var view = currentView(size);

    // grilla de 0,5 m
    var b = PE.bbox(S.poly);
    if (view.scale * 0.5 >= 8) {
      ctx.strokeStyle = 'rgba(148,163,184,0.09)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (var gx = Math.floor(b.x0 * 2) / 2; gx <= b.x1 + 0.5; gx += 0.5) { var cx = view.toCanvas([gx, 0])[0]; ctx.moveTo(cx, 0); ctx.lineTo(cx, size.h); }
      for (var gy = Math.floor(b.y0 * 2) / 2; gy <= b.y1 + 0.5; gy += 0.5) { var cy = view.toCanvas([0, gy])[1]; ctx.moveTo(0, cy); ctx.lineTo(size.w, cy); }
      ctx.stroke();
    }

    pathPoly(view);
    ctx.fillStyle = '#0d1626'; ctx.fill();

    // mapa de presión del modo, recortado a la planta
    if (S.mapCanvas && S.result && !S.invalid) {
      var g = S.result.grid;
      var tl = view.toCanvas([g.x0, g.y0]);
      ctx.save();
      pathPoly(view); ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(S.mapCanvas, tl[0], tl[1], g.nx * g.hx * view.scale, g.ny * g.hy * view.scale);
      ctx.restore();
    }

    pathPoly(view);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = S.invalid ? '#f87171' : '#38bdf8';
    ctx.stroke();

    drawEdgeLabels(view);
    drawMarkers(view);
    drawHandles(view);
  }

  function drawEdgeLabels(view) {
    var k = CONV(), lens = PE.edgeLengths(S.poly);
    ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    S.poly.forEach(function (a, i) {
      var bpt = S.poly[(i + 1) % S.poly.length];
      var mid = [(a[0] + bpt[0]) / 2, (a[1] + bpt[1]) / 2];
      var dx = bpt[0] - a[0], dy = bpt[1] - a[1], len = Math.hypot(dx, dy) || 1;
      var n = [dy / len, -dx / len];
      var probe = [mid[0] + n[0] * 0.05, mid[1] + n[1] * 0.05];
      if (PM.pointInPolygon(probe[0], probe[1], S.poly)) n = [-n[0], -n[1]];
      var c = view.toCanvas(mid);
      var tx = c[0] + n[0] * 15, ty = c[1] + n[1] * 12;
      var label = fmt(lens[i] / k, 2);
      ctx.fillStyle = 'rgba(6,11,20,0.75)';
      var w = ctx.measureText(label).width + 6;
      ctx.fillRect(tx - w / 2, ty - 7, w, 14);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(label, tx, ty);
    });
  }

  function dot(view, p, r, fill, stroke, text) {
    var c = view.toCanvas(p);
    ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke(); }
    if (text) { ctx.fillStyle = '#e2e8f0'; ctx.font = '10px ui-monospace, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, c[0] + r + 3, c[1]); }
  }

  function drawMarkers(view) {
    var g = S.geom;
    if (!g) return;
    if (Number.isFinite(g.spkX) && Number.isFinite(g.spkY) && g.W) {
      dot(view, [g.spkX, g.spkY], 5, '#fb923c', null, 'L');
      dot(view, [g.spkX, g.W - g.spkY], 5, '#fb923c', null, 'R');
    }
    var lp = listenerPoint();
    if (lp) dot(view, [lp.x, lp.y], 6, 'rgba(255,255,255,0.15)', '#ffffff');
  }

  function drawHandles(view) {
    S.poly.forEach(function (p, i) {
      var sel = i === S.selected;
      dot(view, p, sel ? 8 : 6.5, sel ? '#fbbf24' : '#e0f2fe', sel ? '#f59e0b' : '#0284c7');
    });
  }

  // ---------- interacción ----------

  function canvasPoint(ev) {
    var r = els.canvas.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  }

  function hitVertex(view, c) {
    var best = -1, bd = 14;
    S.poly.forEach(function (p, i) {
      var q = view.toCanvas(p), d = Math.hypot(q[0] - c[0], q[1] - c[1]);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  function adopt(poly, kind) {
    S.poly = poly;
    S.kind = kind;
    S.lastValid = PE.clone(poly);
    S.invalid = null;
    S.selected = -1;
    S.solveKey = '';
    persist();
    scheduleSolve(0);
    draw();
    renderResults();
  }

  function onDown(ev) {
    if (!S.poly || (ev.button !== undefined && ev.button > 0)) return;
    els.canvas.focus();
    var size = sizeCanvas(), c = canvasPoint(ev);
    var view = PE.makeView(S.poly, size.w, size.h, 36);
    var hit = hitVertex(view, c);
    if (hit < 0) {
      var w = view.toWorld(c), edge = PE.nearestEdge(S.poly, w);
      if (edge && edge.dist * view.scale < 10 && S.poly.length < PE.MAX_VERTICES) {
        var pt = [PE.snap(edge.point[0]), PE.snap(edge.point[1])];
        var ins = PE.insertVertex(S.poly, edge.index, pt);
        S.poly = ins.poly; hit = ins.index; S.kind = 'custom';
      }
    }
    S.selected = hit;
    if (hit >= 0) {
      S.dragging = true;
      S.frozenView = view;
      try { els.canvas.setPointerCapture(ev.pointerId); } catch (_) { /* sin captura */ }
    }
    draw(); renderResults();
    ev.preventDefault();
  }

  function onMove(ev) {
    var size = sizeCanvas(), c = canvasPoint(ev);
    if (!S.dragging || S.selected < 0) {
      if (S.poly) {
        var v = PE.makeView(S.poly, size.w, size.h, 36);
        els.canvas.style.cursor = hitVertex(v, c) >= 0 ? 'grab' : 'crosshair';
      }
      return;
    }
    var view = S.frozenView;
    var cc = [Math.max(0, Math.min(size.w, c[0])), Math.max(0, Math.min(size.h, c[1]))];
    var w = view.toWorld(cc);
    S.poly[S.selected] = [PE.snap(w[0]), PE.snap(w[1])];
    S.kind = 'custom';
    S.invalid = PE.check(S.poly);
    draw(); renderResults();
  }

  function endDrag() {
    if (!S.dragging) return;
    S.dragging = false;
    S.frozenView = null;
    if (S.invalid) {
      var why = errText(S.invalid);
      S.poly = PE.clone(S.lastValid);
      S.invalid = null;
      showMsg(tr('pr.reverted', { reason: why }), 3500);
    } else {
      S.lastValid = PE.clone(S.poly);
      S.solveKey = '';
      persist();
      scheduleSolve(120);
    }
    draw(); renderResults();
  }

  function removeSelected() {
    if (S.selected < 0 || !S.poly) return;
    var next = PE.removeVertex(S.poly, S.selected);
    if (!next) return;
    var err = PE.check(next);
    if (err) { showMsg(tr('pr.reverted', { reason: errText(err) }), 3500); return; }
    adopt(next, 'custom');
  }

  function onDblClick(ev) {
    if (!S.poly) return;
    var size = sizeCanvas();
    var view = PE.makeView(S.poly, size.w, size.h, 36);
    var hit = hitVertex(view, canvasPoint(ev));
    if (hit >= 0) { S.selected = hit; removeSelected(); }
  }

  function onKey(ev) {
    if (!S.poly || S.selected < 0) return;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { removeSelected(); ev.preventDefault(); return; }
    var step = ev.shiftKey ? 0.2 : PE.STEP_M, dx = 0, dy = 0;
    if (ev.key === 'ArrowLeft') dx = -step; else if (ev.key === 'ArrowRight') dx = step;
    else if (ev.key === 'ArrowUp') dy = -step; else if (ev.key === 'ArrowDown') dy = step;
    else return;
    var next = PE.clone(S.poly), p = next[S.selected];
    next[S.selected] = [PE.snap(p[0] + dx), PE.snap(p[1] + dy)];
    var err = PE.check(next);
    if (err) { showMsg(tr('pr.reverted', { reason: errText(err) }), 2500); }
    else { S.poly = next; S.kind = 'custom'; S.lastValid = PE.clone(next); S.solveKey = ''; persist(); scheduleSolve(250); }
    draw(); renderResults();
    ev.preventDefault();
  }

  function usePreset(kind) {
    if (!S.geom || !S.geom.L || !S.geom.W) { showMsg(tr('pr.need')); return; }
    adopt(PE.presetPlan(kind, S.geom.L, S.geom.W), kind);
  }

  // ---------- arranque ----------

  els.rect.addEventListener('click', function () { usePreset('rectangle'); });
  els.l.addEventListener('click', function () { usePreset('lshape'); });
  els.trap.addEventListener('click', function () { usePreset('trapezoid'); });
  els.chamfer.addEventListener('click', function () { usePreset('chamfer'); });
  els.del.addEventListener('click', removeSelected);
  els.mode.addEventListener('change', function () {
    S.modeIdx = Number(els.mode.value);
    buildMap(); draw(); renderResults();
  });
  els.canvas.addEventListener('pointerdown', onDown);
  els.canvas.addEventListener('pointermove', onMove);
  els.canvas.addEventListener('pointerup', endDrag);
  els.canvas.addEventListener('pointercancel', endDrag);
  els.canvas.addEventListener('dblclick', onDblClick);
  els.canvas.addEventListener('keydown', onKey);
  els.canvas.setAttribute('aria-label', tr('pr.aria'));
  if (window.ResizeObserver) new ResizeObserver(function () { draw(); }).observe(els.canvas);
  else window.addEventListener('resize', draw);

  window.addEventListener('waving:room-geometry', function (e) { onGeometry(e.detail); });
  window.addEventListener('waving:langchange', function () {
    els.canvas.setAttribute('aria-label', tr('pr.aria'));
    refreshModeList(); buildMap(); draw(); renderResults();
  });

  loadSaved();
  if (S.poly) S.lastValid = PE.clone(S.poly);
  window.__polyRoom = { state: S, solveNow: solveNow, draw: draw, maxHz: MAX_HZ };
  if (window.__roomGeom) onGeometry(window.__roomGeom);
  else renderResults();
})();
