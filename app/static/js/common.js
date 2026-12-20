/* AgriSense AI - script partagé.
   Chaque page déclare <body data-page="..."> et inclut ce fichier : le menu est ajouté automatiquement. */

const API = location.protocol === "file:" ? "http://127.0.0.1:8000" : "";

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail?.[0]?.msg || err.detail || `Erreur ${res.status}`);
  }
  return res.json();
}

const CROPS_FR = {
  rice: "Riz", maize: "Maïs", chickpea: "Pois chiche", kidneybeans: "Haricot rouge",
  pigeonpeas: "Pois d'Angole", mothbeans: "Haricot papillon", mungbean: "Haricot mungo",
  blackgram: "Lentille noire", lentil: "Lentille", pomegranate: "Grenade", banana: "Banane",
  mango: "Mangue", grapes: "Raisin", watermelon: "Pastèque", muskmelon: "Melon",
  apple: "Pomme", orange: "Orange", papaya: "Papaye", coconut: "Noix de coco",
  cotton: "Coton", jute: "Jute", coffee: "Café",
};
const cropFr = (c) => CROPS_FR[c] || c;

/* Compteur animé : countUp(element, 2200) */
function countUp(el, to, ms = 900) {
  const start = performance.now();
  const step = (t) => {
    const p = Math.min((t - start) / ms, 1);
    el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))).toLocaleString("fr-FR");
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* Indicateur d'état de l'API : ajoutez <span id="api-status"></span> dans la page */
async function checkApi() {
  const el = document.getElementById("api-status");
  if (!el) return;
  try {
    await api("/health");
    el.innerHTML = '<span class="dot ok"></span> API connectée';
  } catch {
    el.innerHTML = '<span class="dot ko"></span> API hors ligne';
    el.title = "Lancez : uvicorn app.main:app --reload";
  }
}

/* Menu latéral */
const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-5H9v5H5a1 1 0 0 1-1-1z"/>',
  dash: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  pred: '<path d="M12 21c-5 0-8-3-8-8 5 0 8 2 8 8zm0 0c0-6 3-8 8-8 0 5-3 8-8 8zM12 13V4"/>',
  stat: '<path d="M4 20V10m6 10V4m6 16v-7m4 7H3"/>',
  hist: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2"/>',
  anom: '<path d="M12 4 3 20h18zM12 10v4m0 3v.5"/>',
  chat: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-5 4v-4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
};
const NAV = [
  ["index", "Accueil", "home"], ["dashboard", "Tableau de bord", "dash"],
  ["prediction", "Prédiction", "pred"], ["analytics", "Statistiques", "stat"], "sep",
  ["history", "Historique", "hist"], ["anomalies", "Anomalies", "anom"],
  ["assistant", "Assistant IA", "chat"], ["settings", "Paramètres", "gear"],
];

function buildRail() {
  const current = document.body.dataset.page;
  const items = NAV.map((n) =>
    n === "sep" ? '<div class="sep"></div>'
      : `<a class="item ${n[0] === current ? "on" : ""}" href="${n[0]}.html" title="${n[1]}"${n[0] === current ? ' aria-current="page"' : ""}>
           <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n[2]]}</svg><span class="lbl">${n[1]}</span></a>`).join("");
  document.body.insertAdjacentHTML("afterbegin",
    `<nav class="rail" aria-label="Navigation principale">
       <a class="logo" href="index.html" aria-label="AgriSense AI">
         <span class="mark">
           <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M12 20c-4.5 0-7-2.5-7-7 4.5 0 7 2 7 7zm0 0c0-5 2.5-7 7-7 0 4.5-2.5 7-7 7zM12 12V5"/></svg>
         </span>
         <span class="brand">AgriSense AI</span>
       </a>${items}</nav>`);
}

document.addEventListener("DOMContentLoaded", () => { buildRail(); checkApi(); });