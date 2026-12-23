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


  // ---------------------------------------------------------------------------------------
  // Resumen exportable y proyectos (.json)
  // ---------------------------------------------------------------------------------------
  const IO = window.WavingSessionIO;
  const prj = {
    copy: document.getElementById('btn-prj-copy'),
    md: document.getElementById('btn-prj-md'),
    save: document.getElementById('btn-prj-save'),
    open: document.getElementById('btn-prj-open'),
    file: document.getElementById('prj-file'),
    msg: document.getElementById('prj-msg'),
    confirm: document.getElementById('prj-confirm'),
    confirmText: document.getElementById('prj-confirm-text'),
    load: document.getElementById('btn-prj-load'),
    cancel: document.getElementById('btn-prj-cancel')
  };
  let pendingProject = null;

  function say(text, kind) {
    if (!prj.msg) return;
    prj.msg.textContent = text || '';
    prj.msg.className = 'prj-msg' + (kind ? ' ' + kind : '');
  }

  const num = (v, d = 2) => (Number.isFinite(v) ? Number(Number(v).toFixed(d)) : '—');

  function collectSummary() {
    const state = bridge.loadState();
    const meta = state.meta || {};
    const summary = {
      project: (meta.projectName || '').trim(),
      notes: meta.notes || '',
      exportedAt: new Date().toISOString(),
      meta: { unit: meta.unit || 'm', tempC: meta.tempC ?? 20 },
      room: null,
      timeWave: null,
      signalChain: null
    };

    const room = state.room || {};
    const engR = window.RoomStationEngine;
    if (engR && (room.length || room.width || room.height || room.dFront || room.dSide || room.dFloorCeil)) {
      const res = engR.evaluateRoomStation();
      const u = res.unit === 'ft' ? 'ft' : 'm';
      const dims = [room.length, room.width, room.height].every(Number.isFinite)
        ? `${tr('prj.s_dims')}: ${num(room.length)} × ${num(room.width)} × ${num(room.height)} ${u}`
        : null;
      summary.room = {
        kpis: [
          [tr('rep.speed'), `${res.speedOfSound} ${u === 'ft' ? 'ft/s' : 'm/s'}`],
          res.rt60?.sabineSec != null ? [tr('prj.s_rt60_ref'), `${res.rt60.sabineSec} s / ${res.rt60.eyringSec ?? '—'} s`] : null,
          res.schroederHz ? [tr('prj.s_schroeder'), `${res.schroederHz} Hz`] : null,
          [tr('rep.modes_found'), String(res.modes.length)]
        ].filter(Boolean),
        lines: [
          dims,
          `${tr('rep.first_modes')} ${res.modes.slice(0, 8).map((m) => `${m.freqHz} Hz ${m.label}`).join(' · ') || '—'}`
        ].filter(Boolean),
        inputs: IO.inputsLine(room),
        alerts: res.alerts
      };
    }

    const tw = state.timeWave || {};
    const engT = window.TimeWaveStationEngine;
    if (engT && (tw.bpm || tw.freqHz || tw.deltaDist || tw.d1SourceMic || tw.d2MicSpacing || tw.subFc || tw.paDistance)) {
      const res = engT.evaluateTimeWaveStation();
      const kpis = [
        [tr('rep.delay'), res.tempo ? `${res.tempo.delayMs} ms (${res.tempo.subdivision} @ ${res.tempo.bpm} BPM)` : '—'],
        [tr('rep.wavelength'), res.wavelength ? `${res.wavelength.lambdaM} m (${res.wavelength.freqHz} Hz)` : '—'],
        [tr('rep.phase'), res.phase ? `${res.phase.signedPhaseDeg}°` : '—']
      ];
      if (res.sub) kpis.push([tr('prj.s_sub'), tr('tw2.rep_sub_val', { db: num(res.sub.sumAtFcDb, 1), fc: res.sub.fcHz })]);
      if (res.pa) kpis.push([tr('prj.s_pa'), tr('tw2.rep_pa_val', { a: num(res.pa.alignedMs, 1), h: num(res.pa.withHaasMs, 1) })]);
      summary.timeWave = { kpis, lines: [], inputs: IO.inputsLine(tw), alerts: res.alerts };
    }

    const sc = state.signalChain || {};
    const engS = window.SignalChainStationEngine;
    if (engS && (sc.cableLength || sc.gaugeAwg || sc.areaMm2)) {
      const res = engS.evaluateSignalChainStation();
      const kpis = [
        [tr('rep.cable_res'), res.cable ? `${res.cable.resistanceOhm} ohm (${res.cable.material})` : '—'],
        [tr('rep.loss'), res.metrics ? `${res.metrics.lossDb} dB (${res.metrics.loadPowerLossPct}%)` : '—'],
        [tr('rep.df'), res.metrics ? `${res.metrics.effectiveDf}` : '—'],
        [tr('prj.s_load'), `${num(res.loadOhm)} Ω (${res.load.count} × ${res.load.zEach} Ω)`]
      ];
      if (res.response) kpis.push([tr('sc2.r_k_spread'), `${num(res.response.cableSpreadDb)} dB`]);
      summary.signalChain = { kpis, lines: [], inputs: IO.inputsLine(sc), alerts: res.alerts };
    }
    return summary;
  }

  function fileSlug() {
    const name = (bridge.loadState().meta?.projectName || '').trim() || 'wavingtools';
    return name.normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'wavingtools';
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function summaryText() {
    return IO.summaryToMarkdown(collectSummary(), tr);
  }

  function bind(el, fn) {
    if (el) el.addEventListener('click', fn);
  }

  if (IO) {
    bind(prj.copy, async () => {
      const text = summaryText();
      try {
        await navigator.clipboard.writeText(text);
        say(tr('prj.copied'), 'ok');
      } catch (_) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          const done = document.execCommand('copy');
          ta.remove();
          say(done ? tr('prj.copied') : tr('prj.copy_fail'), done ? 'ok' : 'err');
        } catch (__) {
          say(tr('prj.copy_fail'), 'err');
        }
      }
    });

    bind(prj.md, () => {
      download(`${fileSlug()}-summary.md`, summaryText(), 'text/markdown;charset=utf-8');
    });

    bind(prj.save, () => {
      const json = JSON.stringify(IO.exportProject(bridge.loadState()), null, 2);
      download(`${fileSlug()}.wavingtools.json`, json, 'application/json');
      say(tr('prj.saved'), 'ok');
    });

    bind(prj.open, () => {
      if (prj.file) prj.file.click();
    });

    if (prj.file) {
      prj.file.addEventListener('change', async () => {
        const f = prj.file.files && prj.file.files[0];
        prj.file.value = '';
        if (!f) return;
        if (f.size > 400 * 1024) {
          say(tr('prj.err_size'), 'err');
          return;
        }
        const res = IO.importProject(await f.text());
        if (!res.ok) {
          say(tr('prj.err_' + res.error, { v: res.version }), 'err');
          return;
        }
        pendingProject = res.project;
        prj.confirmText.textContent = tr('prj.ask', {
          n: res.project.meta.projectName || tr('prj.unnamed'),
          d: (res.project.exportedAt || '').slice(0, 10) || '—'
        });
        prj.confirm.hidden = false;
        say('');
      });
    }

    bind(prj.cancel, () => {
      pendingProject = null;
      prj.confirm.hidden = true;
    });

    bind(prj.load, () => {
      if (!pendingProject) return;
      const next = IO.mergeIntoState(bridge.loadState(), pendingProject);
      bridge.saveState(next);
      const name = pendingProject.meta.projectName || tr('prj.unnamed');
      pendingProject = null;
      prj.confirm.hidden = true;
      renderReport();
      say(tr('prj.loaded', { n: name }), 'ok');
    });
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
