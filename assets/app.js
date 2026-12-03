/* assets/app.js - Global unit state for WavingTools */
window.WavingApp = (() => {
  const UNIT_KEY = "waving_unit";
  const M_TO_FT = 3.280839895;
  const listeners = [];

  function getUnit() {
    const saved = localStorage.getItem(UNIT_KEY);
    return saved === "imperial" ? "imperial" : "metric";
  }

  function toMeters(val) {
    return getUnit() === "metric" ? val : val / M_TO_FT;
  }

  function fromMeters(meters) {
    return getUnit() === "metric" ? meters : meters * M_TO_FT;
  }

  function unitLabel() {
    return getUnit() === "metric" ? "m" : "ft";
  }

  function syncUI() {
    const unit = getUnit();
    const btnM = document.getElementById("btnMetric");
    const btnI = document.getElementById("btnImperial");
    if (btnM) btnM.classList.toggle("active", unit === "metric");
    if (btnI) btnI.classList.toggle("active", unit === "imperial");
    document.querySelectorAll(".u-len").forEach(el => {
      el.textContent = unitLabel();
    });
  }

  function setUnit(nextUnit) {
    const prevUnit = getUnit();
    if (nextUnit !== "metric" && nextUnit !== "imperial") return;
    if (nextUnit === prevUnit) return;
    localStorage.setItem(UNIT_KEY, nextUnit);
    syncUI();
    listeners.forEach(fn => fn(nextUnit, prevUnit));
  }

  function onUnitChange(fn) {
    listeners.push(fn);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const btnM = document.getElementById("btnMetric");
    const btnI = document.getElementById("btnImperial");
    if (btnM) btnM.addEventListener("click", () => setUnit("metric"));
    if (btnI) btnI.addEventListener("click", () => setUnit("imperial"));
    syncUI();
  });

  return { M_TO_FT, getUnit, setUnit, toMeters, fromMeters, unitLabel, onUnitChange, syncUI };
})();
