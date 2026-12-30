'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const CODE = fs.readFileSync(path.join(__dirname, '../js/waving-bridge.js'), 'utf8');

/** Un "navegador": el almacenamiento persiste entre recargas, el puente se vuelve a cargar cada vez. */
function makeBrowser() {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  return {
    load() {
      const win = { localStorage, location: { href: '' } };
      new Function('window', CODE)(win);
      return win.WavingBridge;
    }
  };
}

const near = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} esperado ${b}, obtenido ${a}`);

/** Replica lo que hacen las estaciones: hidratar (leer) y persistir el formulario completo. */
function station(bridge, section, keys) {
  return {
    hydrate() {
      const { meta, section: s } = bridge.getNormalizedSection(section, keys);
      return { unit: meta.unit, values: s };
    },
    persist(values) {
      const unit = bridge.loadState().meta.unit;
      bridge.updateSection('meta', { unit, tempC: 20 });
      bridge.updateSection(section, values, { lengthUnit: unit, lengthKeys: keys });
    },
    toggle(unit) { bridge.setActiveUnit(unit); }
  };
}

const ROOM_KEYS = ['length', 'width', 'height'];

test('pies → metros → pies sin editar: las medidas vuelven iguales (antes daba 1,83 m)', () => {
  const b = makeBrowser().load();
  const room = station(b, 'room', ROOM_KEYS);
  room.persist({ length: 6, width: 4, height: 3 }); // guardado en metros
  room.toggle('ft');
  near(room.hydrate().values.length, 6 / 0.3048, 1e-6, 'ft');
  room.toggle('m');
  near(room.hydrate().values.length, 6, 1e-9, 'm');
  room.toggle('ft');
  near(room.hydrate().values.width, 4 / 0.3048, 1e-6, 'ft otra vez');
});

test('editar en pies y recargar: no se vuelve a convertir (antes daba 65,6 ft)', () => {
  const browser = makeBrowser();
  let b = browser.load();
  let room = station(b, 'room', ROOM_KEYS);
  room.persist({ length: 6, width: 4, height: 3 });
  room.toggle('ft');
  room.persist({ length: 20, width: 13, height: 10 }); // el usuario escribe en pies
  b = browser.load(); room = station(b, 'room', ROOM_KEYS); // recarga
  const h = room.hydrate();
  assert.strictEqual(h.unit, 'ft');
  near(h.values.length, 20, 1e-9, 'recarga en ft');
  room.toggle('m');
  near(room.hydrate().values.length, 20 * 0.3048, 1e-9, 'a metros');
  room.toggle('ft');
  near(room.hydrate().values.length, 20, 1e-9, 'y de vuelta');
});

test('cada sección tiene su unidad: editar Time/Wave en pies no corrompe Room', () => {
  const b = makeBrowser().load();
  const room = station(b, 'room', ROOM_KEYS);
  const tw = station(b, 'timeWave', ['deltaDist']);
  room.persist({ length: 6, width: 4, height: 3 }); // Room en metros
  room.toggle('ft');
  tw.persist({ deltaDist: 10 }); // Time/Wave en pies
  // Room sigue valiendo 6 m aunque ahora la unidad activa es ft
  near(room.hydrate().values.length, 6 / 0.3048, 1e-6, 'Room en ft');
  room.toggle('m');
  near(room.hydrate().values.length, 6, 1e-9, 'Room en m');
  near(tw.hydrate().values.deltaDist, 10 * 0.3048, 1e-9, 'Time/Wave en m');
});

test('si el parche no reescribe una longitud guardada en otra unidad, se convierte', () => {
  const b = makeBrowser().load();
  const keys = ['length', 'width', 'height'];
  b.updateSection('meta', { unit: 'm' });
  b.updateSection('room', { length: 6, width: 4, height: 3 }, { lengthUnit: 'm', lengthKeys: keys });
  b.setActiveUnit('ft');
  b.updateSection('meta', { unit: 'ft' });
  b.updateSection('room', { length: 25 }, { lengthUnit: 'ft', lengthKeys: keys }); // solo escribe el largo
  const s = b.loadState().room;
  assert.strictEqual(s.length, 25);
  near(s.width, 4 / 0.3048, 1e-9, 'el ancho quedó convertido a ft');
  near(s.height, 3 / 0.3048, 1e-9);
});

test('los parches parciales (sin opts) no tocan la unidad de los datos', () => {
  const b = makeBrowser().load();
  const room = station(b, 'room', ROOM_KEYS);
  room.persist({ length: 6, width: 4, height: 3 });
  room.toggle('ft');
  b.updateSection('room', { treatments: [{ id: 1 }] }); // p. ej. tratamientos acústicos
  room.toggle('m');
  near(room.hydrate().values.length, 6, 1e-9);
  assert.deepStrictEqual(b.loadState().room.treatments, [{ id: 1 }]);
});

test('transferToStation anota la unidad de la calculadora para esa sección', () => {
  const b = makeBrowser().load();
  b.transferToStation({ domain: 'room', data: { length: 20 }, meta: { unit: 'ft' } });
  const room = station(b, 'room', ROOM_KEYS);
  const h = room.hydrate();
  assert.strictEqual(h.unit, 'ft');
  near(h.values.length, 20, 1e-9);
  room.toggle('m');
  near(room.hydrate().values.length, 20 * 0.3048, 1e-9);
});

test('sesiones viejas sin unidades por sección siguen leyéndose con _lastDataUnit', () => {
  const browser = makeBrowser();
  const b0 = browser.load();
  b0.saveState({
    meta: { unit: 'ft', _lastDataUnit: 'm', tempC: 20 },
    room: { length: 6 }, timeWave: {}, signalChain: {}, report: { includedDomains: [] }
  });
  const b = browser.load();
  near(b.getNormalizedSection('room', ['length']).section.length, 6 / 0.3048, 1e-6);
});
