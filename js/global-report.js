/**
 * WavingTools - Generador de Informe Global consolidado.
 * Lee WavingBridge y evalúa RoomStationEngine, TimeWaveStationEngine y SignalChainStationEngine.
 */
(function (window, document) {
  'use strict';

  const bridge = window.WavingBridge;
  if (!bridge) return;

  const els = {
    metaSummary: document.getElementById('report-meta-summary'),
    projectName: document.getElementById('rep-project-name'),
    notes: document.getElementById('rep-notes'),
    btnRefresh: document.getElementById('btn-refresh-report'),
    btnPrint: document.getElementById('btn-print-report'),
    roomBody: document.getElementById('rep-room-body'),
    twBody: document.getElementById('rep-tw-body'),
    scBody: document.getElementById('rep-sc-body')
  };

  function renderAlertsHtml(alerts = []) {
    if (!alerts.length) {
      return '<div class="muted">Sin alertas técnicas activas.</div>';
    }
    return `
      <div class="alerts-list">
        ${alerts
          .map(
            (a) => `
          <div class="alert-item ${a.severity}">
            <div><strong>${a.title}</strong></div>
            <div class="muted">${a.detail}</div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderRoomBlock(state) {
    const engine = window.RoomStationEngine;
    const room = state.room || {};
    const hasRoomData =
      room.length || room.width || room.height || room.dFront || room.dSide || room.dFloorCeil;

    if (!engine || !hasRoomData) {
      els.roomBody.innerHTML = '<div class="muted">Sin datos cargados en Acústica de Sala.</div>';
      return;
    }

    const res = engine.evaluateRoomStation();
    const topModes =
      res.modes.slice(0, 5).map((m) => `${m.freqHz} Hz ${m.label}`).join(' · ') || '—';
    const sabine = res.rt60?.sabineSec != null ? `${res.rt60.sabineSec} s` : '—';
    const eyring = res.rt60?.eyringSec != null ? `${res.rt60.eyringSec} s` : '—';

    els.roomBody.innerHTML = `
      <div class="kpi-row">
        <div class="kpi">Vel. sonido: <strong>${res.speedOfSound} ${res.unit === 'ft' ? 'ft/s' : 'm/s'}</strong></div>
        <div class="kpi">RT60 Sabine: <strong>${sabine}</strong></div>
        <div class="kpi">RT60 Eyring: <strong>${eyring}</strong></div>
        <div class="kpi">Modos detectados: <strong>${res.modes.length}</strong></div>
      </div>
      <div class="muted">Primeros modos: ${topModes}</div>
      ${renderAlertsHtml(res.alerts)}
    `;
  }

  function renderTimeWaveBlock(state) {
    const engine = window.TimeWaveStationEngine;
    const tw = state.timeWave || {};
    const hasTwData =
      tw.bpm || tw.freqHz || tw.deltaDist || tw.d1SourceMic || tw.d2MicSpacing;

    if (!engine || !hasTwData) {
      els.twBody.innerHTML = '<div class="muted">Sin datos cargados en Tiempo, Onda y Fase.</div>';
      return;
    }

    const res = engine.evaluateTimeWaveStation();
    const delayStr = res.tempo
      ? `${res.tempo.delayMs} ms (${res.tempo.subdivision} @ ${res.tempo.bpm} BPM)`
      : '—';
    const lambdaStr = res.wavelength
      ? `${res.wavelength.lambdaM} m (${res.wavelength.freqHz} Hz)`
      : '—';
    const phaseStr = res.phase ? `${res.phase.signedPhaseDeg}°` : '—';

    els.twBody.innerHTML = `
      <div class="kpi-row">
        <div class="kpi">Delay: <strong>${delayStr}</strong></div>
        <div class="kpi">Longitud de onda: <strong>${lambdaStr}</strong></div>
        <div class="kpi">Fase Δφ: <strong>${phaseStr}</strong></div>
      </div>
      ${renderAlertsHtml(res.alerts)}
    `;
  }

  function renderSignalChainBlock(state) {
    const engine = window.SignalChainStationEngine;
    const sc = state.signalChain || {};
    const hasScData = sc.cableLength || sc.gaugeAwg || sc.areaMm2;

    if (!engine || !hasScData) {
      els.scBody.innerHTML = '<div class="muted">Sin datos cargados en Cadena de Señal y Potencia.</div>';
      return;
    }

    const res = engine.evaluateSignalChainStation();
    const rStr = res.cable ? `${res.cable.resistanceOhm} ohm (${res.cable.material})` : '—';
    const lossStr = res.metrics ? `${res.metrics.lossDb} dB (${res.metrics.loadPowerLossPct}%)` : '—';
    const dfStr = res.metrics ? `${res.metrics.effectiveDf}` : '—';

    els.scBody.innerHTML = `
      <div class="kpi-row">
        <div class="kpi">Resistencia cable: <strong>${rStr}</strong></div>
        <div class="kpi">Pérdida: <strong>${lossStr}</strong></div>
        <div class="kpi">DF efectivo: <strong>${dfStr}</strong></div>
      </div>
      ${renderAlertsHtml(res.alerts)}
    `;
  }

  function renderReport() {
    const state = bridge.loadState();
    const meta = state.meta || {};

    els.projectName.value = meta.projectName || '';
    els.notes.value = meta.notes || '';
    els.metaSummary.textContent = `Unidad: ${meta.unit || 'm'} · Temp: ${meta.tempC ?? 20} °C · Sample Rate: ${meta.sampleRate || 48000} Hz`;

    renderRoomBlock(state);
    renderTimeWaveBlock(state);
    renderSignalChainBlock(state);
  }

  els.projectName.addEventListener('input', () => {
    bridge.updateSection('meta', { projectName: els.projectName.value });
  });

  els.notes.addEventListener('input', () => {
    bridge.updateSection('meta', { notes: els.notes.value });
  });

  els.btnRefresh.addEventListener('click', renderReport);
  els.btnPrint.addEventListener('click', () => window.print());

  document.addEventListener('DOMContentLoaded', renderReport);
})(window, document);
