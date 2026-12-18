
const PRESETS = {
  "Type riz":      { N: 80, P: 48, K: 40, temperature: 23.7, humidity: 82, ph: 6.4, rainfall: 236 },
  "Type pomme":    { N: 20, P: 134, K: 200, temperature: 22.6, humidity: 92, ph: 5.9, rainfall: 113 },
  "Type lentille": { N: 19, P: 68, K: 19, temperature: 24.5, humidity: 65, ph: 6.9, rainfall: 46 },
  "Valeurs extrêmes": { N: 140, P: 5, K: 5, temperature: 45, humidity: 15, ph: 9.8, rainfall: 295 },
};
const ARC = 251.3;
const $ = (id) => document.getElementById(id);
 
// Boutons de parcelles types
const box = $("presets");
Object.keys(PRESETS).forEach((name) => {
  const b = document.createElement("button");
  b.textContent = name;
  b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => run(name, b));
  box.appendChild(b);
});
 
async function run(name, btn) {
  box.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", "false"));
  btn.setAttribute("aria-pressed", "true");
  $("g-label").textContent = "Analyse…";
  try {
    const r = await api("/predict", { method: "POST", body: PRESETS[name] });
    const top = r.crops[0];
    const pct = Math.round(top.probabilite * 100);
 
    $("arc").style.strokeDashoffset = ARC * (1 - top.probabilite);
    $("arc").style.stroke = r.reliable ? "var(--green-2)" : "var(--warn)";
    $("g-value").textContent = pct + " %";
    $("g-label").textContent = cropFr(top.culture);
 
    $("f-soil").textContent = r.soil_quality;
    $("f-water").textContent = `${r.water_stress.level} (${r.water_stress.score})`;
    $("f-seg").textContent = r.segment.name;
    $("f-rel").innerHTML = r.reliable
      ? '<span class="badge">Résultat fiable</span>'
      : '<span class="badge warn">À vérifier : valeurs inhabituelles ou confiance faible</span>';
    $("facts").hidden = false;
 
    const alt = r.crops.slice(1).filter((c) => c.probabilite >= 0.01)
      .map((c) => `${cropFr(c.culture)} ${Math.round(c.probabilite * 100)} %`).join(", ");
    $("f-alt").textContent = alt ? "Aussi possible : " + alt : "";
  } catch (e) {
    $("g-value").textContent = "–";
    $("g-label").textContent = "API hors ligne. Lancez uvicorn app.main:app --reload";
  }
}
 
// Chiffres clés du jeu de données
api("/dashboard").then((d) => {
  countUp($("k-parcelles"), d.nb_parcelles);
  countUp($("k-cultures"), d.nb_cultures);
  countUp($("k-anomalies"), d.nb_anomalies);
}).catch(() => {});
 