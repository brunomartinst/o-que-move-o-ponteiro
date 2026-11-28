"""Diagnóstico exploratório da base (somente biblioteca padrão).

EXPLORAÇÃO: este script usa a meta P75 ponderada por volume, uma das variantes testadas.
A versão final do critério (P75 simples por aba) está em src/analise.js e em scripts/referencia.py;
scripts/analise2.py compara as quatro variantes de meta lado a lado.

Uso: python -I scripts/analise.py saida/linhas.json [secao]

Serve para explorar e para conferir os números que o artefato HTML calcula em JS.
"""
import json
import math
import sys
import unicodedata
from collections import defaultdict

sys.stdout.reconfigure(encoding="utf-8")

OUTLIER = "solicitacao de emprestimo"
MIN_VOL = 100


def norm(s):
    s = unicodedata.normalize("NFKD", s.strip().lower())
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return " ".join(s.split())


def wavg(rows, key):
    num = sum(r["v"] * r[key] for r in rows if r[key] is not None)
    den = sum(r["v"] for r in rows if r[key] is not None)
    return num / den if den else None


def wquantile(rows, key, q):
    xs = sorted(((r[key], r["v"]) for r in rows if r[key] is not None), key=lambda t: t[0])
    tot = sum(w for _, w in xs)
    acc = 0.0
    for x, w in xs:
        acc += w
        if acc >= q * tot:
            return x
    return xs[-1][0]


def pearson(rows, kx, ky, weighted=False):
    pts = [(r[kx], r[ky], (r["v"] if weighted else 1.0)) for r in rows if r[kx] is not None and r[ky] is not None]
    if len(pts) < 3:
        return None
    sw = sum(w for *_, w in pts)
    mx = sum(x * w for x, _, w in pts) / sw
    my = sum(y * w for _, y, w in pts) / sw
    cov = sum(w * (x - mx) * (y - my) for x, y, w in pts) / sw
    vx = sum(w * (x - mx) ** 2 for x, _, w in pts) / sw
    vy = sum(w * (y - my) ** 2 for _, y, w in pts) / sw
    if vx <= 0 or vy <= 0:
        return None
    return cov / math.sqrt(vx * vy)


def load(path):
    raw = json.load(open(path, encoding="utf-8"))
    # 1) limpeza + fusão de duplicados exatos (mesmo nome normalizado na mesma aba)
    groups = defaultdict(list)
    order = []
    for o in raw:
        k = (o["aba"], norm(o["motivo"]))
        if k not in groups:
            order.append(k)
        groups[k].append(o)
    rows, dups = [], []
    for k in order:
        g = groups[k]
        v = sum(o["atendidas"] for o in g)
        res = sum(o["atendidas"] * o["resol"] for o in g) / v if v else 0.0
        has_cs = all(o["csat"] is not None for o in g)
        cs = (sum(o["atendidas"] * o["csat"] for o in g) / v if v else 0.0) if has_cs else None
        rows.append({"aba": k[0], "key": k[1], "motivo": g[0]["motivo"].strip(), "v": v, "fcr": res, "csat": cs, "n_linhas": len(g)})
        if len(g) > 1:
            dups.append((k, [(o["linha"], repr(o["motivo"]), o["atendidas"], o["resol"], o["csat"]) for o in g]))
    return raw, rows, dups


def fmt(x, pct=True):
    if x is None:
        return "   - "
    return "%5.1f%%" % (100 * x) if pct else "%.3f" % x


