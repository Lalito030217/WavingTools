// Visor 3D de la estación Room: sala, monitores, oyente, sub y primeras reflexiones (fuentes imagen).
// Se compila con `npm run build` (tools/3d) a js/room-3d.js. Usa window.WavingCore para la física.
import {
  Scene, PerspectiveCamera, WebGLRenderer, Group, Vector3, Color, Mesh, BoxGeometry, PlaneGeometry,
  SphereGeometry, CylinderGeometry, EdgesGeometry, LineSegments, LineBasicMaterial, MeshBasicMaterial, BufferGeometry,
  Float32BufferAttribute, DoubleSide, BackSide, CanvasTexture, Sprite, SpriteMaterial, Vector2,
  ShaderMaterial, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const core = window.WavingCore;
const BOUNDS = ['front', 'rear', 'left', 'right', 'floor', 'ceiling'];
const COLORS = { front: 0xff5c9a, rear: 0xff9f43, left: 0x2dd4bf, right: 0xa3e635, floor: 0x818cf8, ceiling: 0xf0abfc };
const tr = (k, v) => (window.WavingI18N ? window.WavingI18N.tr(k, v) : k);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

const wrap = document.getElementById('v3-wrap');
const msg = document.getElementById('v3-msg');
const tableBody = document.getElementById('v3-body');
const foot = document.getElementById('v3-foot');

const state = {
  geom: null, // en metros
  unit: 'm',
  tempC: 20,
  on: new Set(BOUNDS),
  mon: 'both', // L | R | both
  rotate: false,
  framedFor: '',
  modeKey: '', // 'nx,ny,nz' del modo elegido ('' = apagado)
  modes: [],
};

let renderer, scene, camera, controls, group, modeGroup, modeUniforms = null, paths = [], dots = [], visible = false, raf = 0, t0 = performance.now(), tween = null;
let loopLen = 3;
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let webglOk = true;

function showMsg(text) {
  if (!msg) return;
  msg.textContent = text || '';
  msg.style.display = text ? 'flex' : 'none';
}

/* ---------- geometría ---------- */
function toGeom(detail) {
  const g = detail.g;
  const u = detail.unit;
  const m = (v) => core.toMeters(v, u, { allowZero: true });
  const room = { length: m(g.length), width: m(g.width), height: m(g.height) };
  if (![room.length, room.width, room.height].every((v) => Number.isFinite(v) && v > 0)) return null;
  const spk = { x: m(g.spkX), y: m(g.spkY), z: m(g.spkZ) };
  const lis = { x: m(g.lisX), y: m(g.lisY), z: m(g.lisZ) };
  const hasSpk = [spk.x, spk.y, spk.z].every(Number.isFinite);
  const hasLis = [lis.x, lis.y, lis.z].every(Number.isFinite);
  const sub = g.subActive && Number.isFinite(g.subX) && Number.isFinite(g.subY)
    ? { x: m(g.subX), y: m(g.subY), z: 0.3 } : null;
  const desk = Number.isFinite(g.deskHeight) && g.deskHeight > 0 ? m(g.deskHeight) : null;
  return { room, spk: hasSpk ? spk : null, lis: hasLis ? lis : null, sub, desk };
}

function sceneCoord(G) {
  const { length: L, width: W } = G.room;
  return (p) => new Vector3(p.x - L / 2, p.z, p.y - W / 2);
}

function dispose(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); if (m.uniforms && m.uniforms.map && m.uniforms.map.value) m.uniforms.map.value.dispose(); m.dispose(); });
  });
}

function label(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '700 30px system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = color || '#cbd5e1';
  x.fillText(text, 128, 34);
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
  s.scale.set(1.5, 0.375, 1);
  return s;
}

function box(w, h, d, color, opacity) {
  const geo = new BoxGeometry(w, h, d);
  const mesh = new Mesh(geo, new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  const edges = new LineSegments(new EdgesGeometry(geo), new LineBasicMaterial({ color }));
  mesh.add(edges);
  return mesh;
}

function fatLine(points, color, width, opacity) {
  const geo = new LineGeometry();
  geo.setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
  const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false });
  mat.resolution = new Vector2(wrap.clientWidth || 600, wrap.clientHeight || 360);
  const line = new Line2(geo, mat);
  line.computeLineDistances();
  return line;
}

function polyLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += pts[i].distanceTo(pts[i - 1]);
  return s;
}

function bouncePoint(room, img, lis, b) {
  const plane = { front: ['x', 0], rear: ['x', room.length], left: ['y', 0], right: ['y', room.width], floor: ['z', 0], ceiling: ['z', room.height] }[b];
  const [ax, val] = plane;
  const den = img[ax] - lis[ax];
  const t = den === 0 ? 0.5 : (val - lis[ax]) / den;
  return { x: lis.x + t * (img.x - lis.x), y: lis.y + t * (img.y - lis.y), z: lis.z + t * (img.z - lis.z) };
}

/* ---------- construcción de la escena ---------- */
function build() {
  if (!renderer) return;
  if (group) { scene.remove(group); dispose(group); }
  paths = []; dots = [];
  const G = state.geom;
  if (!G) { showMsg(tr('v3.need')); return; }
  showMsg('');
  const P = sceneCoord(G);
  const { length: L, width: W, height: H } = G.room;
  group = new Group();

  // sala: caras tenues, aristas y cuadrícula del piso
  const shell = new Mesh(new BoxGeometry(L, H, W), new MeshBasicMaterial({ color: 0x6d5bd0, transparent: true, opacity: 0.05, side: BackSide, depthWrite: false }));
  shell.position.set(0, H / 2, 0);
  group.add(shell);
  const edges = new LineSegments(new EdgesGeometry(new BoxGeometry(L, H, W)), new LineBasicMaterial({ color: 0x7c8db5 }));
  edges.position.set(0, H / 2, 0);
  group.add(edges);
  const front = new Mesh(new PlaneGeometry(W, H), new MeshBasicMaterial({ color: 0xff5c9a, transparent: true, opacity: 0.10, side: DoubleSide, depthWrite: false }));
  front.rotation.y = Math.PI / 2;
  front.position.set(-L / 2 + 0.002, H / 2, 0);
  group.add(front);
  const gridPts = [];
  const step = 0.5;
  for (let x = 0; x <= L + 1e-6; x += step) gridPts.push(x - L / 2, 0.002, -W / 2, x - L / 2, 0.002, W / 2);
  for (let y = 0; y <= W + 1e-6; y += step) gridPts.push(-L / 2, 0.002, y - W / 2, L / 2, 0.002, y - W / 2);
  const gg = new BufferGeometry();
  gg.setAttribute('position', new Float32BufferAttribute(gridPts, 3));
  group.add(new LineSegments(gg, new LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.55 })));
  const fl = label(tr('v3.front'), '#ff9ec0');
  fl.position.set(-L / 2 + 0.05, H + 0.3, 0);
  group.add(fl);

  // escritorio / consola (plano finito, solo ilustrativo)
  if (G.desk && G.spk && G.lis && G.desk < H) {
    const x0 = Math.min(G.spk.x - 0.2, G.lis.x - 0.4);
    const x1 = Math.max(G.spk.x + 0.5, G.lis.x + 0.3);
    const dm = new Mesh(new PlaneGeometry(x1 - x0, Math.min(W, 1.8)), new MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.18, side: DoubleSide, depthWrite: false }));
    dm.rotation.x = -Math.PI / 2;
    dm.position.copy(P({ x: (x0 + x1) / 2, y: W / 2, z: G.desk }));
    group.add(dm);
    const dl = new LineSegments(new EdgesGeometry(new PlaneGeometry(x1 - x0, Math.min(W, 1.8))), new LineBasicMaterial({ color: 0xa855f7 }));
    dl.rotation.x = -Math.PI / 2;
    dl.position.copy(dm.position);
    group.add(dl);
  }

  // sub
  if (G.sub) {
    const sb = box(0.4, 0.5, 0.4, 0xa855f7, 0.35);
    sb.position.copy(P({ x: G.sub.x, y: G.sub.y, z: 0.25 }));
    group.add(sb);
  }

  if (!G.spk || !G.lis) {
    showMsg(tr('v3.need_pos'));
  } else {
    const mons = [{ id: 'L', p: G.spk }, { id: 'R', p: { x: G.spk.x, y: W - G.spk.y, z: G.spk.z } }];
    mons.forEach((mo) => {
      const mb = box(0.24, 0.36, 0.28, 0x38bdf8, 0.35);
      mb.position.copy(P(mo.p));
      group.add(mb);
      const tag = label(mo.id, '#bae6fd');
      tag.scale.set(0.7, 0.175, 1);
      tag.position.copy(P({ x: mo.p.x, y: mo.p.y, z: mo.p.z + 0.38 }));
      group.add(tag);
    });
    // oyente
    const head = new Mesh(new SphereGeometry(0.11, 20, 14), new MeshBasicMaterial({ color: 0xf59e0b }));
    head.position.copy(P(G.lis));
    group.add(head);
    const stem = new Mesh(new CylinderGeometry(0.012, 0.012, G.lis.z, 8), new MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.35 }));
    stem.position.copy(P({ x: G.lis.x, y: G.lis.y, z: G.lis.z / 2 }));
    group.add(stem);

    // trayectos: directo + 6 primeras reflexiones por monitor
    const lisV = P(G.lis);
    mons.forEach((mo) => {
      const spkV = P(mo.p);
      const direct = [spkV, lisV];
      paths.push({ mon: mo.id, b: 'direct', pts: direct, len: polyLength(direct), line: fatLine(direct, 0xf8fafc, 3, 1) });
      BOUNDS.forEach((b) => {
        const img = core.imageSource(G.room, mo.p, b);
        const bp = bouncePoint(G.room, img, G.lis, b);
        const pts = [spkV, P(bp), lisV];
        paths.push({ mon: mo.id, b, pts, len: polyLength(pts), line: fatLine(pts, COLORS[b], 2, 0.92) });
      });
    });
    const maxLen = Math.max(...paths.map((p) => p.len));
    loopLen = 2.6 + 0.9;
    const speed = maxLen / 2.6;
    paths.forEach((p) => {
      p.speed = speed;
      group.add(p.line);
      const dot = new Mesh(new SphereGeometry(0.06, 12, 10), new MeshBasicMaterial({ color: p.b === 'direct' ? 0xffffff : COLORS[p.b] }));
      group.add(dot);
      p.dot = dot;
    });
    applyVisibility();
  }
  scene.add(group);
  fitCamera(false);
}

