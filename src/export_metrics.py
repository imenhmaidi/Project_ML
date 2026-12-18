import json
from pathlib import Path
import numpy as np, pandas as pd, joblib
from sklearn.model_selection import train_test_split
from sklearn.metrics import (accuracy_score, f1_score, precision_recall_fscore_support,
                             confusion_matrix, silhouette_score,
                             calinski_harabasz_score, davies_bouldin_score)

ROOT = Path(__file__).resolve().parent.parent
M, D = ROOT / "models", ROOT / "data" / "processed"
FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]
df = pd.read_csv(D / "crop_prepared.csv")

# ---- Culture ----
le = joblib.load(M / "label_encoder.joblib")
scaler = joblib.load(M / "scaler.joblib")
model = joblib.load(M / "crop_model.joblib")
meta = joblib.load(M / "crop_model_meta.joblib")
y = le.transform(df["label"])
_, Xt, _, yt = train_test_split(df[FEATURES], y, test_size=0.2, stratify=y, random_state=42)
pred = model.predict(scaler.transform(Xt) if meta["needs_scaling"] else Xt.values)
p, r, f, s = precision_recall_fscore_support(yt, pred, zero_division=0)
cm = confusion_matrix(yt, pred)
erreurs = [{"reel": le.classes_[i], "predit": le.classes_[j], "n": int(cm[i, j])}
           for i in range(len(cm)) for j in range(len(cm)) if i != j and cm[i, j] > 0]
culture = {
    "model": meta["best"], "n_test": int(len(yt)),
    "accuracy": float(accuracy_score(yt, pred)),
    "f1_macro": float(f1_score(yt, pred, average="macro")),
    "par_classe": [{"culture": c, "precision": float(p[i]), "recall": float(r[i]), "f1": float(f[i])}
                   for i, c in enumerate(le.classes_)],
    "erreurs": erreurs,
}

# ---- Sol ----
SOIL = ["N", "P", "K", "ph"]
sle = joblib.load(M / "soil_label_encoder.joblib")
sm = joblib.load(M / "soil_model.joblib")
ys = sle.transform(df["soil_quality"].astype(str))
Xtr, Xte, ytr, yte = train_test_split(df[SOIL], ys, test_size=0.2, stratify=ys, random_state=42)
ps = sm.predict(Xte.values)
noise = np.random.default_rng(42).normal(0, 1, Xte.shape) * Xtr.std().values * 0.2
ps_n = sm.predict(Xte.values + noise)
_, rs, fs, _ = precision_recall_fscore_support(yte, ps, zero_division=0)
sol = {
    "accuracy": float(accuracy_score(yte, ps)),
    "f1_macro": float(f1_score(yte, ps, average="macro")),
    "accuracy_bruit": float(accuracy_score(yte, ps_n)),
    "par_classe": [{"classe": c, "recall": float(rs[i]), "f1": float(fs[i])}
                   for i, c in enumerate(sle.classes_)],
}

# ---- Segmentation ----
ss = joblib.load(M / "segment_scaler.joblib")
km = joblib.load(M / "segment_model.joblib")
Z = ss.transform(df[FEATURES])
lab = km.predict(Z)
seg = {
    "k": int(km.n_clusters),
    "silhouette": float(silhouette_score(Z, lab)),
    "calinski_harabasz": float(calinski_harabasz_score(Z, lab)),
    "davies_bouldin": float(davies_bouldin_score(Z, lab)),
    "tailles": np.bincount(lab).tolist(),
}

# ---- Anomalies ----
asc = joblib.load(M / "anomaly_scaler.joblib")
iso = joblib.load(M / "anomaly_iforest.joblib")
flag = iso.predict(asc.transform(df[FEATURES])) == -1
anom = {"n": int(flag.sum()), "part": float(flag.mean()), "contamination": float(iso.contamination)}

out = {"culture": culture, "sol": sol, "segmentation": seg, "anomalies": anom}
(D / "metrics.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
print("metrics.json créé")
print(f"Culture : {culture['accuracy']:.4f} | Sol : {sol['accuracy']:.4f} (bruit {sol['accuracy_bruit']:.4f})"
      f" | Silhouette : {seg['silhouette']:.3f} | Anomalies : {anom['n']}")