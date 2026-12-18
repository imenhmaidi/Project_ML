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

const tile = (l, v, h) => `<div class="tile"><small>${l}</small><b>${v}</b><span>${h || ""}</span></div>`;
const f2 = (v, d = 3) => v.toFixed(d).replace(".", ",");

function metricsView(m, t) {
  if (t === "culture") {
    const c = m.culture, worst = [...c.par_classe].sort((a, b) => a.f1 - b.f1).slice(0, 5);
    return `<div class="tiles">
      ${tile("Modèle retenu", c.model, "Meilleur score F1 au test")}
      ${tile("Accuracy", pct(c.accuracy), `Bonnes réponses sur ${c.n_test} parcelles jamais vues`)}
      ${tile("F1 macro", pct(c.f1_macro), "Moyenne des 22 cultures, aucune favorisée")}</div>
      <h4>Cultures les moins bien reconnues</h4>
      <table><tr><th>Culture</th><th>Précision</th><th>Rappel</th><th>F1</th></tr>
      ${worst.map((w) => `<tr><td>${cropFr(w.culture)}</td><td>${pct(w.precision)}</td><td>${pct(w.recall)}</td><td>${pct(w.f1)}</td></tr>`).join("")}</table>
      <p class="mnote">Erreurs : ${c.erreurs.length ? c.erreurs.map((e) => `${cropFr(e.reel)} pris pour ${cropFr(e.predit)} (${e.n})`).join(", ") : "aucune"}.
      Précision : parmi les parcelles annoncées pour une culture, la part qui l'est vraiment. Rappel : parmi les vraies parcelles d'une culture, la part retrouvée.</p>`;
  }
  if (t === "sol") {
    const s = m.sol;
    return `<div class="tiles">
      ${tile("Accuracy", pct(s.accuracy), "Données propres")}
      ${tile("F1 macro", pct(s.f1_macro), "Moyenne des 3 classes")}
      ${tile("Accuracy avec bruit", pct(s.accuracy_bruit), "Mesures perturbées de 20 %")}</div>
      <table><tr><th>Classe</th><th>Rappel</th><th>F1</th></tr>
      ${s.par_classe.map((c) => `<tr><td>${c.classe}</td><td>${pct(c.recall)}</td><td>${pct(c.f1)}</td></tr>`).join("")}</table>
      <p class="mnote">La qualité du sol est définie par des règles agronomiques : le modèle retrouve ces règles, il ne mesure pas un vrai sol. Le score avec bruit est le plus réaliste.</p>`;
  }
  if (t === "segmentation") {
    const g = m.segmentation;
    return `<div class="tiles">
      ${tile("Groupes", g.k, "Types de parcelles")}
      ${tile("Silhouette", f2(g.silhouette), "De -1 à 1, plus haut est mieux")}
      ${tile("Calinski-Harabasz", f2(g.calinski_harabasz, 1), "Plus haut est mieux")}
      ${tile("Davies-Bouldin", f2(g.davies_bouldin), "Plus bas est mieux")}</div>
      <p class="mnote">Effectif par groupe : ${g.tailles.map((n, i) => `groupe ${i} : ${n}`).join(", ")}. Les groupes se recouvrent un peu : les données forment un continuum, d'où une silhouette modeste.</p>`;
  }
  const a = m.anomalies;
  return `<div class="tiles">
    ${tile("Parcelles signalées", a.n, "Isolation Forest")}
    ${tile("Part du jeu de données", pct(a.part), "")}
    ${tile("Contamination choisie", pct(a.contamination), "Réglage, pas une vérité")}</div>
    <p class="mnote">Il n'existe pas de vraie réponse à comparer, donc pas d'accuracy. Une parcelle signalée est rare, pas forcément fausse.</p>`;
}

api("/metrics").then((m) => {
  const show = (t) => ($("mbody").innerHTML = metricsView(m, t));
  show("culture");
  document.querySelectorAll("#mtabs button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#mtabs button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    show(b.dataset.t);
  }));
}).catch((e) => ($("mbody").innerHTML = `<p class="muted">${e.message}</p>`));