function applyVisibility() {
  paths.forEach((p) => {
    const monOk = state.mon === 'both' || state.mon === p.mon;
    const show = monOk && (p.b === 'direct' || state.on.has(p.b));
    p.show = show;
    p.line.visible = show;
    p.dot.visible = show;
  });
}


/* ---------- presión de los modos propios ---------- */
const MODE_PLANE_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
const MODE_PLANE_FRAG = `
varying vec2 vUv; uniform sampler2D map; uniform float phase;
void main(){
  float v = (texture2D(map, vUv).r - 0.5) * 2.0;
  float a = v * phase;
  vec3 pos = vec3(1.0, 0.36, 0.55);
  vec3 neg = vec3(0.25, 0.58, 1.0);
  vec3 col = a >= 0.0 ? pos : neg;
  float alpha = pow(abs(a), 0.85) * 0.8;
  float node = 1.0 - smoothstep(0.0, 0.06, abs(v));
  col = mix(col, vec3(1.0), node * 0.9);
  alpha = max(alpha, node * 0.55);
  gl_FragColor = vec4(col, alpha);
}`;

function modeValue(m, room, p) {
  return Math.cos((m.nx * Math.PI * p.x) / room.length)
    * Math.cos((m.ny * Math.PI * p.y) / room.width)
    * Math.cos((m.nz * Math.PI * p.z) / room.height);
}

