import sqlite3, json
from pathlib import Path
from contextlib import contextmanager

DB_PATH = Path(__file__).resolve().parent.parent / "database" / "history.db"


@contextmanager
def get_conn():
    DB_PATH.parent.mkdir(exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with get_conn() as c:
        c.execute("""
        CREATE TABLE IF NOT EXISTS predictions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            N REAL, P REAL, K REAL, temperature REAL, humidity REAL, ph REAL, rainfall REAL,
            top_crop TEXT, top_proba REAL,
            soil_quality TEXT,
            segment_id INTEGER, segment_name TEXT,
            is_anomaly INTEGER, anomaly_score REAL,
            water_score REAL, water_level TEXT,
            reliable INTEGER,
            result_json TEXT
        )""")


def save_prediction(params: dict, r: dict) -> int:
    with get_conn() as c:
        cur = c.execute("""
        INSERT INTO predictions (N,P,K,temperature,humidity,ph,rainfall,
            top_crop,top_proba,soil_quality,segment_id,segment_name,
            is_anomaly,anomaly_score,water_score,water_level,reliable,result_json)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", (
            params["N"], params["P"], params["K"], params["temperature"],
            params["humidity"], params["ph"], params["rainfall"],
            r["crops"][0]["culture"], r["crops"][0]["probabilite"],
            r["soil_quality"], r["segment"]["id"], r["segment"]["name"],
            int(r["anomaly"]["is_anomaly"]), r["anomaly"]["score"],
            r["water_stress"]["score"], r["water_stress"]["level"],
            int(r["reliable"]), json.dumps(r, ensure_ascii=False)))
        return cur.lastrowid


def list_history(limit=50, offset=0, only_anomalies=False):
    where = "WHERE is_anomaly = 1" if only_anomalies else ""
    with get_conn() as c:
        rows = c.execute(
            f"SELECT * FROM predictions {where} ORDER BY id DESC LIMIT ? OFFSET ?",
            (limit, offset)).fetchall()
        total = c.execute(f"SELECT COUNT(*) FROM predictions {where}").fetchone()[0]
    items = []
    for r in rows:
        d = dict(r)
        d.pop("result_json", None)
        items.append(d)
    return {"total": total, "items": items}


def get_one(pred_id: int):
    with get_conn() as c:
        r = c.execute("SELECT * FROM predictions WHERE id = ?", (pred_id,)).fetchone()
    if r is None:
        return None
    d = dict(r)
    d["result"] = json.loads(d.pop("result_json"))
    return d


def delete_one(pred_id: int) -> bool:
    with get_conn() as c:
        return c.execute("DELETE FROM predictions WHERE id = ?", (pred_id,)).rowcount > 0


def history_stats():
    with get_conn() as c:
        total = c.execute("SELECT COUNT(*) FROM predictions").fetchone()[0]
        anomalies = c.execute("SELECT COUNT(*) FROM predictions WHERE is_anomaly=1").fetchone()[0]
        crops = c.execute("""SELECT top_crop AS culture, COUNT(*) AS n FROM predictions
                             GROUP BY top_crop ORDER BY n DESC LIMIT 10""").fetchall()
        soils = c.execute("SELECT soil_quality AS classe, COUNT(*) AS n FROM predictions GROUP BY soil_quality").fetchall()
        per_day = c.execute("""SELECT date(created_at) AS jour, COUNT(*) AS n FROM predictions
                               GROUP BY jour ORDER BY jour DESC LIMIT 30""").fetchall()
    return {
        "total": total, "anomalies": anomalies,
        "top_cultures": [dict(r) for r in crops],
        "qualite_sol": [dict(r) for r in soils],
        "par_jour": [dict(r) for r in reversed(per_day)],
    }