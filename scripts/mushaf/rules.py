"""Where the sixteen lines of a Taj page sit, read off the page itself.

A rule is not simply "a dark row". On a faded page a rule can carry less ink
than a row of text, and the text rows sit neatly between the rules — so picking
the darkest rows gives you the lines and the words in alternation, and no way to
tell which is which.

What tells them apart is that the rules are RULED: fifteen of them, evenly
spaced, between the two lines of the frame. So the page is not searched for
rules one at a time; a ruling is laid over it and slid and stretched until it
sits on as much ink as it can. The ruling that fits best is the page's own, and
a page whose best fit is still poor is reported as a failure rather than used.
"""

def coverage(w, h, px, thresh=170):
    return [sum(1 for v in px[y*w:(y+1)*w] if v < thresh) / w for y in range(h)]

def _peaks(cov, floor, apart):
    out, h = [], len(cov)
    for y in range(1, h - 1):
        if cov[y] < floor: continue
        lo, hi = max(0, y - apart), min(h, y + apart + 1)
        if cov[y] < max(cov[lo:hi]): continue
        if out and y - out[-1] <= apart:
            if cov[y] > cov[out[-1]]: out[-1] = y
            continue
        out.append(y)
    return out

def grid(w, h, px):
    """The seventeen boundaries and the text box's edges, or None."""
    cov = coverage(w, h, px)
    # The frame is the outermost pair of heavy rows. On a faded page nothing but
    # the frame itself clears 0.55, so two peaks are enough; on a very faded one
    # even the frame falls short, and the floor is lowered until a pair of rows
    # far enough apart to BE the frame turns up.
    top = bottom = None
    for floor in (0.55, 0.45, 0.38, 0.32):
        peaks = _peaks(cov, floor, 18)
        if len(peaks) < 2: continue
        if peaks[-1] - peaks[0] < h * 0.6: continue
        top, bottom = peaks[0], peaks[-1]
        break
    if top is None: return None

    def at(y):
        i = int(round(y))
        if i < 1 or i >= h - 1: return 0.0
        return max(cov[i - 1], cov[i], cov[i + 1])

    # the first inner rule, and the spacing: whatever puts the most ink under
    # the ruling's fifteen lines
    best = None
    for y1 in range(top + 30, top + 110):
        for p10 in range(520, 760):
            p = p10 / 10
            last = y1 + 14 * p
            if last >= bottom - 20 or last <= bottom - 110: continue
            score = sum(at(y1 + k * p) for k in range(15))
            if best is None or score > best[0]: best = (score, y1, p)
    if best is None: return None
    score, y1, p = best

    # Is this the page's own ruling, or just the best of a bad lot? A real
    # ruling sits on ink that the half-step between its lines does not: the
    # gaps between the rules carry the whitespace above and below the words.
    # Faded pages put little ink under the ruling in absolute terms, so what is
    # asked is the CONTRAST, not the amount — and the ruling of this edition is
    # always about 63 px apart at this resolution, so a fit that drifts far
    # from that is reporting something other than the sixteen lines.
    half = sum(at(y1 + k * p + p / 2) for k in range(14)) / 14
    if score / 15 < 0.30: return None
    if score / 15 < 1.7 * half: return None
    if not (60.0 <= p <= 67.0): return None

    ys = [float(top)] + [y1 + k * p for k in range(15)] + [float(bottom)]
    if any(ys[i] >= ys[i + 1] for i in range(16)): return None

    # the text box: the widest of the rules we are now sure of
    left, right = w, 0
    for k in (1, 8, 15):
        y = int(round(ys[k]))
        row = px[y * w:(y + 1) * w]
        xs = [x for x in range(w) if row[x] < 170]
        if len(xs) > w * 0.3:
            left, right = min(left, xs[0]), max(right, xs[-1])
    if right <= left: return None
    return ys, (left, right), round(score / 15, 3)