function modeTexture(m, room, kind, lisZ, lisY) {
  const N = 160;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const v = (j + 0.5) / N;
      const p = kind === 'h'
        ? { x: u * room.length, y: (1 - v) * room.width, z: lisZ }
        : { x: u * room.length, y: lisY, z: v * room.height };
      const val = modeValue(m, room, p);
      const o = (j * N + i) * 4;
      data[o] = Math.round((val * 0.5 + 0.5) * 255);
      data[o + 1] = data[o + 2] = 0;
      data[o + 3] = 255;
    }
  }
  const tex = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function currentMode() {
  return state.modes.find((m) => `${m.nx},${m.ny},${m.nz}` === state.modeKey) || null;
}

function refreshModeList() {
  const sel = document.getElementById('v3-mode');
  const G = state.geom;
  if (!sel) return;
  if (!G || !window.WavingRoom) { state.modes = []; sel.innerHTML = `<option value="">${tr('v3.mode_off')}</option>`; return; }
  const c = core.speedOfSound(state.tempC);
  state.modes = window.WavingRoom.roomModes(G.room.length, G.room.width, G.room.height, c, 400).slice(0, 14);
  const keep = state.modeKey;
  sel.innerHTML = `<option value="">${tr('v3.mode_off')}</option>` + state.modes.map((m) => {
    const key = `${m.nx},${m.ny},${m.nz}`;
    return `<option value="${key}">(${m.nx},${m.ny},${m.nz}) · ${m.freqHz.toFixed(1)} Hz · ${tr('v3.mt.' + m.type)}</option>`;
  }).join('');
  if (!state.modes.some((m) => `${m.nx},${m.ny},${m.nz}` === keep)) state.modeKey = '';
  sel.value = state.modeKey;
}

function buildMode() {
  if (modeGroup) { scene.remove(modeGroup); dispose(modeGroup); modeGroup = null; modeUniforms = null; }
  const G = state.geom;
  const m = currentMode();
  const info = document.getElementById('v3-mode-info');
  if (!G || !m) { if (info) { info.textContent = ''; info.dataset.state = ''; } return; }
  const { length: L, width: W, height: H } = G.room;
  const lisZ = G.lis ? G.lis.z : Math.min(1.2, H * 0.4);
  const lisY = G.lis ? G.lis.y : W / 2;
  modeGroup = new Group();
  modeUniforms = { phase: { value: 1 } };
  const mk = (kind) => new ShaderMaterial({
    vertexShader: MODE_PLANE_VERT, fragmentShader: MODE_PLANE_FRAG, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { map: { value: modeTexture(m, G.room, kind, lisZ, lisY) }, phase: modeUniforms.phase },
  });
  const hz = new Mesh(new PlaneGeometry(L, W), mk('h'));
  hz.rotation.x = -Math.PI / 2;
  hz.position.set(0, lisZ + 0.001, 0);
  const vt = new Mesh(new PlaneGeometry(L, H), mk('v'));
  vt.position.set(0, H / 2, lisY - W / 2);
  hz.renderOrder = 2; vt.renderOrder = 2;
  modeGroup.add(hz, vt);
  scene.add(modeGroup);

  // lectura en la posición de escucha y en el monitor
  if (info) {
    if (G.lis) {
      const pl = Math.abs(modeValue(m, G.room, G.lis));
      const ps = G.spk ? Math.abs(modeValue(m, G.room, G.spk)) : null;
      const pct = Math.round(pl * 100);
      const st = pl < 0.2 ? 'node' : pl > 0.8 ? 'anti' : 'mid';
      info.dataset.state = st;
      info.textContent = tr('v3.mode_info', { f: m.freqHz.toFixed(1), p: pct, s: ps == null ? '—' : Math.round(ps * 100) }) + ' ' + tr('v3.mode_' + st);
    } else {
      info.dataset.state = '';
      info.textContent = tr('v3.need_pos');
    }
  }
}

