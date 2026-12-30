/* Web Worker: calcula los modos de una sala poligonal sin trabar la página. */
'use strict';
importScripts('core/room-modes-poly.js');

self.onmessage = function (e) {
  var msg = e.data || {};
  try {
    var r = self.WavingPolyModes.solveModes(msg.opts);
    var transfer = r.fields.map(function (f) { return f.buffer; });
    transfer.push(r.grid.index.buffer);
    self.postMessage({ id: msg.id, ok: true, result: r }, transfer);
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) });
  }
};
