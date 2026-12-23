# Where each ayah sits on a page of the Taj muṣḥaf

`lib/class-notes/taj16-boxes.json` is produced here. It is checked in, so
nothing in the app runs any of this — these scripts exist so the file can be
rebuilt, extended, or argued with.

## The problem

Lighting an ayah on a page means knowing where it is in the picture. Two things
exist, and neither is enough on its own:

- **The Taj Company sixteen-line PDF.** The real printing, clean and straight,
  558 pages. Its pages are scans with no text in them at all — a page is one
  picture and nothing in the file says where a word is, let alone an ayah.
- **`legeRise/quran-indopak-ayah-coordinates`** (MIT). Every ayah's box on
  every page of the same printing, measured by hand. But measured on a PHONE
  CAPTURE of that printing: a watermark across each page, a slight skew, and a
  different image size on every one.

So the positions are measured against the wrong pictures.

## What is done about it

A page of this printing is RULED: a frame, and sixteen lines of writing between
evenly spaced rules. That ruling is the thing both pictures have in common, and
it can be read off either of them from the ink alone.

1. `rules.py` lays a ruling over the PDF's page and slides and stretches it
   until it sits on as much ink as it can. A rule is not simply a dark row —
   on a faded page a rule carries less ink than a row of text — so no row is
   ever judged on its own. What is asked of the winning fit is *contrast*: the
   ruling's own lines must find much more ink than the half-step between them,
   which is whitespace. A page whose best fit is still poor is reported as a
   failure.
2. `dfit.py` does the same arithmetic from the other side: given the dataset's
   boxes for that page, it finds the pitch and phase of the ruling THEY were
   measured against, by a circular mean over the box edges and then least
   squares.
3. `extract.py` puts the two together. Each box is read as "line 7 to line 9 of
   the ruling", and written back as the same lines of the PDF's own ruling,
   with x scaled between the text box's edges. The result is in fractions of
   the whole rendered page, so it holds at any zoom.
4. `runall.py` does that for every page and writes two files: the pages that
   worked, and the pages that did not, each with the reason.

## What it refuses to do

A page is dropped, not approximated, when its own ruling cannot be read, when
the dataset's boxes do not land on sixteen lines, or when any box edge sits
more than a third of a line away from a line. About one page in eleven is
dropped. Nothing is interpolated from a neighbouring page: a page either has
geometry checked against its own ink, or it has none and the app says so.

## Running it

```sh
pip install nothing   # none needed; pdftoppm (poppler-utils) must be on PATH
git clone https://github.com/legeRise/quran-indopak-ayah-coordinates
TAJ_PDF=/path/to/taj16.pdf \
TAJ_DATA=quran-indopak-ayah-coordinates/all_paras_150mb_pack \
TAJ_OUT=taj-boxes.json TAJ_FAILED=taj-failed.json \
  python3 scripts/mushaf/runall.py
```

`taj-boxes.json` is then compacted into `lib/class-notes/taj16-boxes.json`:
one page per key, one ayah per key under it, each box `[x0, y0, x1, y1]`.

The PDF is nobody's to redistribute and is not in this repository. Neither is
any scan: the app renders pages from the teacher's own copy, in their own
browser, and only the rendered page is stored — in private storage, never here.