/* ---------- cámara ---------- */
function presets() {
  const G = state.geom;
  const { length: L, width: W, height: H } = G.room;
  const halfV = (camera.fov * Math.PI) / 360;
  const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
  const half = Math.min(halfV, halfH);
  const fit = (r) => (r / Math.sin(half)) * 1.0;
  const center = new Vector3(0, H * 0.45, 0);
  const at = (dir, r) => center.clone().add(new Vector3(...dir).normalize().multiplyScalar(fit(r)));
  const rAll = 0.5 * Math.hypot(L, W, H);
  return {
    persp: { pos: at([0.9, 0.6, 1.0], rAll * 0.9), target: center },
    top: { pos: new Vector3(0.001, fit(0.5 * Math.hypot(L, W)), 0), target: new Vector3(0, 0, 0) },
    side: { pos: at([0, 0.12, 1], 0.5 * Math.hypot(L, H)), target: center },
    front: { pos: at([1, 0.12, 0], 0.5 * Math.hypot(W, H)), target: center },
  };
}

function fitCamera(force, name = 'persp', animate = false) {
  if (!state.geom) return;
  const key = [state.geom.room.length, state.geom.room.width, state.geom.room.height].map((v) => v.toFixed(1)).join('x');
  if (!force && key === state.framedFor) return;
  state.framedFor = key;
  const pr = presets()[name];
  if (!animate) {
    camera.position.copy(pr.pos);
    controls.target.copy(pr.target);
    controls.update();
    return;
  }
  tween = { t: 0, fromPos: camera.position.clone(), fromTgt: controls.target.clone(), toPos: pr.pos, toTgt: pr.target };
}

/* ---------- tabla ---------- */
function fmtLen(m) {
  return state.unit === 'ft' ? `${(m / 0.3048).toFixed(2)} ft` : `${m.toFixed(2)} m`;
}

function renderTable() {
  if (!tableBody) return;
  const G = state.geom;
  if (!G || !G.spk || !G.lis) {
    tableBody.innerHTML = '';
    if (foot) foot.textContent = '';
    return;
  }
  const c = core.speedOfSound(state.tempC);
  const monP = state.mon === 'R' ? { x: G.spk.x, y: G.room.width - G.spk.y, z: G.spk.z } : G.spk;
  const direct = Math.hypot(G.lis.x - monP.x, G.lis.y - monP.y, G.lis.z - monP.z);
  const rows = BOUNDS.map((b) => {
    const d = core.boundaryPathDifference(G.room, monP, G.lis, b);
    return { b, d, ms: (d / c) * 1000, f: d > 0 ? c / (2 * d) : null };
  });
  const minD = Math.min(...rows.map((r) => r.d));
  tableBody.innerHTML = rows.map((r) => `
    <tr class="${r.d === minD ? 'v3-min' : ''}">
      <td><label class="v3-chk"><input type="checkbox" data-b="${r.b}" ${state.on.has(r.b) ? 'checked' : ''}><i style="background:${hex(COLORS[r.b])}"></i>${tr('v3.b.' + r.b)}</label></td>
      <td>${fmtLen(r.d)}</td>
      <td>${r.ms.toFixed(1)} ms</td>
      <td>${r.f ? Math.round(r.f) + ' Hz' : '—'}</td>
    </tr>`).join('');
  if (foot) foot.textContent = tr('v3.direct_foot', { d: fmtLen(direct), ms: ((direct / c) * 1000).toFixed(1), mon: state.mon === 'R' ? 'R' : 'L' });
}

/* ---------- ciclo de dibujo ---------- */
function resize() {
  if (!renderer) return;
  const w = Math.max(120, wrap.clientWidth);
  const h = Math.max(120, wrap.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  paths.forEach((p) => p.line.material.resolution.set(w, h));
}

function frame(now) {
  raf = 0;
  if (!visible || document.hidden) return;
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000);
  frame.last = now;
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 0.45);
    const k = 1 - Math.pow(1 - tween.t, 3);
    camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
    controls.target.lerpVectors(tween.fromTgt, tween.toTgt, k);
    if (tween.t >= 1) tween = null;
  }
  controls.autoRotate = state.rotate;
  controls.update();
  if (modeUniforms) modeUniforms.phase.value = REDUCED ? 1 : Math.cos(((now - t0) / 1000) * 2 * Math.PI * 0.35);
  const t = ((now - t0) / 1000) % loopLen;
  paths.forEach((p) => {
    if (!p.show) return;
    const s = p.speed * t;
    if (s >= p.len) { p.dot.visible = false; return; }
    p.dot.visible = true;
    let acc = 0;
    for (let i = 1; i < p.pts.length; i++) {
      const seg = p.pts[i].distanceTo(p.pts[i - 1]);
      if (s <= acc + seg) { p.dot.position.lerpVectors(p.pts[i - 1], p.pts[i], (s - acc) / seg); break; }
      acc += seg;
    }
  });
  renderer.render(scene, camera);
  schedule();
}

