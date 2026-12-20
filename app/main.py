import sys
from pathlib import Path
from functools import lru_cache
from contextlib import asynccontextmanager

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import json
from pydantic import BaseModel
from src import assistant

import database as db
from predict import predict_parcel, crop_model, COLS, SEGMENT_NAMES

from fastapi.responses import Response
from src import report


DATA = ROOT / "data" / "processed"


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="AgriSense AI", version="1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"],
                   allow_methods=["*"], allow_headers=["*"])


class Parcel(BaseModel):
    N: float = Field(ge=0, le=200, description="Azote")
    P: float = Field(ge=0, le=200, description="Phosphore")
    K: float = Field(ge=0, le=300, description="Potassium")
    temperature: float = Field(ge=0, le=50, description="°C")
    humidity: float = Field(ge=0, le=100, description="%")
    ph: float = Field(ge=3, le=10)
    rainfall: float = Field(ge=0, le=500, description="mm")

class Ask(BaseModel):
    question: str

@lru_cache(maxsize=1)
def dataset() -> pd.DataFrame:
    return pd.read_csv(DATA / "crop_anomalies.csv")


@app.get("/health")
def health():
    return {"status": "ok", "parcelles_dataset": len(dataset())}


# ---------- Prédiction ----------
@app.post("/predict")
def predict(parcel: Parcel):
    params = parcel.model_dump()
    result = predict_parcel(params)
    pred_id = db.save_prediction(params, result)
    return {"id": pred_id, "input": params, **result}


# ---------- Historique ----------
@app.get("/history")
def history(limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0),
            only_anomalies: bool = False):
    return db.list_history(limit, offset, only_anomalies)


@app.get("/history/{pred_id}")
def history_one(pred_id: int):
    r = db.get_one(pred_id)
    if r is None:
        raise HTTPException(404, "Prédiction introuvable")
    return r


@app.delete("/history/{pred_id}")
def history_delete(pred_id: int):
    if not db.delete_one(pred_id):
        raise HTTPException(404, "Prédiction introuvable")
    return {"deleted": pred_id}


@app.get("/stats")
def stats():
    return db.history_stats()


# ---------- Dashboard (données du dataset) ----------
@app.get("/dashboard")
def dashboard():
    df = dataset()
    seg = (df.groupby(["segment", "segment_nom"]).size().reset_index(name="n")
             .rename(columns={"segment": "id", "segment_nom": "nom"}))
    return {
        "nb_parcelles": len(df),
        "nb_cultures": int(df["label"].nunique()),
        "nb_anomalies": int(df["anomalie_globale"].sum()),
        "moyennes": df[COLS].mean().round(1).to_dict(),
        "qualite_sol": df["soil_quality"].value_counts().to_dict(),
        "stress_hydrique": df["water_level"].value_counts().to_dict(),
        "segments": seg.to_dict(orient="records"),
    }


# ---------- Analytics ----------
@app.get("/analytics")
def analytics():
    df = dataset()
    comp = pd.read_csv(DATA / "model_comparison.csv")
    importance = {}
    if hasattr(crop_model, "feature_importances_"):
        importance = dict(zip(COLS, [round(float(v), 4) for v in crop_model.feature_importances_]))
    return {
        "correlations": df[COLS].corr().round(3).to_dict(),
        "profil_cultures": df.groupby("label")[COLS].mean().round(1).to_dict(orient="index"),
        "comparaison_modeles": comp.to_dict(orient="records"),
        "importance_variables": importance,
    }


# ---------- Anomalies ----------
@app.get("/anomalies")
def anomalies(limit: int = Query(20, ge=1, le=100)):
    df = dataset()
    cols = ["label", "segment_nom", "var_extreme", "z_extreme", "n_methodes", "score_iso",
        "anomalie_culture", "z_max_culture", "var_culture"] + COLS
    top = (df[df["anomalie_globale"]].sort_values("score_iso", ascending=False)
             .head(limit)[cols].round(3))
    return {
        "dataset": {
            "total": int(df["anomalie_globale"].sum()),
            "par_culture": df[df["anomalie_globale"]]["label"].value_counts().to_dict(),
            "top": top.to_dict(orient="records"),
        },
        "historique": db.list_history(limit=limit, only_anomalies=True),
    }


@app.get("/metrics")
def metrics():
    path = DATA / "metrics.json"
    if not path.exists():
        raise HTTPException(404, "Lancez d'abord : python src/export_metrics.py")
    return json.loads(path.read_text(encoding="utf-8"))

#-------assistant
@app.post("/assistant")
def assistant_route(body: Ask):
    return {"answer": assistant.answer(body.question[:500])}

@app.get("/report/{pred_id}")
def report_pdf(pred_id: int):
    rec = db.get_one(pred_id)
    if rec is None:
        raise HTTPException(404, "Prédiction introuvable")
    pdf = report.build_report(rec, dataset())
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="rapport-agrisense-{pred_id}.pdf"'})

from fastapi.staticfiles import StaticFiles
app.mount("/", StaticFiles(directory=ROOT / "app" / "static", html=True), name="static")


