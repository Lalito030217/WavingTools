/**
 * WavingTools - Candado de las Estaciones: sin licencia Pro validada, la página queda oculta
 * y solo se muestra el aviso de compra / activación. Si el gate no carga, la página sigue oculta.
 */
(function () {
  'use strict';
  function run() {
    var gate = window.WavingProGate;
    if (gate) gate.lockPageUnlessPro({ backUrl: '../index.html' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
