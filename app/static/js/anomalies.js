(() => {
  const LABELS = {
    N: "Azote", P: "Phosphore", K: "Potassium", temperature: "Température",
    humidity: "Humidité", ph: "pH", rainfall: "Pluie"
  };
  const UNITS = { temperature: "°C", humidity: "%", rainfall: "mm" };
  const COLS = Object.keys(LABELS);

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lab = (v) => LABELS[v] || v || "–";
  const fmt = (v, k) => (typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "–") + (UNITS[k] ? " " + UNITS[k] : "");

  let rows = [];

  // Utilise api() et cropFr() définis dans common.js
  const get = (path) => api(path);

  function bars(el, entries, alt) {
    const max = Math.max(1, ...entries.map((e) => e[1]));
    el.innerHTML = entries.length
      ? entries.map(([k, v]) => `
        <div class="bar ${alt ? "alt" : ""}">
          <span>${esc(k)}</span>
          <span class="t"><i style="width:${(v / max) * 100}%"></i></span>
          <em>${v}</em>
        </div>`).join("")
      : '<p class="empty">Pas de données.</p>';
  }

  function badgeAccord(n) {
    return n >= 3 ? '<span class="badge bad">3 / 3</span>' : '<span class="badge warn">' + n + " / 3</span>";
  }

  function render() {
    const cult = $("f-culture").value;
    const acc = $("f-accord").value;
    const q = $("f-search").value.trim().toLowerCase();

    const list = rows.filter((r) =>
      (!cult || r.label === cult) &&
      (!acc || String(r.n_methodes) === acc) &&
      (!q || String(r.segment_nom || "").toLowerCase().includes(q) || cropFr(r.label).toLowerCase().includes(q)));

    $("count").textContent = list.length + " sur " + rows.length;
    $("empty").hidden = list.length > 0;

    const zmax = Math.max(1, ...rows.map((r) => r.z_extreme || 0));
    const hasCult = rows.some((r) => "z_max_culture" in r);

    $("rows").innerHTML = list.map((r, i) => `
      <tr class="row" tabindex="0" data-i="${i}" aria-expanded="false">
        <td><strong>${esc(cropFr(r.label))}</strong></td>
        <td>${esc(r.segment_nom)}</td>
        <td>${esc(lab(r.var_extreme))}</td>
        <td><span class="z"><span class="t"><i style="width:${Math.min(100, ((r.z_extreme || 0) / zmax) * 100)}%"></i></span>${(r.z_extreme ?? 0).toFixed(1)} σ</span></td>
        <td>${badgeAccord(r.n_methodes)}${hasCult && r.anomalie_culture ? ' <span class="badge bad">Écart culture</span>' : ""}</td>
        <td>${(r.score_iso ?? 0).toFixed(3)}</td>
      </tr>`).join("");

    $("rows").querySelectorAll("tr.row").forEach((tr) => {
      const toggle = () => {
        const next = tr.nextElementSibling;
        if (next && next.classList.contains("detail")) {
          next.remove();
          tr.setAttribute("aria-expanded", "false");
          return;
        }
        const r = list[+tr.dataset.i];
        const d = document.createElement("tr");
        d.className = "detail";
        d.innerHTML = `<td colspan="6"><div class="vals">${COLS.map((k) => `
          <div class="${k === r.var_extreme ? "hot" : ""}"><small>${lab(k)}</small><strong>${fmt(r[k], k)}</strong></div>`).join("")}</div></td>`;
        tr.after(d);
        tr.setAttribute("aria-expanded", "true");
      };
      tr.addEventListener("click", toggle);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    });

    // Variables extrêmes (sur la liste affichée)
    const byVar = {};
    list.forEach((r) => { const k = lab(r.var_extreme); byVar[k] = (byVar[k] || 0) + 1; });
    bars($("bars-var"), Object.entries(byVar).sort((a, b) => b[1] - a[1]), true);
  }

  function renderHistory(raw) {
    let items = [];
    let total = null;
    if (Array.isArray(raw)) {
      items = raw;
    } else if (raw && typeof raw === "object") {
      total = raw.total ?? raw.count ?? null;
      items = raw.items || raw.results || raw.data || raw.history || raw.rows || raw.predictions
        || Object.values(raw).find(Array.isArray) || [];
    }
    $("k-hist").textContent = total ?? items.length;
    $("hist-empty").hidden = items.length > 0;
    $("hist").innerHTML = items.map((h) => {
      const inp = h.input || h.params || h;
      const date = h.created_at || h.date || h.timestamp || "";
      const crop = h.top_crop || h.culture || h.label || (h.top3 && h.top3[0] && (h.top3[0].culture || h.top3[0].label)) || "";
      const vals = COLS.filter((k) => typeof inp[k] === "number").map((k) => `${lab(k)} ${fmt(inp[k], k)}`).join(" · ");
      return `<div class="it">
        <span class="badge warn">Atypique</span>
        ${crop ? `<strong>${esc(cropFr(crop))}</strong>` : ""}
        <span>${esc(vals)}</span>
        <span class="meta">${h.id != null ? "#" + esc(h.id) : ""} ${esc(date)}</span>
      </div>`;
    }).join("");
  }

  async function load() {
    $("error").hidden = true;
    try {
      const data = await get("/anomalies?limit=" + $("f-limit").value);
      const ds = data.dataset;
      rows = ds.top || [];

      $("k-total").textContent = ds.total;
      const entries = Object.entries(ds.par_culture || {}).sort((a, b) => b[1] - a[1]);
      $("k-top").textContent = entries[0] ? cropFr(entries[0][0]) : "–";
      bars($("bars-culture"), entries.slice(0, 8).map(([k, v]) => [cropFr(k), v]));

      // Part des parcelles : on s'appuie sur /health pour le total
      try {
        const h = await get("/health");
        $("k-part").textContent = ((ds.total / h.parcelles_dataset) * 100).toFixed(1).replace(".", ",") + " %";
      } catch { $("k-part").textContent = "–"; }

      const sel = $("f-culture");
      const cur = sel.value;
      sel.innerHTML = '<option value="">Toutes les cultures</option>' +
        [...new Set(rows.map((r) => r.label))].sort().map((c) => `<option value="${esc(c)}">${esc(cropFr(c))}</option>`).join("");
      sel.value = [...sel.options].some((o) => o.value === cur) ? cur : "";

      renderHistory(data.historique || []);
      render();
    } catch (e) {
      const box = $("error");
      box.textContent = "Impossible de charger les anomalies. Vérifiez que l'API est démarrée. (" + e.message + ")";
      box.hidden = false;
    }
  }

  $("f-limit").addEventListener("change", load);
  ["f-culture", "f-accord"].forEach((id) => $(id).addEventListener("change", render));
  $("f-search").addEventListener("input", render);
  load();
})();