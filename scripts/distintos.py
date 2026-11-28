"""Lista motivos distintos por volume total (para classificar por natureza da demanda).
Uso: python -I scripts/distintos.py saida/linhas.json [n]"""
import json, sys, unicodedata
from collections import defaultdict
sys.stdout.reconfigure(encoding="utf-8")
def norm(s):
    s = unicodedata.normalize("NFKD", s.strip().lower())
    return " ".join("".join(ch for ch in s if not unicodedata.combining(ch)).split())
raw = json.load(open(sys.argv[1], encoding="utf-8"))
n = int(sys.argv[2]) if len(sys.argv) > 2 else 80
g = defaultdict(lambda: {"v": 0, "nome": None, "abas": set(), "f": 0.0})
for o in raw:
    k = norm(o["motivo"]); g[k]["v"] += o["atendidas"]; g[k]["nome"] = g[k]["nome"] or o["motivo"]; g[k]["abas"].add(o["aba"]); g[k]["f"] += o["atendidas"] * o["resol"]
tot = sum(x["v"] for x in g.values()); ex = tot - g["solicitacao de emprestimo"]["v"]
acc = 0
for i, (k, x) in enumerate(sorted(g.items(), key=lambda t: -t[1]["v"])[:n], 1):
    if k != "solicitacao de emprestimo": acc += x["v"]
    print("%3d | %7d | acum ex-outlier %5.1f%% | FCR %4.1f | %d abas | %s" % (i, x["v"], 100 * acc / ex, 100 * x["f"] / x["v"], len(x["abas"]), x["nome"]))
print("distintos:", len(g))
