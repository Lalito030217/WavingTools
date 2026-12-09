<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Estación de Acústica de Sala — WavingTools</title>
  <style>
    :root {
      --bg: #0f172a;
      --panel: #1e293b;
      --border: #334155;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --warn: #f59e0b;
      --info: #60a5fa;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      font-family: system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }

    .container {
      max-width: 1120px;
      margin: 0 auto;
      padding: 1.5rem 1rem 3rem;
    }

    .topbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      margin-bottom: 1.5rem;
    }

    .topbar h1 {
      margin: 0;
      font-size: 1.5rem;
    }

    .topbar p {
      margin: 0.25rem 0 0;
      color: var(--muted);
      font-size: 0.95rem;
    }

    .controls-inline {
      display: flex;
      gap: 0.5rem;
      align-items: center;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 1rem;
      margin-bottom: 1.5rem;
    }

    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1rem;
    }

    .card h2 {
      margin: 0 0 0.75rem;
      font-size: 1.1rem;
    }

    .fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
    }

    label {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      font-size: 0.85rem;
      color: var(--muted);
    }

    input, select, button {
      background: #0f172a;
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0.5rem 0.65rem;
      font-size: 0.95rem;
    }

    input:focus, select:focus {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }

    button {
      cursor: pointer;
      background: #1e293b;
    }

    button.primary {
      background: var(--accent);
      color: #082f49;
      border-color: var(--accent);
      font-weight: 600;
    }

    .kpi-row {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 0.75rem;
      font-size: 0.95rem;
    }

    .kpi strong {
      color: var(--accent);
    }

    .modes-list, .sbir-list, .alerts-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .mode-item, .sbir-item, .alert-item {
      background: #0f172a;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.6rem 0.75rem;
      font-size: 0.9rem;
    }

    .alert-item.warning {
      border-left: 4px solid var(--warn);
    }

    .alert-item.info {
      border-left: 4px solid var(--info);
    }

    .muted {
      color: var(--muted);
      font-size: 0.85rem;
    }
  </style>
</head>
<body>
  <main class="container">
    <header class="topbar">
      <div>
        <h1>Estación de Acústica de Sala</h1>
        <p>Modos propios, RT60 (Sabine y Eyring) y SBIR con estado compartido de sesión.</p>
      </div>
      <div class="controls-inline">
        <label>
          Unidad
          <select id="station-unit">
            <option value="m">Metros (m)</option>
            <option value="ft">Pies (ft)</option>
          </select>
        </label>
        <label>
          Temp (°C)
          <input id="station-temp" type="number" step="0.5" value="20" />
        </label>
        <button id="btn-clear-room" type="button">Limpiar sala</button>
      </div>
    </header>

    <section class="grid">
      <div class="card">
        <h2>1. Dimensiones del recinto</h2>
        <div class="fields">
          <label>Largo (<span class="unit-label">m</span>)
            <input id="inp-length" type="number" step="0.05" min="0.1" placeholder="Ej. 4.60" />
          </label>
          <label>Ancho (<span class="unit-label">m</span>)
            <input id="inp-width" type="number" step="0.05" min="0.1" placeholder="Ej. 3.50" />
          </label>
          <label>Alto (<span class="unit-label">m</span>)
            <input id="inp-height" type="number" step="0.05" min="0.1" placeholder="Ej. 2.70" />
          </label>
          <label>Absorción media (ᾱ, 0–0.99)
            <input id="inp-alpha" type="number" step="0.01" min="0.01" max="0.99" placeholder="Ej. 0.22" />
          </label>
        </div>
      </div>

      <div class="card">
        <h2>2. Fronteras para SBIR (monitores)</h2>
        <div class="fields">
          <label>Pared frontal (<span class="unit-label">m</span>)
            <input id="inp-d-front" type="number" step="0.01" min="0.01" placeholder="Ej. 0.85" />
          </label>
          <label>Pared lateral (<span class="unit-label">m</span>)
            <input id="inp-d-side" type="number" step="0.01" min="0.01" placeholder="Ej. 1.10" />
          </label>
          <label>Piso / Techo (<span class="unit-label">m</span>)
            <input id="inp-d-floor-ceil" type="number" step="0.01" min="0.01" placeholder="Ej. 1.25" />
          </label>
          <label>Distancia escucha (<span class="unit-label">m</span>)
            <input id="inp-listen-dist" type="number" step="0.05" min="0.1" placeholder="Opcional" />
          </label>
        </div>
      </div>
    </section>

    <section class="grid">
      <div class="card">
        <h2>RT60 y contexto físico</h2>
        <div class="kpi-row">
          <div class="kpi">Vel. sonido: <strong id="out-speed">—</strong></div>
          <div class="kpi">Volumen: <strong id="out-volume">—</strong></div>
        </div>
        <div class="kpi-row">
          <div class="kpi">Sabine: <strong id="out-sabine">—</strong></div>
          <div class="kpi">Eyring: <strong id="out-eyring">—</strong></div>
        </div>
        <p class="muted" id="out-rt60-note">Ingresá dimensiones y absorción media (ᾱ) para calcular el decaimiento.</p>
      </div>

      <div class="card">
        <h2>Alertas técnicas</h2>
        <div id="out-alerts" class="alerts-list">
          <div class="muted">Sin alertas activas con los datos actuales.</div>
        </div>
      </div>
    </section>

    <section class="grid">
      <div class="card">
        <h2>Modos propios (hasta 300 Hz)</h2>
        <div id="out-modes" class="modes-list">
          <div class="muted">Completá largo, ancho y alto para listar modos.</div>
        </div>
      </div>

      <div class="card">
        <h2>Interferencia por frontera (SBIR)</h2>
        <div id="out-sbir" class="sbir-list">
          <div class="muted">Ingresá distancias a fronteras para ver cancelaciones y refuerzos.</div>
        </div>
      </div>
    </section>
  </main>

  <script src="../js/waving-bridge.js"></script>
  <script src="../js/room-station-engine.js"></script>
  <script src="../js/room-station.js"></script>
</body>
</html>