def main():
    raw, rows, dups = load(sys.argv[1])
    sec = sys.argv[2] if len(sys.argv) > 2 else "tudo"
    abas = []
    for r in rows:
        if r["aba"] not in abas:
            abas.append(r["aba"])
    total_v = sum(r["v"] for r in rows)

    if sec in ("tudo", "qualidade"):
        print("== QUALIDADE ==")
        print("linhas brutas:", len(raw), "| linhas após fusão:", len(rows), "| motivos distintos:", len({r["key"] for r in rows}))
        print("duplicados exatos na mesma aba:")
        for k, g in dups:
            print("  ", k, g)
        # nomes com espaços sobrando
        ws = [o for o in raw if o["motivo"] != o["motivo"].strip() or "  " in o["motivo"]]
        print("nomes com espaço sobrando:", [(o["aba"], repr(o["motivo"])) for o in ws])
        # valores fora de faixa
        bad = [o for o in raw if not (0 <= o["resol"] <= 1) or (o["csat"] is not None and not (0 <= o["csat"] <= 1)) or o["atendidas"] <= 0]
        print("fora de faixa:", bad)
        for lim in (10, 30, 100):
            sub = [r for r in rows if r["v"] < lim]
            print("  V<%d: %d linhas (%.1f%% das linhas), %.2f%% do volume" % (lim, len(sub), 100 * len(sub) / len(rows), 100 * sum(r["v"] for r in sub) / total_v))
        ext = [r for r in rows if r["fcr"] in (0.0, 1.0)]
        print("FCR exatamente 0 ou 1: %d linhas; com V>=100: %s" % (len(ext), [(r["aba"], r["motivo"], r["v"], r["fcr"]) for r in ext if r["v"] >= 100]))
        ext = [r for r in rows if r["csat"] in (0.0, 1.0)]
        print("CSAT exatamente 0 ou 1: %d linhas; com V>=100: %s" % (len(ext), [(r["aba"], r["motivo"], r["v"], r["csat"]) for r in ext if r["v"] >= 100]))

    if sec in ("tudo", "abas"):
        print("\n== POR ABA ==")
        print("%-22s %8s %6s %4s | %7s %7s | sem outlier: %8s %7s %7s | top5%% | n80%%" % ("aba", "V", "%tot", "n", "FCR", "CSAT", "V", "FCR", "CSAT"))
        for aba in abas + ["TOTAL"]:
            sub = rows if aba == "TOTAL" else [r for r in rows if r["aba"] == aba]
            sub2 = [r for r in sub if r["key"] != OUTLIER]
            v = sum(r["v"] for r in sub)
            srt = sorted(sub, key=lambda r: -r["v"])
            top5 = sum(r["v"] for r in srt[:5]) / v
            acc, n80 = 0, 0
            for r in srt:
                acc += r["v"]
                n80 += 1
                if acc >= 0.8 * v:
                    break
            print("%-22s %8d %5.1f%% %4d | %s %s | sem outlier: %8d %s %s | %4.0f%% | %d" % (
                aba[:22], v, 100 * v / total_v, len(sub), fmt(wavg(sub, "fcr")), fmt(wavg(sub, "csat")),
                sum(r["v"] for r in sub2), fmt(wavg(sub2, "fcr")), fmt(wavg(sub2, "csat")), 100 * top5, n80))
        out = [r for r in rows if r["key"] == OUTLIER]
        print("OUTLIER:", [(r["aba"], r["v"], r["fcr"], r["csat"]) for r in out], "total", sum(r["v"] for r in out), "%.1f%%" % (100 * sum(r["v"] for r in out) / total_v))
        com_csat = [r for r in rows if r["csat"] is not None]
        print("volume com CSAT:", sum(r["v"] for r in com_csat), "| sem CSAT:", total_v - sum(r["v"] for r in com_csat))

    if sec in ("tudo", "corr"):
        print("\n== CORRELAÇÃO FCR x CSAT (nível motivo-aba) ==")
        base = [r for r in rows if r["csat"] is not None]
        sets = {
            "todas as linhas": base,
            "todas, sem outlier": [r for r in base if r["key"] != OUTLIER],
            "V>=100": [r for r in base if r["v"] >= MIN_VOL],
            "V>=100, sem outlier": [r for r in base if r["v"] >= MIN_VOL and r["key"] != OUTLIER],
            "V>=1000, sem outlier": [r for r in base if r["v"] >= 1000 and r["key"] != OUTLIER],
        }
        for name, s in sets.items():
            print("  %-22s n=%3d | r simples=%s | r ponderado por volume=%s" % (name, len(s), fmt(pearson(s, "fcr", "csat"), False), fmt(pearson(s, "fcr", "csat", True), False)))
        for aba in abas:
            s = [r for r in base if r["aba"] == aba and r["v"] >= MIN_VOL and r["key"] != OUTLIER]
            print("  %-22s (V>=100, sem outlier) n=%3d | r=%s | r pond=%s" % (aba[:22], len(s), fmt(pearson(s, "fcr", "csat"), False), fmt(pearson(s, "fcr", "csat", True), False)))

    # benchmarks
    bench = {}
    ref_global = [r for r in rows if r["v"] >= MIN_VOL and r["key"] != OUTLIER]
    for aba in abas:
        ref = [r for r in rows if r["aba"] == aba and r["v"] >= MIN_VOL and r["key"] != OUTLIER]
        if not ref:  # aba sem nenhum motivo com volume mínimo (Investimentos): usa a referência global
            ref = ref_global
        bench[aba] = {
            "fcr50": wquantile(ref, "fcr", 0.5), "fcr75": wquantile(ref, "fcr", 0.75), "fcr90": wquantile(ref, "fcr", 0.9),
            "csat50": wquantile(ref, "csat", 0.5) if any(r["csat"] is not None for r in ref) else None,
            "csat75": wquantile(ref, "csat", 0.75) if any(r["csat"] is not None for r in ref) else None,
            "csat90": wquantile(ref, "csat", 0.9) if any(r["csat"] is not None for r in ref) else None,
            "n_ref": len(ref),
        }
    if sec in ("tudo", "bench"):
        print("\n== BENCHMARKS POR ABA (quantis ponderados por volume, V>=100, sem outlier) ==")
        for aba in abas:
            b = bench[aba]
            print("  %-22s n_ref=%3d | FCR p50=%s p75=%s p90=%s | CSAT p50=%s p75=%s p90=%s" % (
                aba[:22], b["n_ref"], fmt(b["fcr50"]), fmt(b["fcr75"]), fmt(b["fcr90"]), fmt(b["csat50"]), fmt(b["csat75"]), fmt(b["csat90"])))

    def compute(q="75", wr=0.5, ws=0.5, include_outlier=False):
        res = []
        for r in rows:
            if r["key"] == OUTLIER and not include_outlier:
                continue
            b = bench[r["aba"]]
            gf = max(0.0, b["fcr" + q] - r["fcr"]) * r["v"]
            gs = (max(0.0, b["csat" + q] - r["csat"]) * r["v"]) if (r["csat"] is not None and b["csat" + q] is not None) else 0.0
            res.append(dict(r, gf=gf, gs=gs))
        tf = sum(x["gf"] for x in res) or 1.0
        ts = sum(x["gs"] for x in res) or 1.0
        for x in res:
            x["io"] = 100 * (wr * x["gf"] / tf + ws * x["gs"] / ts)
        res.sort(key=lambda x: -x["io"])
        return res, tf, ts

    if sec in ("tudo", "rank"):
        for inc in (False, True):
            res, tf, ts = compute(include_outlier=inc)
            print("\n== RANKING ÍNDICE DE OPORTUNIDADE (P75, 50/50) | outlier incluído=%s | ganho FCR total=%.0f | ganho CSAT total=%.0f ==" % (inc, tf, ts))
            acc = 0
            for i, x in enumerate(res[:30], 1):
                acc += x["io"]
                print("%2d %-20s %-45s V=%6d FCR=%s CSAT=%s | +FCR=%6.0f +CSAT=%6.0f | IO=%5.2f acum=%5.1f" % (
                    i, x["aba"][:20], x["motivo"][:45], x["v"], fmt(x["fcr"]), fmt(x["csat"]), x["gf"], x["gs"], x["io"], acc))
        # por aba
        res, tf, ts = compute()
        print("\n== GANHO CAPTURÁVEL POR ABA (P75, sem outlier) ==")
        for aba in abas:
            s = [x for x in res if x["aba"] == aba]
            v = sum(x["v"] for x in s)
            print("  %-22s +FCR=%7.0f (%.1f p.p. da aba) | +CSAT=%7.0f (%.1f p.p.) | IO=%5.1f" % (
                aba[:22], sum(x["gf"] for x in s), 100 * sum(x["gf"] for x in s) / v, sum(x["gs"] for x in s), 100 * sum(x["gs"] for x in s) / v, sum(x["io"] for x in s)))

    if sec in ("tudo", "sens"):
        print("\n== SENSIBILIDADE (frequência no top 10 em 15 cenários: pesos x benchmark) ==")
        freq = defaultdict(int)
        n = 0
        for q in ("50", "75", "90"):
            for wr in (0.0, 0.25, 0.5, 0.75, 1.0):
                res, _, _ = compute(q=q, wr=wr, ws=1 - wr)
                n += 1
                for x in res[:10]:
                    freq[(x["aba"], x["motivo"])] += 1
        for k, c in sorted(freq.items(), key=lambda t: -t[1]):
            print("  %2d/%d  %-22s %s" % (c, n, k[0][:22], k[1]))

    if sec in ("tudo", "transv"):
        print("\n== VISÃO TRANSVERSAL (mesmo motivo em várias abas) ==")
        g = defaultdict(list)
        for r in rows:
            g[r["key"]].append(r)
        tv = []
        for k, lst in g.items():
            v = sum(r["v"] for r in lst)
            big = [r for r in lst if r["v"] >= MIN_VOL]
            fmin = min((r["fcr"] for r in big), default=None)
            fmax = max((r["fcr"] for r in big), default=None)
            tv.append((v, k, lst, fmin, fmax, len(big)))
        tv.sort(key=lambda t: -t[0])
        print("motivos em >=2 abas:", sum(1 for t in tv if len(t[2]) >= 2), "| volume neles: %.1f%%" % (100 * sum(t[0] for t in tv if len(t[2]) >= 2) / total_v))
        for v, k, lst, fmin, fmax, nb in tv[:40]:
            det = "; ".join("%s:%d@%s/%s" % (r["aba"].replace("BU ", "")[:10], r["v"], fmt(r["fcr"]).strip(), fmt(r["csat"]).strip()) for r in sorted(lst, key=lambda r: -r["v"]))
            print("%7d | %d abas | FCR %s..%s | %-34s | %s" % (v, len(lst), fmt(fmin), fmt(fmax), lst[0]["motivo"][:34], det))


main()
