const $ = (id) => document.getElementById(id);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
Chart.defaults.font.family = "Figtree, system-ui, sans-serif";
Chart.defaults.color = "#66726a";
Chart.defaults.animation = reduce ? false : { duration: 700 };

const SOL = { Faible: "#d98a3d", Moyenne: "#a9d3ae", Bonne: "#17653a" };
const EAU = { Faible: "#2e9a57", "Modéré": "#e0b44c", "Élevé": "#c4584a" };
const METERS = [  // [clé, libellé, maximum de l'échelle, unité]
  ["N", "Azote (N)", 200, ""], ["P", "Phosphore (P)", 200, ""], ["K", "Potassium (K)", 300, ""],
  ["ph", "pH", 10, ""], ["temperature", "Température", 50, " °C"],
  ["humidity", "Humidité", 100, " %"], ["rainfall", "Pluviométrie", 500, " mm"],
];
let dash, stats, solChart;

function doughnut(canvas, counts, colors) {
  const labels = Object.keys(colors).filter((k) => counts[k] !== undefined);
  return new Chart(canvas, {
    type: "doughnut",
    data: { labels, datasets: [{ data: labels.map((k) => counts[k]), backgroundColor: labels.map((k) => colors[k]),
      borderWidth: 3, borderColor: "#f8f9f7", hoverOffset: 8 }] },
    options: { maintainAspectRatio: false, cutout: "68%",
      plugins: { legend: { position: "bottom", labels: { usePointStyle: true, padding: 16 } } } },
  });
}

function drawSol(src) {
  const counts = src === "data" ? dash.qualite_sol
    : Object.fromEntries(stats.qualite_sol.map((r) => [r.classe, r.n]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  $("sol-sub").textContent = src === "data" ? "Jeu de données" : "Vos prédictions";
  $("sol-total").textContent = total.toLocaleString("fr-FR");
  if (solChart) solChart.destroy();
  solChart = doughnut($("c-sol"), counts, SOL);
}

document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  drawSol(b.dataset.src);
}));

function drawSegments() {
  const segs = [...dash.segments].sort((a, b) => b.n - a.n);
  new Chart($("c-seg"), {
    type: "bar",
    data: { labels: segs.map((s) => s.nom), datasets: [{ data: segs.map((s) => s.n),
      backgroundColor: "#2e9a57", hoverBackgroundColor: "#17653a", borderRadius: 8 }] },
    options: { indexAxis: "y", maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.raw} parcelles` } } },
      scales: { x: { grid: { display: false } }, y: { grid: { display: false } } } },
  });
}

function drawMeters() {
  $("meters").innerHTML = METERS.map(([k, label, max, unit]) => {
    const v = dash.moyennes[k];
    return `<div class="meter"><span>${label}</span>
      <div class="bar"><i data-w="${Math.min(v / max * 100, 100)}"></i></div><output>${v}${unit}</output></div>`;
  }).join("");
  requestAnimationFrame(() => document.querySelectorAll(".meter i").forEach((i) => (i.style.width = i.dataset.w + "%")));
}

function drawRank() {
  const list = stats.top_cultures.slice(0, 6);
  if (!list.length) {
    $("rank").innerHTML = `<div class="empty"><p>Aucune prédiction pour l'instant.</p>
      <a class="btn primary" href="prediction.html">Lancer une prédiction</a></div>`;
    return;
  }
  const max = list[0].n;
  $("rank").innerHTML = list.map((r) => `<div class="rank"><span>${cropFr(r.culture)}</span>
    <div class="bar"><i style="width:${r.n / max * 100}%"></i></div><b>${r.n}</b></div>`).join("");
}

(async function init() {
  try {
    [dash, stats] = await Promise.all([api("/dashboard"), api("/stats")]);
  } catch (e) {
    document.querySelector(".page").insertAdjacentHTML("beforeend",
      `<div class="card empty"><p>Impossible de charger les données : ${e.message}</p>
       <p>Vérifiez que l'API est lancée : uvicorn app.main:app --reload</p></div>`);
    return;
  }
  countUp($("k1"), dash.nb_parcelles); countUp($("k2"), dash.nb_cultures);
  countUp($("k3"), dash.nb_anomalies); countUp($("k4"), stats.total);
  drawSol("data");
  doughnut($("c-eau"), dash.stress_hydrique, EAU);
  drawSegments(); drawMeters(); drawRank();
})();
