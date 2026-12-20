"""Rapport PDF d'une prédiction AgriSense (ReportLab : pip install reportlab)."""
import io
import re
from datetime import datetime

from reportlab.graphics.shapes import Drawing, Rect
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from assistant import CROPS_FR

GREEN, GREEN2 = colors.HexColor("#17653a"), colors.HexColor("#2e9a57")
MINT, PILL, LINE = colors.HexColor("#d5ebda"), colors.HexColor("#e2e6df"), colors.HexColor("#d5dbd2")
INK, MUTE = colors.HexColor("#15221a"), colors.HexColor("#66726a")
WARN, BAD = colors.HexColor("#a96a12"), colors.HexColor("#b3372f")

VARS = [("N", "Azote (N)", ""), ("P", "Phosphore (P)", ""), ("K", "Potassium (K)", ""),
        ("temperature", "Température", " °C"), ("humidity", "Humidité", " %"),
        ("ph", "pH", ""), ("rainfall", "Pluie", " mm")]

ST = {
    "title": ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=22, leading=26, textColor=GREEN),
    "sub": ParagraphStyle("s", fontName="Helvetica", fontSize=10, leading=14, textColor=MUTE),
    "h2": ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=13, leading=16, textColor=INK, spaceBefore=14, spaceAfter=6),
    "body": ParagraphStyle("b", fontName="Helvetica", fontSize=10, leading=14, textColor=INK, alignment=TA_LEFT),
    "cell": ParagraphStyle("c", fontName="Helvetica", fontSize=9.5, leading=12, textColor=INK),
    "head": ParagraphStyle("hd", fontName="Helvetica-Bold", fontSize=9, leading=11, textColor=MUTE),
    "hero": ParagraphStyle("hero", fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=GREEN),
}


def _fr(crop: str) -> str:
    return CROPS_FR.get(crop, crop).capitalize()


def _n(v, d=1) -> str:
    return f"{v:.{d}f}".replace(".", ",")


def _pct(p) -> float:
    return p * 100 if p <= 1 else p


def _level_color(text: str, kind: str):
    t = str(text).lower()
    if kind == "soil":
        return GREEN if t.startswith("bon") else WARN if t.startswith("moy") else BAD
    if re.search(r"fort|élev|elev|sév|sev|high|critique", t):
        return BAD
    return WARN if re.search(r"moy|mod|med", t) else GREEN


def _bar(p: float, width=6 * cm) -> Drawing:
    d = Drawing(width, 9)
    d.add(Rect(0, 1, width, 7, rx=3.5, ry=3.5, fillColor=PILL, strokeColor=None))
    d.add(Rect(0, 1, max(4, width * min(p, 100) / 100), 7, rx=3.5, ry=3.5, fillColor=GREEN2, strokeColor=None))
    return d


def _when(s) -> str:
    try:
        return datetime.strptime(str(s), "%Y-%m-%d %H:%M:%S").strftime("%d/%m/%Y à %H:%M")
    except Exception:
        return str(s or "")


def _profile(rec, df):
    """Moyenne et écart-type de chaque mesure pour la culture recommandée."""
    sub = df[df["label"] == rec["top_crop"]]
    return {k: (float(sub[k].mean()), float(sub[k].std() or 0)) for k, _, _ in VARS} if len(sub) else {}


def _advice(rec, prof):
    out, crop = [], _fr(rec["top_crop"])
    sq = str(rec["soil_quality"]).lower()
    if sq.startswith("faib"):
        out.append("Le sol est de qualité faible : apportez du compost ou de la matière organique et complétez l'élément "
                   "qui manque (N, P ou K) plutôt que de tout fertiliser.")
    elif sq.startswith("moy"):
        out.append("Le sol est de qualité moyenne : du compost et un suivi du pH suffisent généralement à l'améliorer.")
    else:
        out.append("Le sol est de bonne qualité : entretenez-le avec de la matière organique et une rotation des cultures.")

    wl = str(rec["water_level"]).lower()
    if re.search(r"fort|élev|elev|sév|sev|high|critique", wl):
        out.append("Le stress hydrique est élevé : prévoyez une irrigation, un paillage pour garder l'humidité, "
                   "ou une culture plus économe en eau.")
    elif re.search(r"moy|mod|med", wl):
        out.append("Le stress hydrique est modéré : surveillez les pluies de la saison et prévoyez un appoint d'eau.")

    devs = []
    for k, label, unit in VARS:
        if k in prof and prof[k][1] > 0:
            z = (rec[k] - prof[k][0]) / prof[k][1]
            if abs(z) > 1.5:
                devs.append((abs(z), k, label, unit, z))
    for _, k, label, unit, z in sorted(devs, reverse=True)[:3]:
        out.append(f"{label} est nettement {'plus élevé' if z > 0 else 'plus faible'} que ce que préfère le "
                   f"{crop.lower()} : {_n(rec[k])}{unit} pour {_n(prof[k][0])}{unit} en moyenne.")

    if rec["is_anomaly"]:
        out.append("Vos mesures sont inhabituelles par rapport aux parcelles connues : relisez les valeurs saisies "
                   "avant de décider.")
    elif not rec["reliable"]:
        out.append("La confiance est limitée : comparez avec les autres cultures proposées.")
    out.append("Faites une analyse de sol en laboratoire avant tout investissement important.")
    return out


