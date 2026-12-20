/* AgriSense AI - page Assistant : chat, micro (SpeechRecognition), voix (speechSynthesis), avatar à 4 états.
   Lit les réglages de la page Paramètres (clé localStorage "agrisense.settings"). */

const SUGGESTIONS = [
  "Explique-moi ma dernière prédiction",
  "C'est quoi N, P et K ?",
  "Pourquoi ma parcelle est-elle atypique ?",
  "Comment améliorer mon sol ?",
  "Que dois-je vérifier avant de planter ?",
];

/* Réglages (voix activée, vitesse, voix choisie) */
let SETTINGS = {};
try { SETTINGS = JSON.parse(localStorage.getItem("agrisense.settings") || "{}"); } catch {}

const $ = (id) => document.getElementById(id);
const side = $("side"), stateEl = $("state"), msgs = $("msgs"), form = $("form"),
      input = $("q"), micBtn = $("mic"), muteBtn = $("mute"), hint = $("hint");

const LABELS = { idle: "Prêt", listening: "Je vous écoute…", thinking: "Je réfléchis…", speaking: "Je parle…" };
let muted = SETTINGS.voice === false, busy = false, recognition = null, frVoice = null;

function setState(s) {
  side.dataset.state = s;
  stateEl.textContent = LABELS[s];
}

function addMsg(text, who) {
  const d = document.createElement("div");
  d.className = "m " + who;
  d.textContent = text; // textContent : pas d'injection HTML
  msgs.appendChild(d);
  msgs.scrollTop = msgs.scrollHeight;
}

/* ---------- Voix ---------- */
const synth = window.speechSynthesis;

function pickVoice() {
  if (!synth) return;
  const all = synth.getVoices();
  const voices = all.filter((v) => v.lang.toLowerCase().startsWith("fr"));
  frVoice = all.find((v) => SETTINGS.voiceName && v.name === SETTINGS.voiceName)
    || voices.find((v) => /google|natural|online/i.test(v.name)) || voices[0] || null;
}
if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; }

function speak(text) {
  if (!synth || muted) { setState("idle"); return; }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "fr-FR";
  if (frVoice) u.voice = frVoice;
  u.rate = SETTINGS.rate || 1.02;
  u.onstart = () => setState("speaking");
  u.onend = u.onerror = () => setState("idle");
  synth.speak(u);
}

function syncMute() {
  muteBtn.setAttribute("aria-pressed", muted);
  muteBtn.textContent = muted ? "Activer la voix" : "Couper la voix";
}
muteBtn.addEventListener("click", () => {
  muted = !muted;
  syncMute();
  if (muted && synth) { synth.cancel(); setState("idle"); }
});
syncMute();

/* ---------- Envoi d'une question ---------- */
async function ask(question) {
  question = question.trim();
  if (!question || busy) return;
  busy = true;
  if (synth) synth.cancel();
  addMsg(question, "me");
  input.value = "";
  setState("thinking");
  try {
    const { answer } = await api("/assistant", { method: "POST", body: { question } });
    addMsg(answer, "bot");
    speak(answer);
  } catch (e) {
    addMsg("Je n'arrive pas à joindre le serveur. Vérifiez que l'API est lancée.", "bot");
    setState("idle");
  } finally {
    busy = false;
  }
}

form.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });

/* ---------- Suggestions ---------- */
SUGGESTIONS.forEach((s) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = s;
  b.addEventListener("click", () => ask(s));
  $("chips").appendChild(b);
});

/* ---------- Micro ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SR) {
  micBtn.disabled = true;
  micBtn.title = "Reconnaissance vocale non disponible (utilisez Chrome ou Edge)";
  hint.textContent += " Le micro nécessite Chrome ou Edge.";
} else {
  recognition = new SR();
  recognition.lang = "fr-FR";
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  let finalText = "";

  recognition.onstart = () => {
    finalText = "";
    micBtn.setAttribute("aria-pressed", "true");
    micBtn.textContent = "Stop";
    if (synth) synth.cancel();
    setState("listening");
  };
  recognition.onresult = (e) => {
    let t = "";
    for (const r of e.results) t += r[0].transcript;
    input.value = t;
    if (e.results[e.results.length - 1].isFinal) finalText = t;
  };
  recognition.onerror = (e) => {
    if (e.error === "not-allowed") hint.textContent = "Micro refusé : autorisez-le dans le navigateur (localhost ou HTTPS requis).";
  };
  recognition.onend = () => {
    micBtn.setAttribute("aria-pressed", "false");
    micBtn.textContent = "Parler";
    if (finalText) ask(finalText); else setState("idle");
  };

  micBtn.addEventListener("click", () => {
    if (micBtn.getAttribute("aria-pressed") === "true") recognition.stop();
    else try { recognition.start(); } catch {}
  });
}

/* ---------- Accueil ---------- */
addMsg("Bonjour ! Je suis l'assistant AgriSense. Posez-moi une question sur votre parcelle, votre sol ou vos cultures.", "bot");
setState("idle");