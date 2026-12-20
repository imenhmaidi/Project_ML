(() => {
  const LABELS = {
    N: "Azote (N)", P: "Phosphore (P)", K: "Potassium (K)", temperature: "Température",
    humidity: "Humidité", ph: "pH", rainfall: "Pluie"
  };
  const UNITS = { temperature: "°C", humidity: "%", rainfall: "mm" };
  const COLS = Object.keys(LABELS);

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v, k) => (typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "–") + (UNITS[k] ? " " + UNITS[k] : "");
  const pct = (p) => (typeof p === "number" ? Math.round(p <= 1 ? p * 100 : p) + " %" : "–");

  function when(s) {
    if (!s) return "–";
    const d = new Date(String(s).replace(" ", "T"));
    return isNaN(d) ? s : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  }
  function day(s) {
    const d = new Date(s + "T00:00:00");
    return isNaN(d) ? s : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  }

  const soilBadge = (s) => {
    const k = String(s || "").toLowerCase();
    const cls = k.startsWith("bon") ? "" : k.startsWith("moy") ? "warn" : "bad";
    return `<span class="badge ${cls}">${esc(s || "–")}</span>`;
  };
  const waterBadge = (s) => {
    const k = String(s || "").toLowerCase();
    const cls = /(fort|élev|elev|sév|sev|high|critique)/.test(k) ? "bad" : /(moy|mod|med)/.test(k) ? "warn" : "";
    return `<span class="badge ${cls}">${esc(s || "–")}</span>`;
  };
  const status = (r) => {
    if (r.is_anomaly) return '<span class="badge bad">Atypique</span>';
    if (!r.reliable) return '<span class="badge warn">À vérifier</span>';
    return '<span class="badge">Normal</span>';
  };

  const state = { offset: 0, total: 0, items: [], only: false };
  const limit = () => +$("f-limit").value;

  function bars(el, entries, cls) {
    const max = Math.max(1, ...entries.map((e) => e[1]));
    el.innerHTML = entries.length
      ? entries.map(([k, v, c]) => `
        <div class="bar ${c || cls || ""}">
          <span>${esc(k)}</span>
          <span class="t"><i style="width:${(v / max) * 100}%"></i></span>
          <em>${v}</em>
        </div>`).join("")
      : '<p class="empty" style="padding:8px 0">Pas encore de données.</p>';
  }

  function showError(e) {
    const box = $("error");
    box.textContent = "Impossible de charger l'historique. Vérifiez que l'API est démarrée. (" + e.message + ")";
    box.hidden = false;
  }

  async function loadStats() {
    const s = await api("/stats");
    $("k-total").textContent = s.total;
    $("k-anom").textContent = s.anomalies;
    $("k-anom-l").textContent = s.total
      ? `parcelles atypiques (${Math.round((s.anomalies / s.total) * 100)} %)`
      : "parcelles atypiques";

    const top = (s.top_cultures || [])[0];
    $("k-top").textContent = top ? cropFr(top.culture) : "–";
    bars($("bars-crops"), (s.top_cultures || []).slice(0, 6).map((c) => [cropFr(c.culture), c.n]));

    const order = { bonne: 0, moyenne: 1, faible: 2 };
    const soils = (s.qualite_sol || []).slice().sort((a, b) =>
      (order[String(a.classe).toLowerCase()] ?? 9) - (order[String(b.classe).toLowerCase()] ?? 9));
    bars($("bars-soil"), soils.map((x) => {
      const k = String(x.classe).toLowerCase();
      return [x.classe, x.n, k.startsWith("bon") ? "" : k.startsWith("moy") ? "warn" : "bad"];
    }));

    const days = s.par_jour || [];
    const max = Math.max(1, ...days.map((d) => d.n));
    $("days").innerHTML = days.length
      ? days.map((d) => `<i style="height:${(d.n / max) * 100}%" title="${esc(day(d.jour))} : ${d.n}"></i>`).join("")
      : '<p class="empty" style="width:100%">Aucune activité pour l\'instant.</p>';
    $("d-from").textContent = days.length ? day(days[0].jour) : "";
    $("d-to").textContent = days.length ? day(days[days.length - 1].jour) : "";

    const since = new Date(); since.setDate(since.getDate() - 7);
    $("k-week").textContent = days
      .filter((d) => new Date(d.jour + "T00:00:00") >= since)
      .reduce((a, d) => a + d.n, 0);
  }

  async function loadPage() {
    const q = `/history?limit=${limit()}&offset=${state.offset}&only_anomalies=${state.only}`;
    const data = await api(q);
    state.items = data.items || [];
    state.total = data.total || 0;

    // Si la page est vide après une suppression, on recule d'une page
    if (!state.items.length && state.offset > 0) {
      state.offset = Math.max(0, state.offset - limit());
      return loadPage();
    }
    renderTable();
  }

  function renderTable() {
    const { items, total, offset } = state;
    $("rows").innerHTML = items.map((r, i) => `
      <tr class="row" tabindex="0" data-i="${i}">
        <td class="muted-s">#${r.id}</td>
        <td>${esc(when(r.created_at))}</td>
        <td><strong>${esc(cropFr(r.top_crop))}</strong></td>
        <td>${pct(r.top_proba)}</td>
        <td>${soilBadge(r.soil_quality)}</td>
        <td>${waterBadge(r.water_level)}</td>
        <td>${esc(r.segment_name || "–")}</td>
        <td>${status(r)}</td>
      </tr>`).join("");

    $("rows").querySelectorAll("tr.row").forEach((tr) => {
      const open = () => openDetail(state.items[+tr.dataset.i].id);
      tr.addEventListener("click", open);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    });

    const empty = $("empty");
    empty.hidden = items.length > 0;
    empty.innerHTML = state.only
      ? "Aucune parcelle atypique dans votre historique."
      : 'Aucune prédiction pour l\'instant. <a href="prediction.html" style="color:var(--green);font-weight:600">Lancer une prédiction</a>';

    const from = total ? offset + 1 : 0;
    const to = Math.min(offset + limit(), total);
    $("count").textContent = total ? `${from}–${to} sur ${total}` : "";
    $("page").textContent = total ? `Page ${Math.floor(offset / limit()) + 1} sur ${Math.ceil(total / limit())}` : "";
    $("prev").disabled = offset <= 0;
    $("next").disabled = offset + limit() >= total;
  }

  async function openDetail(id) {
    const dlg = $("dlg");
    const body = $("dlg-body");
    body.innerHTML = '<p class="empty">Chargement…</p>';
    if (!dlg.open) dlg.showModal();
    try {
      const r = await api("/history/" + id);
      const res = r.result || {};
      const crops = res.crops || [];
      body.innerHTML = `
        <header>
          <div>
            <h3>${esc(cropFr(r.top_crop))} <span class="muted-s">#${r.id}</span></h3>
            <p class="muted">${esc(when(r.created_at))}</p>
          </div>
          <button class="x" aria-label="Fermer" id="dlg-x">×</button>
        </header>
        <div class="badges">
          ${status(r)}
          ${soilBadge("Sol " + String(r.soil_quality || "–").toLowerCase())}
          ${waterBadge(r.water_level)}
          <span class="badge">${esc(r.segment_name || "–")}</span>
        </div>
        <h4>Mesures saisies</h4>
        <div class="vals">${COLS.map((k) => `<div><small>${LABELS[k]}</small><strong>${num(r[k], k)}</strong></div>`).join("")}</div>
        ${crops.length ? `<h4>Cultures recommandées</h4>
          <div class="bars">${crops.map((c) => `
            <div class="bar"><span>${esc(cropFr(c.culture))}</span>
            <span class="t"><i style="width:${Math.min(100, c.probabilite <= 1 ? c.probabilite * 100 : c.probabilite)}%"></i></span>
            <em style="width:44px">${pct(c.probabilite)}</em></div>`).join("")}</div>` : ""}
        <div class="actions">
          <button class="btn danger" id="del">Supprimer</button>
          <a class="btn primary" href="${API}/report/${r.id}" download>Télécharger le PDF</a>
          <button class="btn ghost" id="dlg-close">Fermer</button>
        </div>`;

      const close = () => dlg.close();
      $("dlg-x").onclick = close;
      $("dlg-close").onclick = close;

      let armed = false, timer;
      $("del").onclick = async (e) => {
        const b = e.currentTarget;
        if (!armed) {
          armed = true;
          b.textContent = "Confirmer la suppression";
          b.classList.add("sure");
          timer = setTimeout(() => { armed = false; b.textContent = "Supprimer"; b.classList.remove("sure"); }, 4000);
          return;
        }
        clearTimeout(timer);
        b.disabled = true;
        try {
          await api("/history/" + id, { method: "DELETE" });
          dlg.close();
          await Promise.all([loadStats(), loadPage()]);
        } catch (err) {
          b.disabled = false;
          b.textContent = "Échec : " + err.message;
        }
      };
    } catch (err) {
      body.innerHTML = `<div class="err">Impossible de charger cette prédiction. (${esc(err.message)})</div>
        <div class="actions"><span></span><button class="btn ghost" id="dlg-close">Fermer</button></div>`;
      $("dlg-close").onclick = () => dlg.close();
    }
  }

  function exportCsv() {
    const head = ["id", "date", ...COLS, "culture", "probabilite", "sol", "groupe", "atypique", "eau", "fiable"];
    const line = (r) => [r.id, r.created_at, ...COLS.map((k) => r[k]), r.top_crop, r.top_proba, r.soil_quality,
      r.segment_name, r.is_anomaly ? 1 : 0, r.water_level, r.reliable ? 1 : 0]
      .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";");
    const csv = "\ufeff" + [head.join(";"), ...state.items.map(line)].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "historique-agrisense.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Événements
  $("f-anom").addEventListener("click", (e) => {
    state.only = !state.only;
    e.currentTarget.setAttribute("aria-pressed", state.only);
    state.offset = 0;
    loadPage().catch(showError);
  });
  $("f-limit").addEventListener("change", () => { state.offset = 0; loadPage().catch(showError); });
  $("prev").addEventListener("click", () => { state.offset = Math.max(0, state.offset - limit()); loadPage().catch(showError); });
  $("next").addEventListener("click", () => { state.offset += limit(); loadPage().catch(showError); });
  $("export").addEventListener("click", exportCsv);
  $("dlg").addEventListener("click", (e) => { if (e.target === $("dlg")) $("dlg").close(); });

  // Réglage « Lignes par page » de la page Paramètres
  try {
    const ps = JSON.parse(localStorage.getItem("agrisense.settings") || "{}").pageSize;
    if (ps && [...$("f-limit").options].some((o) => +o.value === ps)) $("f-limit").value = String(ps);
  } catch {}

  Promise.all([loadStats(), loadPage()]).catch(showError);
})();