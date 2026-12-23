"""The dataset page's own ruling, from its boxes alone.

Its boxes are drawn tight around the ink, not on the rules, so their edges only
cluster NEAR the lines. A single spacing and offset that explains all of them at
once is steadier than any one gap: the ruling is fitted to every edge on the
page, and the page is believed only when the fit is tight.
"""

def fit(ys, lo=0.045, hi=0.075, steps=600):
    """(pitch, phase, worst) for the edges, searching plausible line heights."""
    ys = sorted(ys)
    span = ys[-1] - ys[0]
    if span <= 0: return None
    best = None
    for i in range(steps + 1):
        p = lo + (hi - lo) * i / steps
        # the phase that suits this spacing: the mean of the edges' remainders
        import math
        sx = sum(math.cos(2 * math.pi * y / p) for y in ys)
        sy = sum(math.sin(2 * math.pi * y / p) for y in ys)
        if sx == 0 and sy == 0: continue
        strength = (sx * sx + sy * sy) ** 0.5 / len(ys)
        phase = (math.atan2(sy, sx) / (2 * math.pi)) * p
        if best is None or strength > best[0]: best = (strength, p, phase)
    if best is None: return None
    strength, p, phase = best

    # the coarse search put every edge near a line; a least-squares fit through
    # the edges it assigned puts the ruling where those edges actually are
    for _ in range(3):
        idx = [round((y - phase) / p) for y in ys]
        n = len(ys)
        mi = sum(idx) / n; my = sum(ys) / n
        den = sum((i - mi) ** 2 for i in idx)
        if den <= 0: break
        p2 = sum((i - mi) * (y - my) for i, y in zip(idx, ys)) / den
        if not (lo * 0.8 < p2 < hi * 1.2): break
        phase, p = my - p2 * mi, p2

    worst = 0.0
    for y in ys:
        t = (y - phase) / p
        worst = max(worst, abs(t - round(t)))
    return p, phase, worst, strength
