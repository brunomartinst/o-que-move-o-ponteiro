"""Gera testes/referencia.json: números de referência calculados em Python (implementação independente).
O teste testes/analise.test.js compara a implementação JavaScript do artefato contra este arquivo.

Uso: python -I scripts/referencia.py saida/linhas.json testes/referencia.json
"""
import json
import math
import sys
import unicodedata
from collections import defaultdict

ANOM = "solicitacao de emprestimo"
MIN_VOL = 100


def norm(s):
    s = unicodedata.normalize("NFKD", s.strip().lower())
    return " ".join("".join(ch for ch in s if not unicodedata.combining(ch)).split())


def load(path):
    raw = json.load(open(path, encoding="utf-8"))
    groups, order = defaultdict(list), []
    for o in raw:
        k = (o["aba"], norm(o["motivo"]))
        if k not in groups:
            order.append(k)
        groups[k].append(o)
    rows = []
    for k in order:
        g = groups[k]
        v = sum(o["atendidas"] for o in g)
        rows.append({
            "aba": k[0], "key": k[1], "v": v,
            "fcr": sum(o["atendidas"] * o["resol"] for o in g) / v,
            "csat": (sum(o["atendidas"] * o["csat"] for o in g) / v) if all(o["csat"] is not None for o in g) else None,
        })
    return raw, rows


def quantile(vals, q, weights=None):
    if not vals:
        return None
    if weights is None:
        xs = sorted(vals)
        pos = q * (len(xs) - 1)
        lo, hi = math.floor(pos), math.ceil(pos)
        return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo)
    xs = sorted(zip(vals, weights))
    tot = sum(w for _, w in xs)
    acc = 0.0
    for x, w in xs:
        acc += w
        if acc >= q * tot:
            return x
    return xs[-1][0]


def wavg(rows, key):
    den = sum(r["v"] for r in rows if r[key] is not None)
    return sum(r["v"] * r[key] for r in rows if r[key] is not None) / den if den else None


def bench(rows, abas, q, weighted, scope):
    ref_all = [r for r in rows if r["v"] >= MIN_VOL and r["key"] != ANOM]
    out = {}
    for aba in abas:
        ref = ref_all if scope == "global" else [r for r in ref_all if r["aba"] == aba]
        if not ref:
            ref = ref_all
        c = [r for r in ref if r["csat"] is not None]
        out[aba] = (
            quantile([r["fcr"] for r in ref], q, [r["v"] for r in ref] if weighted else None),
            quantile([r["csat"] for r in c], q, [r["v"] for r in c] if weighted else None) if c else None,
        )
    return out


def compute(rows, b, wr=0.5):
    res = []
    for r in rows:
        if r["key"] == ANOM:
            continue
        tf, ts = b[r["aba"]]
        gf = max(0.0, tf - r["fcr"]) * r["v"]
        gs = max(0.0, ts - r["csat"]) * r["v"] if (r["csat"] is not None and ts is not None) else 0.0
        res.append(dict(r, gf=gf, gs=gs))
    sf = sum(x["gf"] for x in res) or 1.0
    ss = sum(x["gs"] for x in res) or 1.0
    for x in res:
        x["io"] = 100 * (wr * x["gf"] / sf + (1 - wr) * x["gs"] / ss)
    res.sort(key=lambda x: (-x["io"], -x["v"]))
    return res, sf, ss


def pearson(rows, weighted):
    pts = [(r["fcr"], r["csat"], r["v"] if weighted else 1.0) for r in rows if r["csat"] is not None]
    sw = sum(w for *_, w in pts)
    mx = sum(x * w for x, _, w in pts) / sw
    my = sum(y * w for _, y, w in pts) / sw
    cov = sum(w * (x - mx) * (y - my) for x, y, w in pts)
    vx = sum(w * (x - mx) ** 2 for x, _, w in pts)
    vy = sum(w * (y - my) ** 2 for _, y, w in pts)
    return cov / math.sqrt(vx * vy)


def main():
    raw, rows = load(sys.argv[1])
    abas = []
    for r in rows:
        if r["aba"] not in abas:
            abas.append(r["aba"])
    ex = [r for r in rows if r["key"] != ANOM]
    b = bench(rows, abas, 0.75, False, "aba")
    res, sf, ss = compute(rows, b)
    freq, n = defaultdict(int), 0
    for scope in ("aba", "global"):
        for weighted in (True, False):
            for q in (0.5, 0.75, 0.9):
                bb = bench(rows, abas, q, weighted, scope)
                for wr in (0.0, 0.25, 0.5, 0.75, 1.0):
                    r2, _, _ = compute(rows, bb, wr)
                    n += 1
                    for x in r2[:10]:
                        freq[x["aba"] + "|" + x["key"]] += 1
    com = [r for r in rows if r["csat"] is not None]
    ref = {
        "linhas_brutas": len(raw), "linhas_tratadas": len(rows), "motivos_distintos": len({r["key"] for r in rows}),
        "total": {"v": sum(r["v"] for r in rows), "fcr": wavg(rows, "fcr"), "csat": wavg(rows, "csat")},
        "total_sem_anomalia": {"v": sum(r["v"] for r in ex), "fcr": wavg(ex, "fcr"), "csat": wavg(ex, "csat")},
        "abas": {a: {"v": sum(r["v"] for r in rows if r["aba"] == a), "fcr": wavg([r for r in rows if r["aba"] == a], "fcr"),
                     "csat": wavg([r for r in rows if r["aba"] == a], "csat"), "meta_fcr": b[a][0], "meta_csat": b[a][1]} for a in abas},
        "ganho_fcr_total": sf, "ganho_csat_total": ss,
        "ranking": [{"aba": x["aba"], "key": x["key"], "v": x["v"], "gf": x["gf"], "gs": x["gs"], "io": x["io"]} for x in res[:40]],
        "estabilidade": {"cenarios": n, "frequencia": dict(freq)},
        "correlacao": {
            "todas_simples": pearson(com, False), "todas_ponderada": pearson(com, True),
            "v100_sem_simples": pearson([r for r in com if r["v"] >= 100 and r["key"] != ANOM], False),
            "v100_sem_ponderada": pearson([r for r in com if r["v"] >= 100 and r["key"] != ANOM], True),
        },
    }
    json.dump(ref, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("referencia gravada:", sys.argv[2], "| 1o do ranking:", ref["ranking"][0]["key"], round(ref["ranking"][0]["io"], 3))


main()
