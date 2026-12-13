# Joum-OCR: schnelle, kostenlose Texterkennung auf dem eigenen Rechner (Open Source)
# RapidOCR (PaddleOCR-Modelle, Apache-2.0) über onnxruntime – nur Prozessor, keine Cloud, nichts verlässt den Lenovo.
# Liest gedruckten Text (Kassenbons, Rechnungen, Formulare) in 1–3 Sekunden. Handschrift kann es nur schlecht.
# Läuft als kleiner Dienst nur für diesen Rechner: http://127.0.0.1:8868
#   GET  /gesund        → {"ok": true}
#   POST /ocr  {"bild": "<base64>"}  → {"text": "...", "zeilen": [...], "ms": 1234}
import base64, json, time, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import cv2
from rapidocr import RapidOCR

PORT = 8868
_ocr = RapidOCR()
_sperre = threading.Lock()  # ein Bild nach dem anderen – schont den Prozessor


def zeilen_bilden(boxes, txts, scores):
    """Textstücke zu Zeilen zusammenfügen (wichtig für Kassenbons: Artikel links, Preis rechts)."""
    teile = []
    for b, t, s in zip(boxes, txts, scores):
        ys = [p[1] for p in b]; xs = [p[0] for p in b]
        teile.append({"t": t, "s": float(s), "x": min(xs), "y": (min(ys) + max(ys)) / 2, "h": max(ys) - min(ys)})
    teile.sort(key=lambda d: d["y"])
    zeilen = []
    for d in teile:
        if zeilen and abs(zeilen[-1]["y"] - d["y"]) < max(6, 0.4 * min(d["h"], zeilen[-1]["h"])) and all(not (t["x"] <= d["x"] <= t["x"] + 5) for t in zeilen[-1]["teile"]):
            z = zeilen[-1]; z["teile"].append(d)
        else:
            zeilen.append({"y": d["y"], "h": d["h"], "teile": [d]})
    aus = []
    for z in zeilen:
        z["teile"].sort(key=lambda d: d["x"])
        aus.append({"text": "  ".join(d["t"] for d in z["teile"]), "sicher": round(min(d["s"] for d in z["teile"]), 3)})
    return aus


class Dienst(BaseHTTPRequestHandler):
    def _json(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code); self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def log_message(self, *a):  # kein Protokoll mit Inhalten
        pass

    def do_GET(self):
        if self.path == "/gesund":
            return self._json(200, {"ok": True, "dienst": "joum-ocr"})
        self._json(404, {"fehler": "unbekannt"})

    def do_POST(self):
        if self.path != "/ocr":
            return self._json(404, {"fehler": "unbekannt"})
        if self.client_address[0] not in ("127.0.0.1", "::1"):
            return self._json(403, {"fehler": "nur lokal"})
        try:
            n = int(self.headers.get("content-length", "0"))
            if n <= 0 or n > 40_000_000:
                return self._json(413, {"fehler": "Bild fehlt oder zu groß"})
            d = json.loads(self.rfile.read(n))
            roh = base64.b64decode(d.get("bild", ""))
            im = cv2.imdecode(np.frombuffer(roh, np.uint8), cv2.IMREAD_COLOR)
            if im is None:
                return self._json(400, {"fehler": "Bild nicht lesbar"})
            t0 = time.time()
            ohne_cls = bool(d.get("ohne_cls"))  # für die Lage-Prüfung: ohne Zeilen-Drehung, damit „auf dem Kopf“ erkannt wird
            with _sperre:
                try:
                    r = _ocr(im, use_cls=False) if ohne_cls else _ocr(im)
                except TypeError:
                    r = _ocr(im)
            boxes = getattr(r, "boxes", None); txts = getattr(r, "txts", None); scores = getattr(r, "scores", None)
            if boxes is None or txts is None:
                return self._json(200, {"text": "", "zeilen": [], "ms": int((time.time() - t0) * 1000)})
            zeilen = zeilen_bilden(boxes, txts, scores if scores is not None else [1.0] * len(txts))
            self._json(200, {"text": "\n".join(z["text"] for z in zeilen), "zeilen": zeilen, "ms": int((time.time() - t0) * 1000)})
        except Exception as e:
            self._json(500, {"fehler": str(e)[:200]})


if __name__ == "__main__":
    print(f"Joum-OCR läuft auf http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Dienst).serve_forever()
