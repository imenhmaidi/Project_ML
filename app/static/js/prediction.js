const $ = (id) => document.getElementById(id);

// [clé, libellé, min API, max API, pas, plage habituelle, unité, groupe]
const FIELDS = [
  ["N", "Azote (N)", 0, 200, 1, [0, 140], "", "f-sol"],
  ["P", "Phosphore (P)", 0, 200, 1, [5, 145], "", "f-sol"],
  ["K", "Potassium (K)", 0, 300, 1, [5, 205], "", "f-sol"],
  ["ph", "pH du sol", 3, 10, 0.1, [3.5, 9.9], "", "f-sol"],
  ["temperature", "Température", 0, 50, 0.1, [9, 44], " °C", "f-clim"],
  ["humidity", "Humidité de l'air", 0, 100, 1, [14, 100], " %", "f-clim"],
  ["rainfall", "Pluviométrie", 0, 500, 1, [20, 300], " mm", "f-clim"],
];
const PRESETS = {
  "Type riz":      { N: 80, P: 48, K: 40, temperature: 23.7, humidity: 82, ph: 6.4, rainfall: 236 },
  "Type pomme":    { N: 20, P: 134, K: 200, temperature: 22.6, humidity: 92, ph: 5.9, rainfall: 113 },
  "Type lentille": { N: 19, P: 68, K: 19, temperature: 24.5, humidity: 65, ph: 6.9, rainfall: 46 },
  "Valeurs extrêmes": { N: 140, P: 5, K: 5, temperature: 45, humidity: 15, ph: 9.8, rainfall: 295 },
};
const DEFAULT = PRESETS["Type riz"];

// Construction du formulaire : un curseur et un champ numérique synchronisés
FIELDS.forEach(([k, label, min, max, step, typ, unit, group]) => {
  $(group).insertAdjacentHTML("beforeend", `
    <div class="field">
      <label for="n-${k}">${label}</label>
      <input type="number" id="n-${k}" min="${min}" max="${max}" step="${step}" inputmode="decimal">
      <input type="range" id="r-${k}" min="${min}" max="${max}" step="${step}" aria-label="${label}">
      <small id="h-${k}"></small>
    </div>`);
  const num = $("n-" + k), rng = $("r-" + k);
  num.addEventListener("input", () => { if (num.value !== "") rng.value = num.value; hint(k); });
  rng.addEventListener("input", () => { num.value = rng.value; hint(k); });
});

function hint(k) {
  const f = FIELDS.find((x) => x[0] === k), v = parseFloat($("n-" + k).value);
  const el = $("h-" + k);
  const out = !isNaN(v) && (v < f[5][0] || v > f[5][1]);
  el.className = out ? "out" : "";
  el.textContent = out ? `Hors de la plage habituelle (${f[5][0]} à ${f[5][1]}${f[6]}) : résultat moins fiable`
                       : `Plage habituelle : ${f[5][0]} à ${f[5][1]}${f[6]}`;
}

function fill(values) {
  FIELDS.forEach(([k]) => { $("n-" + k).value = values[k]; $("r-" + k).value = values[k]; hint(k); });
}

const presetBox = $("presets");
Object.entries(PRESETS).forEach(([name, vals]) => {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = name;
  b.addEventListener("click", () => { fill(vals); $("error").hidden = true; });
  presetBox.appendChild(b);
});
$("reset").addEventListener("click", () => { fill(DEFAULT); $("error").hidden = true; });
fill(DEFAULT);

function showError(msg) { const e = $("error"); e.textContent = msg; e.hidden = false; }

$("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  $("error").hidden = true;
  const body = {};
  for (const [k, label, min, max] of FIELDS) {
    const v = parseFloat($("n-" + k).value);
    if (isNaN(v)) return showError(`${label} : saisissez une valeur.`);
    if (v < min || v > max) return showError(`${label} doit être compris entre ${min} et ${max}.`);
    body[k] = v;
  }
  const btn = $("go"); btn.disabled = true; btn.textContent = "Calcul en cours…";
  try {
    render(await api("/predict", { method: "POST", body }));
  } catch (e) {
    showError("Le calcul a échoué : " + e.message);
  } finally {
    btn.disabled = false; btn.textContent = "Calculer la recommandation";
  }
});

function render(r) {
  const top = r.crops[0], pct = (p) => Math.round(p * 100);
  const reasons = [];
  if (r.anomaly.is_anomaly) reasons.push("les valeurs sont inhabituelles par rapport aux parcelles connues");
  if (top.probabilite < 0.6) reasons.push("la confiance dans la culture proposée est inférieure à 60 %");

  $("result").innerHTML = `
    <h3>Culture recommandée</h3>
    <div class="best">${cropFr(top.culture)}</div>
    <span class="badge ${r.reliable ? "" : "warn"}">${r.reliable ? "Résultat fiable" : "À vérifier"}</span>
    ${r.reliable ? "" : `<div class="alert"><b>Prenez ce résultat avec prudence.</b>
      Ici, ${reasons.join(" et ")}. La culture et la qualité du sol peuvent être peu précises pour une parcelle de ce type.</div>`}
    <div style="margin-top:18px">
      ${r.crops.map((c) => `<div class="crop"><span>${cropFr(c.culture)}</span>
        <div class="bar"><i data-w="${pct(c.probabilite)}"></i></div><output>${pct(c.probabilite)} %</output></div>`).join("")}
    </div>
    <div class="facts">
      <div><small>Qualité du sol</small><strong>${r.soil_quality}</strong></div>
      <div><small>Stress hydrique</small><strong>${r.water_stress.level} (${r.water_stress.score} sur 100)</strong></div>
      <div><small>Type de parcelle</small><strong>${r.segment.name}</strong></div>
      <div><small>Valeurs inhabituelles</small><strong>${r.anomaly.is_anomaly ? "Oui" : "Non"} (score ${r.anomaly.score})</strong></div>
    </div>
    <p class="saved">Enregistré dans l'historique (n° ${r.id}). <a href="history.html">Voir l'historique</a></p>
    <div class="result-actions">
      <a class="btn primary" href="${API}/report/${r.id}" download>Télécharger le PDF</a>
    </div>`;
      requestAnimationFrame(() => document.querySelectorAll(".crop i").forEach((i) => (i.style.width = i.dataset.w + "%")));
  if (matchMedia("(max-width:1000px)").matches) $("result").scrollIntoView({ behavior: "smooth" });
}
