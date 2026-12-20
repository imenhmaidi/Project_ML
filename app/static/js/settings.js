(() => {
  const KEY = "agrisense.settings";
  const DEFAULTS = { voice: true, rate: 1, voiceName: "", pageSize: 10 };
  const $ = (id) => document.getElementById(id);

  const load = () => {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
    catch { return { ...DEFAULTS }; }
  };
  let S = load();
  let flash;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
    $("saved").classList.add("on");
    clearTimeout(flash);
    flash = setTimeout(() => $("saved").classList.remove("on"), 1400);
  }

  function paint() {
    $("s-voice").checked = S.voice;
    $("s-rate").value = S.rate;
    $("rate-val").textContent = "× " + Number(S.rate).toFixed(1).replace(".", ",");
    $("s-page").value = String(S.pageSize);
    $("s-name").value = S.voiceName;
  }

  // Voix françaises disponibles
  function fillVoices() {
    if (!("speechSynthesis" in window)) {
      $("s-name").disabled = $("s-rate").disabled = $("test").disabled = true;
      $("voice-note").textContent = "La synthèse vocale n'est pas disponible sur ce navigateur.";
      return;
    }
    const fr = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("fr"));
    $("s-name").innerHTML = '<option value="">Automatique</option>' +
      fr.map((v) => `<option value="${v.name.replace(/"/g, "&quot;")}">${v.name}</option>`).join("");
    $("s-name").value = fr.some((v) => v.name === S.voiceName) ? S.voiceName : "";
    $("voice-note").textContent = fr.length ? fr.length + " voix française(s) trouvée(s)." : "Aucune voix française trouvée sur cet appareil.";
  }
  if ("speechSynthesis" in window) {
    fillVoices();
    speechSynthesis.onvoiceschanged = fillVoices;
  } else fillVoices();

  $("s-voice").addEventListener("change", (e) => { S.voice = e.target.checked; save(); });
  $("s-name").addEventListener("change", (e) => { S.voiceName = e.target.value; save(); });
  $("s-rate").addEventListener("input", (e) => { S.rate = +e.target.value; paint(); save(); });
  $("s-page").addEventListener("change", (e) => { S.pageSize = +e.target.value; save(); });
  $("reset").addEventListener("click", () => { S = { ...DEFAULTS }; paint(); fillVoices(); save(); });

  $("test").addEventListener("click", () => {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance("Bonjour, je suis votre assistant agricole. Voici ma voix.");
    u.lang = "fr-FR";
    u.rate = S.rate;
    u.voice = speechSynthesis.getVoices().find((v) => v.name === S.voiceName) || null;
    speechSynthesis.speak(u);
  });

  // État de l'API et des données
  async function info() {
    try {
      const [h, s] = await Promise.all([api("/health"), api("/stats")]);
      $("i-api").textContent = "Connectée";
      $("i-ds").textContent = h.parcelles_dataset.toLocaleString("fr-FR");
      $("i-hist").textContent = s.total;
      $("i-anom").textContent = s.anomalies;
    } catch {
      $("i-api").textContent = "Hors ligne";
    }
  }

  // Suppression de tout l'historique (confirmation en deux temps)
  let armed = false, timer;
  $("wipe").addEventListener("click", async (e) => {
    const b = e.currentTarget, msg = $("wipe-msg");
    if (!armed) {
      armed = true;
      b.textContent = "Confirmer : tout supprimer";
      b.classList.add("sure");
      timer = setTimeout(() => { armed = false; b.textContent = "Supprimer tout l'historique"; b.classList.remove("sure"); }, 4000);
      return;
    }
    clearTimeout(timer);
    armed = false;
    b.disabled = true;
    b.classList.remove("sure");
    b.textContent = "Suppression…";
    try {
      let n = 0;
      for (;;) {
        const page = await api("/history?limit=200");
        if (!page.items.length) break;
        for (const it of page.items) { await api("/history/" + it.id, { method: "DELETE" }); n++; msg.textContent = n + " supprimée(s)…"; }
      }
      msg.textContent = n ? n + " prédiction(s) supprimée(s)." : "L'historique était déjà vide.";
    } catch (err) {
      msg.textContent = "Échec : " + err.message;
    }
    b.disabled = false;
    b.textContent = "Supprimer tout l'historique";
    info();
  });

  paint();
  info();
})();
