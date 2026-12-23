/**
 * WavingTools - Generador de Informe Global consolidado.
 * Lee WavingBridge y evalúa RoomStationEngine, TimeWaveStationEngine y SignalChainStationEngine.
 */
(function (window, document) {
  'use strict';

  const I18N = window.WavingI18N;
  const tr = (key, vars) => (I18N ? I18N.tr(key, vars) : key);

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
      return `<div class="muted">${tr('rep.no_alerts')}</div>`;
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
      els.roomBody.innerHTML = `<div class="muted">${tr('rep.no_room')}</div>`;
      return;
    }

    const res = engine.evaluateRoomStation();
    const topModes =
      res.modes.slice(0, 5).map((m) => `${m.freqHz} Hz ${m.label}`).join(' · ') || '—';
    const sabine = res.rt60?.sabineSec != null ? `${res.rt60.sabineSec} s` : '—';
    const eyring = res.rt60?.eyringSec != null ? `${res.rt60.eyringSec} s` : '—';

    els.roomBody.innerHTML = `
      <div class="kpi-row">
        <div class="kpi">${tr('rep.speed')} <strong>${res.speedOfSound} ${res.unit === 'ft' ? 'ft/s' : 'm/s'}</strong></div>
        <div class="kpi">${tr('rep.sabine')} <strong>${sabine}</strong></div>
        <div class="kpi">${tr('rep.eyring')} <strong>${eyring}</strong></div>
        <div class="kpi">${tr('rep.modes_found')} <strong>${res.modes.length}</strong></div>
      </div>
      <div class="muted">${tr('rep.first_modes')} ${topModes}</div>
      ${renderAlertsHtml(res.alerts)}
    `;
  }

  function renderTwExtrasHtml(res) {
    const f = (v, d = 1) => (Number.isFinite(v) ? Number(v).toFixed(d) : '—');
    const kpis = [];
    if (res.sub) {
      kpis.push(`<div class="kpi">${tr('tw2.rep_sub')} <strong>${tr('tw2.rep_sub_val', { db: f(res.sub.sumAtFcDb), fc: res.sub.fcHz })}</strong></div>`);
    }
    if (res.pa) {
      kpis.push(`<div class="kpi">${tr('tw2.rep_pa')} <strong>${tr('tw2.rep_pa_val', { a: f(res.pa.alignedMs), h: f(res.pa.withHaasMs) })}</strong></div>`);
    }
    return kpis.length ? `<div class="kpi-row">${kpis.join('')}</div>` : '';
  }

  function renderTimeWaveBlock(state) {
    const engine = window.TimeWaveStationEngine;
    const tw = state.timeWave || {};
    const hasTwData =
      tw.bpm || tw.freqHz || tw.deltaDist || tw.d1SourceMic || tw.d2MicSpacing || tw.subFc || tw.paDistance;

    if (!engine || !hasTwData) {
      els.twBody.innerHTML = `<div class="muted">${tr('rep.no_tw')}</div>`;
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
        <div class="kpi">${tr('rep.delay')} <strong>${delayStr}</strong></div>
        <div class="kpi">${tr('rep.wavelength')} <strong>${lambdaStr}</strong></div>
        <div class="kpi">${tr('rep.phase')} <strong>${phaseStr}</strong></div>
      </div>
      ${renderTwExtrasHtml(res)}
      ${renderAlertsHtml(res.alerts)}
    `;
  }

  function renderSignalChainBlock(state) {
    const engine = window.SignalChainStationEngine;
    const sc = state.signalChain || {};
    const hasScData = sc.cableLength || sc.gaugeAwg || sc.areaMm2;

    if (!engine || !hasScData) {
      els.scBody.innerHTML = `<div class="muted">${tr('rep.no_sc')}</div>`;
      return;
    }

    const res = engine.evaluateSignalChainStation();
    const rStr = res.cable ? `${res.cable.resistanceOhm} ohm (${res.cable.material})` : '—';
    const lossStr = res.metrics ? `${res.metrics.lossDb} dB (${res.metrics.loadPowerLossPct}%)` : '—';
    const dfStr = res.metrics ? `${res.metrics.effectiveDf}` : '—';

    els.scBody.innerHTML = `
      <div class="kpi-row">
        <div class="kpi">${tr('rep.cable_res')} <strong>${rStr}</strong></div>
        <div class="kpi">${tr('rep.loss')} <strong>${lossStr}</strong></div>
        <div class="kpi">${tr('rep.df')} <strong>${dfStr}</strong></div>
      </div>
      <div class="kpi-row">
        <div class="kpi">${tr('sc2.w_total')} <strong>${Number(res.loadOhm.toFixed(2))} Ω (${res.load.count} × ${res.load.zEach} Ω)</strong></div>
        ${res.response ? `<div class="kpi">${tr('sc2.r_k_spread')} <strong>${Number(res.response.cableSpreadDb.toFixed(2))} dB</strong></div>` : ''}
      </div>
      ${renderAlertsHtml(res.alerts)}
    `;
  }

  function renderReport() {
    const state = bridge.loadState();
    const meta = state.meta || {};

    els.projectName.value = meta.projectName || '';
    els.notes.value = meta.notes || '';
    els.metaSummary.textContent = tr('rep.meta', { u: meta.unit || 'm', t: meta.tempC ?? 20, sr: meta.sampleRate || 48000 });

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
  window.addEventListener('waving:langchange', renderReport);
})(window, document);
