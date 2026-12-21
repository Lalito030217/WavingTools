mkdir -p /home/claude/WavingTools/js/core /home/claude/WavingTools/tests && cat > /home/claude/WavingTools/js/core/acoustics-core.js <<'EOF'
/**
 * WavingTools - Núcleo de física compartido (sin DOM, sin estado).
 *
 * Única fuente de verdad para: velocidad del sonido, conversión de unidades,
 * geometría de fuentes imagen y cálculo de interferencia de frontera (SBIR).
 * Funciona en el navegador (window.WavingCore) y en Node (module.exports),
 * así los mismos cálculos se pueden testear con `node --test tests/`.
 *
 * Convención de coordenadas de sala (metros):
 *   x = largo, medido desde la pared frontal
 *   y = ancho, medido desde la pared izquierda
 *   z = alto, medido desde el piso
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WavingCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const METERS_PER_FOOT = 0.3048;
  const BOUNDARIES = ['front', 'rear', 'left', 'right', 'floor', 'ceiling'];

  /** Velocidad del sonido en aire [m/s]. Aproximación lineal, error < 0,1 % entre 0 y 40 °C. */
  function speedOfSound(tempC) {
    const raw = tempC === null || tempC === undefined || tempC === '' ? NaN : Number(tempC);
    const t = Number.isFinite(raw) ? raw : 20;
    return 331.3 + 0.606 * t;
  }

  /**
   * Convierte a metros. Por defecto rechaza valores <= 0 (devuelve null).
   * opts.allowNegative: acepta valores con signo (p. ej. diferencia de camino entre fuentes).
… (+166 more rows)