function schedule() {
  if (!raf && visible) raf = requestAnimationFrame(frame);
}

/* ---------- arranque ---------- */
function init() {
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    webglOk = false;
    showMsg(tr('v3.nowebgl'));
    return;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x060b14, 1);
  const cv = renderer.domElement;
  cv.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;border-radius:8px';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', tr('v3.title'));
  wrap.appendChild(cv);
  // la rueda solo hace zoom con Ctrl/⌘ (si no, la página sigue scrolleando)
  cv.addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey)) e.stopImmediatePropagation(); }, { capture: true, passive: true });
  scene = new Scene();
  camera = new PerspectiveCamera(42, 1.6, 0.05, 200);
  controls = new OrbitControls(camera, cv);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotateSpeed = 1.4;
  controls.maxPolarAngle = Math.PI * 0.499;
  controls.minDistance = 1;
  controls.maxDistance = 60;
  new ResizeObserver(resize).observe(wrap);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) { frame.last = 0; schedule(); } }, { threshold: 0.05 }).observe(wrap);
  document.addEventListener('visibilitychange', schedule);
  resize();
}

function setGeometry(detail) {
  const hadRoom = state.geom ? `${state.geom.room.length}|${state.geom.room.width}|${state.geom.room.height}|${state.tempC}` : '';
  if (!detail || !detail.g) return;
  state.unit = detail.unit === 'ft' ? 'ft' : 'm';
  state.tempC = Number.isFinite(detail.tempC) ? detail.tempC : 20;
  state.geom = toGeom(detail);
  build();
  const nowRoom = state.geom ? `${state.geom.room.length}|${state.geom.room.width}|${state.geom.room.height}|${state.tempC}` : '';
  if (nowRoom !== hadRoom || !state.modes.length) refreshModeList();
  buildMode();
  renderTable();
  schedule();
}

function bindUi() {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); return el; };
  const views = { 'v3-persp': 'persp', 'v3-top': 'top', 'v3-side': 'side', 'v3-front': 'front' };
  Object.entries(views).forEach(([id, name]) => on(id, () => { fitCamera(true, name, true); schedule(); }));
  const rot = on('v3-rotate', () => { state.rotate = !state.rotate; rot.classList.toggle('is-active', state.rotate); schedule(); });
  const monBtns = { 'v3-mon-l': 'L', 'v3-mon-r': 'R', 'v3-mon-both': 'both' };
  Object.entries(monBtns).forEach(([id, v]) => on(id, () => {
    state.mon = v;
    Object.keys(monBtns).forEach((k) => document.getElementById(k)?.classList.toggle('is-active', monBtns[k] === v));
    applyVisibility();
    renderTable();
  }));
  document.getElementById('v3-table')?.addEventListener('change', (e) => {
    const b = e.target?.dataset?.b;
    if (!b) return;
    if (e.target.checked) state.on.add(b); else state.on.delete(b);
    applyVisibility();
  });
  document.getElementById('v3-mode')?.addEventListener('change', (e) => { state.modeKey = e.target.value; buildMode(); document.getElementById('v3-mode-hint').style.display = state.modeKey ? 'block' : 'none'; });
  window.addEventListener('waving:room-geometry', (e) => setGeometry(e.detail));
  window.addEventListener('waving:langchange', () => { build(); refreshModeList(); buildMode(); renderTable(); });
}

if (wrap && core) {
  init();
  if (webglOk) {
    bindUi();
    setGeometry(window.__roomGeom);
  }
  window.__room3d = { state, ready: true };
}
