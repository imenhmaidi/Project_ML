from pathlib import Path
import numpy as np
import pandas as pd
import joblib

MODELS = Path(__file__).resolve().parent.parent / "models"

# Culture
crop_model   = joblib.load(MODELS / "crop_model.joblib")
crop_meta    = joblib.load(MODELS / "crop_model_meta.joblib")
crop_scaler  = joblib.load(MODELS / "scaler.joblib")
crop_encoder = joblib.load(MODELS / "label_encoder.joblib")
# Sol
soil_model   = joblib.load(MODELS / "soil_model.joblib")
soil_encoder = joblib.load(MODELS / "soil_label_encoder.joblib")
# Segmentation
seg_scaler   = joblib.load(MODELS / "segment_scaler.joblib")
seg_model    = joblib.load(MODELS / "segment_model.joblib")
# Anomalies
an_scaler    = joblib.load(MODELS / "anomaly_scaler.joblib")
iso          = joblib.load(MODELS / "anomaly_iforest.joblib")

COLS = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]

SEGMENT_NAMES = {
    0: "Chaud, sol alcalin, peu de pluie",
    1: "Très pluvieux, riche en azote",
    2: "Sols très azotés",
    3: "Sols très riches en P et K",
    4: "Sols pauvres, air très humide",
    5: "Frais et sec",
    6: "Chaud, sol acide et pauvre",
}

LIMITS = {
    "N": (0, 200), "P": (0, 200), "K": (0, 300),
    "temperature": (0, 50), "humidity": (0, 100),
    "ph": (3, 10), "rainfall": (0, 500),
}


def validate(p: dict):
    for key, (lo, hi) in LIMITS.items():
        if key not in p:
            raise ValueError(f"Champ manquant : {key}")
        if not lo <= p[key] <= hi:
            raise ValueError(f"{key} doit être entre {lo} et {hi}")


def water_stress(rainfall, humidity, temperature):
    score = 100 * (
        0.5 * (1 - min(rainfall / 300, 1))
        + 0.3 * (1 - humidity / 100)
        + 0.2 * min(temperature / 45, 1)
    )
    level = "Faible" if score <= 40 else ("Modéré" if score <= 60 else "Élevé")
    return round(score, 1), level


def predict_parcel(p: dict) -> dict:
    validate(p)
    # DataFrame avec noms de colonnes : évite les UserWarning des scalers
    xdf = pd.DataFrame([[p[c] for c in COLS]], columns=COLS, dtype=float)
    x = xdf.values

    # 1. Culture : top 3 avec probabilités
    xc = crop_scaler.transform(xdf) if crop_meta["needs_scaling"] else x
    proba = crop_model.predict_proba(xc)[0]
    top = np.argsort(proba)[::-1][:3]
    crops = [{"culture": crop_encoder.classes_[i], "probabilite": round(float(proba[i]), 3)}
             for i in top]

    # 2. Qualité du sol (N, P, K, pH, sans mise à l'échelle)
    xs = np.array([[p["N"], p["P"], p["K"], p["ph"]]], dtype=float)
    soil = soil_encoder.inverse_transform(soil_model.predict(xs))[0]

    # 3. Segment de parcelle
    sid = int(seg_model.predict(seg_scaler.transform(xdf))[0])

    # 4. Anomalie (Isolation Forest seul)
    xa = an_scaler.transform(xdf)
    is_anomaly = int(iso.predict(xa)[0]) == -1
    a_score = float(-iso.score_samples(xa)[0])

    # 5. Stress hydrique
    ws, wl = water_stress(p["rainfall"], p["humidity"], p["temperature"])

    return {
        "crops": crops,
        "soil_quality": str(soil),
        "segment": {"id": sid, "name": SEGMENT_NAMES[sid]},
        "anomaly": {"is_anomaly": is_anomaly, "score": round(a_score, 3)},
        "water_stress": {"score": ws, "level": wl},
        # Résultat jugé fiable : pas d'anomalie et confiance >= 60 % sur la culture n°1
        "reliable": (not is_anomaly) and crops[0]["probabilite"] >= 0.6,
    }


if __name__ == "__main__":
    import json
    tests = {
        "Type riz": dict(N=80, P=48, K=40, temperature=23.7, humidity=82, ph=6.4, rainfall=236),
        "Type pomme": dict(N=20, P=134, K=200, temperature=22.6, humidity=92, ph=5.9, rainfall=113),
        "Type lentille": dict(N=19, P=68, K=19, temperature=24.5, humidity=65, ph=6.9, rainfall=46),
        "Valeurs extrêmes": dict(N=140, P=5, K=5, temperature=45, humidity=15, ph=9.8, rainfall=295),
    }
    for name, params in tests.items():
        print(f"\n=== {name} ===")
        print(json.dumps(predict_parcel(params), indent=2, ensure_ascii=False))