const $ = (id) => document.getElementById(id);
Chart.defaults.font.family = "Figtree, system-ui, sans-serif";
Chart.defaults.color = "#66726a";
Chart.defaults.animation = matchMedia("(prefers-reduced-motion: reduce)").matches ? false : { duration: 700 };

const COLS = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"];
const LAB = { N: "Azote (N)", P: "Phosphore (P)", K: "Potassium (K)", temperature: "Température",
  humidity: "Humidité", ph: "pH", rainfall: "Pluie" };
const SHORT = { N: "N", P: "P", K: "K", temperature: "Temp.", humidity: "Hum.", ph: "pH", rainfall: "Pluie" };
const pct = (v) => (v * 100).toFixed(1).replace(".", ",") + " %";

function drawModels(rows) {
  new Chart($("c-models"), {
    type: "bar",
    data: { labels: rows.map((r) => r["Modèle"]), datasets: [
      { label: "Validation croisée", data: rows.map((r) => r["CV accuracy (moy)"]), backgroundColor: "#a9d3ae", borderRadius: 6 },
      { label: "Test", data: rows.map((r) => r["Test accuracy"]), backgroundColor: "#2e9a57", borderRadius: 6 },
      { label: "Score F1", data: rows.map((r) => r["Test F1 macro"]), backgroundColor: "#17653a", borderRadius: 6 },
    ] },
    options: { maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { usePointStyle: true } },
        tooltip: { callbacks: { label: (c) => ` ${c.dataset.label} : ${pct(c.raw)}` } } },
      scales: { y: { min: 0.95, max: 1, ticks: { callback: (v) => Math.round(v * 100) + " %" } }, x: { grid: { display: false } } } },
  });
  $("t-models").innerHTML = `<tr><th>Modèle</th><th>Validation</th><th>Test</th><th>F1</th><th>Temps</th></tr>` +
    rows.map((r, i) => `<tr><td>${r["Modèle"]}${i === 0 ? ' <span class="badge">Retenu</span>' : ""}</td>
      <td>${pct(r["CV accuracy (moy)"])}</td><td>${pct(r["Test accuracy"])}</td>
      <td>${pct(r["Test F1 macro"])}</td><td>${r["Temps (s)"]} s</td></tr>`).join("");
}

function drawImportance(imp) {
  const e = Object.entries(imp).sort((a, b) => b[1] - a[1]);
  new Chart($("c-imp"), {
    type: "bar",
    data: { labels: e.map(([k]) => LAB[k] || k), datasets: [{ data: e.map(([, v]) => v),
      backgroundColor: e.map((_, i) => (i < 3 ? "#17653a" : "#a9d3ae")), borderRadius: 8 }] },
    options: { indexAxis: "y", maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${(c.raw * 100).toFixed(1)} % de l'influence` } } },
      scales: { x: { grid: { display: false }, ticks: { callback: (v) => Math.round(v * 100) + " %" } }, y: { grid: { display: false } } } },
  });
}

function drawHeat(corr) {
  const cell = (v) => {
    const c = v >= 0 ? "46,154,87" : "217,138,61";
    return `<span style="background:rgba(${c},${Math.min(Math.abs(v), 1) * 0.85 + 0.08});color:${Math.abs(v) > 0.5 ? "#fff" : "#15221a"}"
      title="${v.toFixed(2)}">${v.toFixed(2)}</span>`;
  };
  $("heat").innerHTML = "<span class='h'></span>" + COLS.map((c) => `<span class="h">${SHORT[c]}</span>`).join("") +
    COLS.map((r) => `<span class="rowl">${SHORT[r]}</span>` + COLS.map((c) => cell(corr[r][c])).join("")).join("");
}

let radar;
function drawRadar(profils) {
  const crops = Object.keys(profils).sort((a, b) => cropFr(a).localeCompare(cropFr(b), "fr"));
  const max = Object.fromEntries(COLS.map((c) => [c, Math.max(...crops.map((k) => profils[k][c]))]));
  [$("s1"), $("s2")].forEach((s) => (s.innerHTML = crops.map((k) => `<option value="${k}">${cropFr(k)}</option>`).join("")));
  $("s1").value = "rice"; $("s2").value = "chickpea";

  const ds = (key, color) => ({ label: cropFr(key), data: COLS.map((c) => profils[key][c] / max[c] * 100),
    raw: COLS.map((c) => profils[key][c]), borderColor: color, backgroundColor: color + "33", pointBackgroundColor: color });
  const update = () => {
    radar.data.datasets = [ds($("s1").value, "#17653a"), ds($("s2").value, "#d98a3d")];
    radar.update();
  };
  radar = new Chart($("c-radar"), {
    type: "radar",
    data: { labels: COLS.map((c) => LAB[c]), datasets: [] },
    options: { maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { usePointStyle: true } },
        tooltip: { callbacks: { label: (c) => ` ${c.dataset.label} : ${c.dataset.raw[c.dataIndex]}` } } },
      scales: { r: { min: 0, max: 100, ticks: { display: false }, pointLabels: { font: { size: 12.5 } } } } },
  });
  $("s1").addEventListener("change", update); $("s2").addEventListener("change", update);
  update();
}

(async function init() {
  try {
    const d = await api("/analytics");
    drawModels(d.comparaison_modeles);
    drawImportance(d.importance_variables);
    drawHeat(d.correlations);
    drawRadar(d.profil_cultures);
  } catch (e) {
    document.querySelector(".page").insertAdjacentHTML("beforeend",
      `<div class="card" style="margin-top:16px"><b>Impossible de charger les statistiques.</b>
       <p class="muted">${e.message}. Vérifiez que l'API est lancée et que data/processed/model_comparison.csv existe.</p></div>`);
  }
})();