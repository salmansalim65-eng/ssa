"""Ayah geometry on the Taj PDF's own clean pages.

The dataset's boxes were measured on CamScanner photographs: the same plate, but
photographed by hand, so each page is a little skewed and each image a different
size. Laying those fractions straight onto the PDF's pages would put every mark a
little off its line, which is the one thing a highlight must never be.

The skew is almost entirely vertical, and the page itself says where its lines
are: sixteen bands between seventeen printed rules, which a straight bilevel scan
gives up cleanly. So the dataset is asked only WHICH line an ayah's run is on and
how far across it reaches — never where that line sits — and the line's place
comes from the PDF page itself. What the photograph got wrong is thrown away;
what it got right (the reading, which somebody checked by hand) is kept.

Every page is checked before it is believed: seventeen rules, every run landing
on a line rather than between two, and the same ayahs the dataset lists. A page
that fails is written down as failed rather than guessed at.
"""
import json, os, subprocess, sys

from rules import grid
from dfit import fit

PDF = os.environ.get("TAJ_PDF", "taj16.pdf")
DATA = os.environ.get("TAJ_DATA", "quran-indopak-ayah-coordinates/all_paras_150mb_pack")
TMP = os.environ.get("TAJ_TMP", "/tmp/taj-page")
PARA_FIRST = [1,21,39,57,75,93,111,129,147,165,183,201,219,237,255,273,291,309,327,345,363,
              381,399,417,435,453,471,489,509,529]
LINES = 16

def para_of(page):
    p = 1
    for i, first in enumerate(PARA_FIRST):
        if page >= first: p = i + 1
    return p

def dataset_page(page):
    path = f"{DATA}/para_{para_of(page):02d}/page_{page:03d}.json"
    if not os.path.exists(path):
        subprocess.run(["git", "-C", os.path.dirname(DATA),
                        "checkout", "HEAD", "--",
                        f"all_paras_150mb_pack/para_{para_of(page):02d}/page_{page:03d}.json"],
                       check=False, capture_output=True)
    if not os.path.exists(path): return None
    return json.load(open(path))

def read_pgm(path):
    data = open(path, "rb").read()
    parts, i = [], 0
    while len(parts) < 4:
        while data[i:i+1].isspace(): i += 1
        if data[i:i+1] == b"#":
            while data[i:i+1] not in (b"\n", b""): i += 1
            continue
        j = i
        while not data[j:j+1].isspace(): j += 1
        parts.append(data[i:j]); i = j
    i += 1
    w, h = int(parts[1]), int(parts[2])
    return w, h, data[i:i+w*h]

def render(page, dpi=150):
    subprocess.run(["pdftoppm", "-f", str(page), "-l", str(page), "-r", str(dpi), "-gray",
                    PDF, TMP], check=True, capture_output=True)
    for pad in (1, 2, 3, 4):
        p = f"{TMP}-{str(page).zfill(pad)}.pgm"
        if os.path.exists(p): return p
    raise RuntimeError("no page rendered")

def extract(page):
    meta = dataset_page(page)
    if not meta or not meta.get("ayahBoxes"):
        return {"page": page, "ok": False, "why": "dataset has no boxes for this page"}

    p = render(page)
    w, h, px = read_pgm(p)
    os.remove(p)
    g = grid(w, h, px)
    if not g:
        return {"page": page, "ok": False, "why": "the page's own ruling could not be read"}
    rows, (gx0, gx1), score = g
    ys = [y / h for y in rows]
    left, right = gx0 / w, gx1 / w

    bs = meta["ayahBoxes"]
    edges = [b["bbox"]["y"] for b in bs] + [b["bbox"]["y"] + b["bbox"]["height"] for b in bs]
    if len(bs) < 3:
        return {"page": page, "ok": False, "why": "too few runs on this page to read its ruling"}
    f = fit(edges)
    if not f:
        return {"page": page, "ok": False, "why": "the dataset page's ruling could not be read"}
    pitch, phase, worst, _ = f
    spans = round((max(edges) - min(edges)) / pitch)
    if spans != LINES:
        return {"page": page, "ok": False, "why": f"the dataset covers {spans} lines, not {LINES}"}

    first = round((min(edges) - phase) / pitch)
    dx0 = min(b["bbox"]["x"] for b in bs)
    dx1 = max(b["bbox"]["x"] + b["bbox"]["width"] for b in bs)
    if dx1 - dx0 <= 0:
        return {"page": page, "ok": False, "why": "the dataset's runs have no width"}

    def line_index(y):
        return round((y - phase) / pitch) - first

    boxes, order = {}, []
    for b in bs:
        top = line_index(b["bbox"]["y"])
        bot = line_index(b["bbox"]["y"] + b["bbox"]["height"])
        if not (0 <= top < bot <= LINES):
            return {"page": page, "ok": False, "why": f"a run falls outside the page ({top}..{bot})"}
        x0 = left + (b["bbox"]["x"] - dx0) / (dx1 - dx0) * (right - left)
        x1 = left + (b["bbox"]["x"] + b["bbox"]["width"] - dx0) / (dx1 - dx0) * (right - left)
        key = b["refKey"]
        if key not in boxes:
            boxes[key] = []; order.append(key)
        boxes[key].append({
            "x0": round(max(0.0, min(1.0, x0)), 5), "y0": round(ys[top], 5),
            "x1": round(max(0.0, min(1.0, x1)), 5), "y1": round(ys[bot], 5),
        })

    if worst > 0.35:
        return {"page": page, "ok": False, "why": f"a run sits between two lines (off by {worst:.2f})"}

    return {"page": page, "ok": True, "width": w, "height": h, "worst": round(worst, 3),
            "fit": score, "keys": order, "boxes": boxes}

if __name__ == "__main__":
    for n in [int(a) for a in sys.argv[1:]] or [123, 124, 125]:
        r = extract(n)
        if r["ok"]:
            print(f"page {r['page']}: ok, {len(r['keys'])} ayahs, worst {r['worst']}, {r['keys'][0]}..{r['keys'][-1]}")
        else:
            print(f"page {r['page']}: FAILED — {r['why']}")