def build_report(rec: dict, df) -> bytes:
    """rec = db.get_one(id) ; df = dataset() (pour comparer à la culture recommandée)."""
    res = rec.get("result") or {}
    crops = res.get("crops") or [{"culture": rec["top_crop"], "probabilite": rec["top_proba"]}]
    prof = _profile(rec, df)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.8 * cm,
                            bottomMargin=2 * cm, title=f"Rapport AgriSense n°{rec['id']}", author="AgriSense AI")
    W = A4[0] - 4 * cm
    s = []

    s += [Paragraph("Rapport de parcelle", ST["title"]),
          Paragraph(f"AgriSense AI &nbsp;·&nbsp; Prédiction n°{rec['id']} &nbsp;·&nbsp; {_when(rec['created_at'])}", ST["sub"]),
          Spacer(1, 14)]

    # Résumé
    status, scol = (("Atypique", BAD) if rec["is_anomaly"]
                    else ("À vérifier", WARN) if not rec["reliable"] else ("Normal", GREEN))
    hero = Table([[
        [Paragraph("CULTURE RECOMMANDÉE", ST["head"]), Paragraph(_fr(rec["top_crop"]), ST["hero"]),
         Paragraph(f"Confiance : <b>{_n(_pct(rec['top_proba']), 0)} %</b>", ST["body"])],
        [Paragraph("QUALITÉ DU SOL", ST["head"]),
         Paragraph(f"<font color='{_level_color(rec['soil_quality'], 'soil').hexval()}'><b>{rec['soil_quality']}</b></font>", ST["body"]),
         Spacer(1, 4), Paragraph("STRESS HYDRIQUE", ST["head"]),
         Paragraph(f"<font color='{_level_color(rec['water_level'], 'water').hexval()}'><b>{rec['water_level']}</b></font>", ST["body"])],
        [Paragraph("TYPE DE PARCELLE", ST["head"]), Paragraph(f"<b>{rec['segment_name']}</b>", ST["body"]),
         Spacer(1, 4), Paragraph("STATUT", ST["head"]),
         Paragraph(f"<font color='{scol.hexval()}'><b>{status}</b></font>", ST["body"])],
    ]], colWidths=[W * 0.42, W * 0.29, W * 0.29])
    hero.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), MINT), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                              ("LEFTPADDING", (0, 0), (-1, -1), 14), ("TOPPADDING", (0, 0), (-1, -1), 12),
                              ("BOTTOMPADDING", (0, 0), (-1, -1), 12), ("ROUNDEDCORNERS", [10, 10, 10, 10])]))
    s.append(hero)

    # Cultures recommandées
    s.append(Paragraph("Cultures les plus adaptées", ST["h2"]))
    rows = [[Paragraph(_fr(c["culture"]), ST["cell"]), _bar(_pct(c["probabilite"])),
             Paragraph(f"<b>{_n(_pct(c['probabilite']), 0)} %</b>", ST["cell"])] for c in crops[:3]]
    t = Table(rows, colWidths=[W * 0.3, W * 0.5, W * 0.2])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LINEBELOW", (0, 0), (-1, -2), 0.5, LINE),
                           ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    s.append(t)

    # Mesures
    s.append(Paragraph("Vos mesures comparées à la culture recommandée", ST["h2"]))
    rows = [[Paragraph(h, ST["head"]) for h in ("MESURE", "VOTRE PARCELLE", f"MOYENNE · {_fr(rec['top_crop']).upper()}", "LECTURE")]]
    for k, label, unit in VARS:
        mean, sd = prof.get(k, (None, 0))
        if mean is None:
            read, mtxt = "–", "–"
        else:
            z = (rec[k] - mean) / sd if sd else 0
            read = "Dans la norme" if abs(z) <= 1 else ("Plus élevé" if z > 0 else "Plus faible")
            if abs(z) > 1.5:
                read = f"<font color='{WARN.hexval()}'><b>{read}</b></font>"
            mtxt = f"{_n(mean)}{unit}"
        rows.append([Paragraph(label, ST["cell"]), Paragraph(f"<b>{_n(rec[k])}{unit}</b>", ST["cell"]),
                     Paragraph(mtxt, ST["cell"]), Paragraph(read, ST["cell"])])
    t = Table(rows, colWidths=[W * 0.28, W * 0.24, W * 0.28, W * 0.20], repeatRows=1)
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), PILL), ("LINEBELOW", (0, 1), (-1, -2), 0.5, LINE),
                           ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                           ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    s.append(t)

    # Indications
    s.append(Paragraph("Indications principales", ST["h2"]))
    for line in _advice(rec, prof):
        s.append(Paragraph(line, ST["body"], bulletText="•"))
        s.append(Spacer(1, 4))

    def footer(canvas, d):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(MUTE)
        canvas.drawString(2 * cm, 1.1 * cm, "Aide à la décision : sol et stress hydrique calculés par règles simplifiées, "
                                            "pas par analyses de laboratoire.")
        canvas.drawRightString(A4[0] - 2 * cm, 1.1 * cm, f"Page {d.page}")
        canvas.restoreState()

    doc.build(s, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()