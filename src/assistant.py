"""Assistant AgriSense : règles gratuites,Groq
"""

from dotenv import load_dotenv
import os, json, re, unicodedata, urllib.request

import database as db

CROPS_FR = {
    "rice": "riz", "maize": "maïs", "chickpea": "pois chiche", "kidneybeans": "haricot rouge",
    "pigeonpeas": "pois d'Angole", "mothbeans": "haricot papillon", "mungbean": "haricot mungo",
    "blackgram": "lentille noire", "lentil": "lentille", "pomegranate": "grenade", "banana": "banane",
    "mango": "mangue", "grapes": "raisin", "watermelon": "pastèque", "muskmelon": "melon",
    "apple": "pomme", "orange": "orange", "papaya": "papaye", "coconut": "noix de coco",
    "cotton": "coton", "jute": "jute", "coffee": "café",
}
SUGGESTIONS = ("Explique-moi ma dernière prédiction · C'est quoi N, P et K ? · "
               "Pourquoi une parcelle est-elle atypique ? · Comment améliorer mon sol ?")
DISCLAIMER = " Ce sont des conseils indicatifs : une analyse de sol en laboratoire reste la référence."

load_dotenv()


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def _last():
    items = db.list_history(limit=1)["items"]
    return items[0] if items else None


def _describe(r) -> str:
    if r is None:
        return "Vous n'avez pas encore lancé de prédiction. Rendez-vous sur la page Prédiction, puis revenez me voir."
    crop = CROPS_FR.get(r["top_crop"], r["top_crop"])
    p = r["top_proba"]
    p = round(p * 100 if p <= 1 else p)
    txt = (f"Pour votre dernière parcelle, la culture la plus adaptée est le {crop}, avec {p} % de confiance. "
           f"Le sol est classé {str(r['soil_quality']).lower()}, le stress hydrique est {str(r['water_level']).lower()}, "
           f"et la parcelle ressemble au groupe « {r['segment_name']} ». ")
    if r["is_anomaly"]:
        txt += "Attention : ses mesures sont inhabituelles, vérifiez la saisie avant de vous y fier."
    elif not r["reliable"]:
        txt += "La confiance est limitée : comparez avec les autres cultures proposées."
    else:
        txt += "Rien d'inhabituel dans les mesures."
    return txt


RULES = [
    (r"bonjour|salut|hello|coucou|bonsoir",
     lambda r: "Bonjour ! Je peux expliquer votre dernière prédiction, les éléments N, P et K, le pH, l'eau ou les anomalies. Que voulez-vous savoir ?"),
    (r"derni|prediction|resultat|explique|ma parcelle|pourquoi (le|la|un|une)",
     _describe),
    (r"\bnpk\b|azote|phosphore|potassium|\bn, ?p|\bp et k",
     lambda r: "N, P et K sont les trois nutriments principaux des plantes. L'azote (N) fait pousser feuilles et tiges. "
               "Le phosphore (P) aide les racines, la floraison et les fruits. Le potassium (K) aide la plante à gérer l'eau et à résister aux maladies."),
    (r"anomal|atypique|bizarre|inhabituel|rare|erreur",
     lambda r: "Une parcelle est signalée quand au moins deux méthodes sur trois la jugent éloignée des autres. "
               "Ce n'est pas forcément une erreur : elle peut être simplement rare, par exemple très riche en P et K. "
               "Relisez d'abord vos mesures, une faute de saisie est la cause la plus fréquente."),
    (r"\bph\b|acid|alcalin|chaux",
     lambda r: "Le pH mesure l'acidité du sol. La plupart des cultures préfèrent entre 6 et 7,5. "
               "Un sol trop acide se corrige avec de la chaux, un sol trop alcalin avec de la matière organique." + DISCLAIMER),
    (r"eau|irrig|secheresse|stress|pluie|arros",
     lambda r: "Le stress hydrique compare la pluie et l'humidité aux besoins habituels de la culture. "
               "S'il est élevé, pensez à l'irrigation, au paillage pour garder l'humidité, ou à une culture plus économe en eau." + DISCLAIMER),
    (r"ameliorer|sol|engrais|fertil|compost|amendement",
     lambda r: "Pour améliorer un sol : ajoutez du compost ou de la matière organique, corrigez le pH si besoin, "
               "complétez l'élément qui manque (N, P ou K) plutôt que de tout fertiliser, et alternez les cultures." + DISCLAIMER),
    (r"verifier|avant de planter|conseil|precaution",
     lambda r: "Avant de planter : relisez vos mesures, comparez les trois cultures proposées, "
               "vérifiez la disponibilité en eau sur la saison, et faites une analyse de sol si l'enjeu est important." + DISCLAIMER),
    (r"fiab|confiance|precis|sur de",
     lambda r: "Les scores élevés viennent d'un jeu de données propre. Sur des mesures de terrain, la précision peut être plus faible : "
               "voyez la confiance comme une aide à la décision, pas une garantie."),
]


def _llm(question: str, last):
    key = os.getenv("LLM_API_KEY")
    print("Clé chargée :", bool(os.getenv("LLM_API_KEY")))
    if not key:
        return None
    base = os.getenv("LLM_URL", "https://api.groq.com/openai/v1")
    model = os.getenv("LLM_MODEL", "llama-3.3-70b-versatile")
    system = ("Tu es l'assistant agricole d'AgriSense AI. Réponds en français, en 3 phrases maximum, simplement. "
              "Reste uniquement sur l'agriculture et la plateforme ; refuse poliment le reste. "
              "Rappelle que tes conseils sont indicatifs. "
              f"Dernière prédiction de l'utilisateur : {_describe(last)}")
    body = json.dumps({"model": model, "temperature": 0.3, "max_tokens": 1000,
                       "reasoning_effort": "low", "messages": [
        {"role": "system", "content": system}, {"role": "user", "content": question}]}).encode()
    try:
        req = urllib.request.Request(base + "/chat/completions", body,
                                     {"Content-Type": "application/json", "Authorization": f"Bearer {key}",
                                      "User-Agent": "agrisense/1.0"})
        with urllib.request.urlopen(req, timeout=20) as f:
            return json.load(f)["choices"][0]["message"]["content"].strip()
    except Exception as e:
        print("LLM ERREUR :", repr(e))
        if hasattr(e, "read"):
            print(e.read().decode(errors="ignore"))   # message détaillé de Groq
        return None
    

def answer(question: str) -> str:
    last = _last()
    out = _llm(question, last)
    if out:
        return out
    q = _norm(question)
    for pattern, fn in RULES:
        if re.search(pattern, q):
            return fn(last)
    return "Je n'ai pas bien compris. Essayez par exemple : " + SUGGESTIONS
