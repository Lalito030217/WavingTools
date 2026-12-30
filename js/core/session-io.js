/**
 * WavingTools - Exportar resumen y guardar/abrir proyectos (sin DOM, sin estado).
 *
 *   - exportProject(state): objeto serializable del proyecto. NUNCA incluye licencia ni datos de Pro.
 *   - importProject(text): valida y sanea un archivo .json (lista blanca de secciones, tipos y tamaño).
 *   - mergeIntoState(state, project): aplica el proyecto sobre el estado actual conservando la licencia.
 *   - summaryToMarkdown(summary, tr): resumen legible en Markdown.
 *
 * Disponible como window.WavingSessionIO (navegador) y por module.exports (Node, para los tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WavingSessionIO = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORMAT = 'wavingtools-project';
  const VERSION = 1;
  const MAX_BYTES = 300 * 1024;
  const SECTIONS = ['room', 'timeWave', 'signalChain'];
  const META_KEYS = ['projectName', 'notes', 'unit', '_lastDataUnit', '_dataUnits', 'tempC', 'sampleRate'];
  const KEY_RE = /^[A-Za-z0-9_]{1,40}$/;

  function isScalar(v) {
    return v === null || typeof v === 'boolean' || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
  }

  /** Copia solo valores simples (y objetos/arreglos de ellos, hasta 3 niveles) con claves seguras. */
  function sanitize(value, depth) {
    if (isScalar(value)) return typeof value === 'string' ? value.slice(0, 5000) : value;
    if (depth >= 3) return undefined;
    if (Array.isArray(value)) {
      return value.slice(0, 200).map((v) => sanitize(v, depth + 1)).filter((v) => v !== undefined);
    }
    if (value && typeof value === 'object') {
      const out = {};
      Object.keys(value).slice(0, 100).forEach((k) => {
        if (!KEY_RE.test(k)) return;
        const v = sanitize(value[k], depth + 1);
        if (v !== undefined) out[k] = v;
      });
      return out;
    }
    return undefined;
  }

  function pick(obj, keys) {
    const out = {};
    keys.forEach((k) => {
      if (obj && obj[k] !== undefined) out[k] = obj[k];
    });
    return out;
  }

  function exportProject(state, now) {
    const s = state || {};
    const project = {
      format: FORMAT,
      version: VERSION,
      exportedAt: (now instanceof Date ? now : new Date()).toISOString(),
      meta: sanitize(pick(s.meta, META_KEYS), 0) || {}
    };
    SECTIONS.forEach((sec) => {
      project[sec] = sanitize(s[sec] || {}, 0) || {};
    });
    return project;
  }

  function importProject(text) {
    if (typeof text !== 'string') return { ok: false, error: 'json' };
    if (text.length > MAX_BYTES) return { ok: false, error: 'size' };
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (_) {
      return { ok: false, error: 'json' };
    }
    if (!raw || typeof raw !== 'object' || raw.format !== FORMAT) return { ok: false, error: 'format' };
    if (!(Number(raw.version) >= 1)) return { ok: false, error: 'format' };
    if (Number(raw.version) > VERSION) return { ok: false, error: 'version', version: raw.version };

    const project = {
      format: FORMAT,
      version: VERSION,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt.slice(0, 40) : null,
      meta: sanitize(pick(raw.meta, META_KEYS), 0) || {}
    };
    if (project.meta.unit && !['m', 'ft'].includes(project.meta.unit)) delete project.meta.unit;
    if (project.meta._lastDataUnit && !['m', 'ft'].includes(project.meta._lastDataUnit)) delete project.meta._lastDataUnit;
    if (project.meta._dataUnits && typeof project.meta._dataUnits === 'object') {
      const clean = {};
      SECTIONS.forEach((sec) => { if (['m', 'ft'].includes(project.meta._dataUnits[sec])) clean[sec] = project.meta._dataUnits[sec]; });
      project.meta._dataUnits = clean;
    } else {
      delete project.meta._dataUnits;
    }
    let count = 0;
    SECTIONS.forEach((sec) => {
      const clean = raw[sec] && typeof raw[sec] === 'object' && !Array.isArray(raw[sec]) ? sanitize(raw[sec], 0) : {};
      project[sec] = clean || {};
      count += Object.keys(project[sec]).filter((k) => project[sec][k] !== null && k !== 'lastTool').length;
    });
    if (!count) return { ok: false, error: 'empty' };
    return { ok: true, project };
  }

  /** Aplica el proyecto sobre el estado actual: reemplaza datos y conserva la licencia y el resto de meta. */
  function mergeIntoState(state, project) {
    const next = Object.assign({}, state);
    next.meta = Object.assign({}, state.meta, project.meta);
    // Las longitudes de las secciones importadas vienen en la unidad del proyecto, no en la del estado anterior.
    next.meta._dataUnits = Object.assign({}, project.meta && project.meta._dataUnits);
    SECTIONS.forEach((sec) => {
      next[sec] = Object.assign({}, project[sec]);
    });
    return next;
  }

  function stripTags(str) {
    return String(str == null ? '' : str)
      .replace(/<[^>]*>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function inputsLine(section) {
    return Object.keys(section || {})
      .filter((k) => k !== 'lastTool' && section[k] !== null && section[k] !== '' && typeof section[k] !== 'object')
      .map((k) => `${k}=${section[k]}`)
      .join(', ');
  }

  function alertsMd(alerts, tr) {
    if (!alerts || !alerts.length) return [`_${tr('prj.s_noalerts')}_`];
    const mark = { warning: '⚠', info: 'ℹ', ok: '✔' };
    return alerts.map((a) => `- ${mark[a.severity] || '•'} **${stripTags(a.title)}** — ${stripTags(a.detail)}`);
  }

  /**
   * summary = { project, notes, meta:{unit,tempC}, exportedAt, room, timeWave, signalChain }
   * Cada sección es null (sin datos) o { inputs, kpis:[[etiqueta, valor]], lines:[texto], alerts }.
   */
  function summaryToMarkdown(summary, tr) {
    const out = [];
    const name = summary.project || tr('prj.unnamed');
    out.push(`# ${name}`);
    out.push(
      `_${tr('prj.s_exported', {
        d: (summary.exportedAt || '').slice(0, 10),
        u: (summary.meta && summary.meta.unit) || 'm',
        t: summary.meta && summary.meta.tempC != null ? summary.meta.tempC : 20
      })}_`
    );
    if (summary.notes && String(summary.notes).trim()) {
      out.push('', `## ${tr('prj.s_notes')}`, String(summary.notes).trim());
    }
    [
      ['room', 'prj.s_room'],
      ['timeWave', 'prj.s_tw'],
      ['signalChain', 'prj.s_sc']
    ].forEach(([key, title]) => {
      const sec = summary[key];
      out.push('', `## ${tr(title)}`);
      if (!sec) {
        out.push(`_${tr('prj.s_nodata')}_`);
        return;
      }
      (sec.kpis || []).forEach(([label, value]) => out.push(`- ${String(label).replace(/\s*:\s*$/, '')}: **${value}**`));
      (sec.lines || []).forEach((l) => out.push(`- ${l}`));
      if (sec.inputs) out.push('', `**${tr('prj.s_inputs')}:** ${sec.inputs}`);
      out.push('', `### ${tr('prj.s_alerts')}`, ...alertsMd(sec.alerts, tr));
    });
    out.push('', `---`, tr('prj.s_footer'));
    return out.join('\n') + '\n';
  }

  return {
    FORMAT,
    VERSION,
    exportProject,
    importProject,
    mergeIntoState,
    summaryToMarkdown,
    stripTags,
    inputsLine
  };
});
