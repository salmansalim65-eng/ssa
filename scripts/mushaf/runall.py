import os
import json, sys, time, collections
from extract import extract

out, fails = {}, []
t0 = time.time()
worsts = []
for page in range(2, 550):
    try:
        r = extract(page)
    except Exception as e:
        fails.append((page, f"{type(e).__name__}: {e}")); continue
    if r["ok"]:
        out[str(page)] = {"keys": r["keys"], "boxes": r["boxes"], "fit": r["fit"], "worst": r["worst"]}
        worsts.append(r["worst"])
    else:
        fails.append((page, r["why"]))
    if page % 50 == 0:
        print(f"  …{page}  ok {len(out)}  failed {len(fails)}  ({time.time()-t0:.0f}s)", flush=True)

json.dump(out, open(os.environ.get("TAJ_OUT", "taj-boxes.json"), "w"),
          separators=(",", ":"))
json.dump(fails, open(os.environ.get("TAJ_FAILED", "taj-failed.json"), "w"), indent=1)
worsts.sort()
print(f"\ndone in {time.time()-t0:.0f}s: {len(out)} pages mapped, {len(fails)} flagged")
if worsts:
    print("worst-edge offset — median", round(worsts[len(worsts)//2],3),
          "90th", round(worsts[int(len(worsts)*0.9)],3), "max", round(worsts[-1],3))
why = collections.Counter(w.split("(")[0].strip() for _, w in fails)
for k, v in why.most_common(): print(f"  {v:3d}  {k}")
