"""Análises complementares (exploração): variantes de benchmark, top por BU, famílias de motivos.

Foi aqui que comparei as quatro formas de definir a meta e escolhi o P75 simples por aba.

Uso: python -I scripts/analise2.py saida/linhas.json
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
        fcr = sum(o["atendidas"] * o["resol"] for o in g) / v
        cs = sum(o["atendidas"] * o["csat"] for o in g) / v if all(o["csat"] is not None for o in g) else None
        rows.append({"aba": k[0], "key": k[1], "motivo": g[0]["motivo"].strip(), "v": v, "fcr": fcr, "csat": cs})
    return rows


def quantile(vals, q, weights=None):
    """Quantil; sem pesos usa interpolação linear (tipo 7, igual ao PERCENTIL.INC do Excel)."""
    if not vals:
        return None
    if weights is None:
        xs = sorted(vals)
        pos = q * (len(xs) - 1)
        lo, hi = int(math.floor(pos)), int(math.ceil(pos))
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
    ref_all = [r for r in rows if r["v"] >= MIN_VOL and r["key"] != OUTLIER]
    out = {}
    for aba in abas:
        ref = ref_all if scope == "global" else [r for r in ref_all if r["aba"] == aba]
        if not ref:
            ref = ref_all
        f = [r for r in ref]
        c = [r for r in ref if r["csat"] is not None]
        if not c:
            c = []
        out[aba] = (
            quantile([r["fcr"] for r in f], q, [r["v"] for r in f] if weighted else None),
            quantile([r["csat"] for r in c], q, [r["v"] for r in c] if weighted else None) if c else None,
        )
    return out


def compute(rows, b, wr=0.5, include_outlier=False):
    res = []
    for r in rows:
        if r["key"] == OUTLIER and not include_outlier:
            continue
        tf, ts = b[r["aba"]]
        gf = max(0.0, tf - r["fcr"]) * r["v"]
        gs = max(0.0, ts - r["csat"]) * r["v"] if (r["csat"] is not None and ts is not None) else 0.0
        res.append(dict(r, gf=gf, gs=gs, tf=tf, ts=ts))
    sf = sum(x["gf"] for x in res) or 1.0
    ss = sum(x["gs"] for x in res) or 1.0
    for x in res:
        x["io"] = 100 * (wr * x["gf"] / sf + (1 - wr) * x["gs"] / ss)
    res.sort(key=lambda x: -x["io"])
    return res, sf, ss


def p(x):
    return "  -  " if x is None else "%5.1f" % (100 * x)


def main():
    rows = load(sys.argv[1])
    abas = []
    for r in rows:
        if r["aba"] not in abas:
            abas.append(r["aba"])
    tot = sum(r["v"] for r in rows)
    tot_ex = sum(r["v"] for r in rows if r["key"] != OUTLIER)

    print("== VARIANTES DE BENCHMARK (P75) ==")
    variants = {
        "aba/ponderado": bench(rows, abas, 0.75, True, "aba"),
        "aba/simples": bench(rows, abas, 0.75, False, "aba"),
        "global/ponderado": bench(rows, abas, 0.75, True, "global"),
        "global/simples": bench(rows, abas, 0.75, False, "global"),
    }
    for name, b in variants.items():
        print(" ", name, {a.replace("BU ", "")[:12]: (p(b[a][0]).strip(), p(b[a][1]).strip()) for a in abas})
    tops = {}
    for name, b in variants.items():
        res, sf, ss = compute(rows, b)
        tops[name] = res
        print("\n-- top 15 | %s | ganho FCR=%.0f CSAT=%.0f --" % (name, sf, ss))
        for i, x in enumerate(res[:15], 1):
            print("%2d %-16s %-36s V=%6d FCR=%s CSAT=%s | meta %s/%s | +FCR=%5.0f +CSAT=%5.0f IO=%5.2f" % (
                i, x["aba"][:16], x["motivo"][:36], x["v"], p(x["fcr"]), p(x["csat"]), p(x["tf"]), p(x["ts"]), x["gf"], x["gs"], x["io"]))
        print("   por aba:", {a.replace("BU ", "")[:12]: round(sum(x["io"] for x in res if x["aba"] == a), 1) for a in abas})

    # estabilidade em um conjunto amplo de cenários
    print("\n== ESTABILIDADE DO TOP 10 (4 benchmarks x 3 quantis x 5 pesos = 60 cenários) ==")
    freq, n = defaultdict(int), 0
    for scope in ("aba", "global"):
        for weighted in (True, False):
            for q in (0.5, 0.75, 0.9):
                b = bench(rows, abas, q, weighted, scope)
                for wr in (0.0, 0.25, 0.5, 0.75, 1.0):
                    res, _, _ = compute(rows, b, wr)
                    n += 1
                    for x in res[:10]:
                        freq[(x["aba"], x["motivo"])] += 1
    for k, c in sorted(freq.items(), key=lambda t: -t[1])[:22]:
        print("  %2d/%d (%3.0f%%)  %-20s %s" % (c, n, 100 * c / n, k[0][:20], k[1]))

    b = variants["aba/simples"]
    res, sf, ss = compute(rows, b)
    print("\n== TOP 4 POR ABA (aba/simples P75) ==")
    for aba in abas:
        s = [x for x in res if x["aba"] == aba]
        v = sum(x["v"] for x in s)
        print("%s | V=%d | meta FCR=%s CSAT=%s | +FCR=%.0f (%.1f pp) +CSAT=%.0f (%.1f pp) | IO aba=%.1f | %%vol ex-outlier=%.1f" % (
            aba, v, p(b[aba][0]), p(b[aba][1]), sum(x["gf"] for x in s), 100 * sum(x["gf"] for x in s) / v,
            sum(x["gs"] for x in s), 100 * sum(x["gs"] for x in s) / v, sum(x["io"] for x in s), 100 * v / tot_ex))
        for x in s[:4]:
            print("     %-40s V=%6d FCR=%s CSAT=%s +FCR=%5.0f +CSAT=%5.0f IO=%5.2f" % (x["motivo"][:40], x["v"], p(x["fcr"]), p(x["csat"]), x["gf"], x["gs"], x["io"]))

    # concentração do índice
    acc = 0
    marks = {}
    for i, x in enumerate(res, 1):
        acc += x["io"]
        for m in (10, 20, 30, 50):
            if i == m:
                marks[m] = round(acc, 1)
    print("\nconcentração do IO (aba/simples): top10/20/30/50 =", marks, "| linhas com IO>0:", sum(1 for x in res if x["io"] > 0))

    # famílias
    fam = {
        "Meu contrato (informação/documento)": ["copia de contrato", "parcelas pagas", "demonstrativo evolucao de divida", "antecipacao de parcelas",
                                                 "valor a receber", "comprovante de quitacao", "baixa de pagamento", "valores debitados", "valores liberados",
                                                 "informe de rendimentos", "extrato"],
        "Contratação de crédito (pós-solicitação)": ["proposta em andamento", "pendencia na contratacao", "duvidas contratacao", "assinatura digital",
                                                      "assinatura digital 20%", "reprovacao analise", "reprovacao", "cancelamento de originacao",
                                                      "erro simulacao - originacao", "duvida documentacao proposta", "duvida valor liberado",
                                                      "pendencia de documentos", "duvidas digitacao da proposta", "originacao"],
        "Bloqueios (Conta Digital)": ["conta bloqueada", "bloqueio de saldo", "saldo reservado", "bloqueio", "bloqueio cautelar", "acao bloqueio temporario",
                                       "transferencia de saldo (conta encerrada/bloqueada)", "liberar transacoes", "liberacao/bloqueio para ajustes na conta"],
        "Golpe e fraude": ["vitima de golpe - pix/med", "vitima de golpe - boleto/ted", "vitima de golpe - boleto", "vitima de golpe - ted",
                           "desconhece transacoes", "transacao nao autorizada", "transacao nao autorizada - sms", "contestacao de compras",
                           "contestacao de compras credito", "contestacao de emprestimo", "desconhece contratacao", "desconhece abertura de conta"],
    }
    print("\n== FAMÍLIAS (classificação por natureza do pedido) ==")
    for name, keys in fam.items():
        s = [r for r in rows if r["key"] in keys and (name != "Bloqueios (Conta Digital)" or r["aba"] == "BU Conta Digital")]
        v = sum(r["v"] for r in s)
        gf = sum(x["gf"] for x in res if (x["aba"], x["key"]) in {(r["aba"], r["key"]) for r in s})
        gs = sum(x["gs"] for x in res if (x["aba"], x["key"]) in {(r["aba"], r["key"]) for r in s})
        io = sum(x["io"] for x in res if (x["aba"], x["key"]) in {(r["aba"], r["key"]) for r in s})
        print("%-42s V=%7d (%.1f%% total, %.1f%% ex-outlier) FCR=%s CSAT=%s | +FCR=%.0f +CSAT=%.0f IO=%.1f | linhas=%d" % (
            name, v, 100 * v / tot, 100 * v / tot_ex, p(wavg(s, "fcr")), p(wavg(s, "csat")), gf, gs, io, len(s)))
        bykey = defaultdict(int)
        for r in s:
            bykey[r["motivo"]] += r["v"]
        print("     ", sorted(bykey.items(), key=lambda t: -t[1])[:14])

    # cenários "mostrar a conta"
    print("\n== CENÁRIOS ==")
    ex = [r for r in rows if r["key"] != OUTLIER]
    fcr0, cs0 = wavg(ex, "fcr"), wavg(ex, "csat")
    vcs = sum(r["v"] for r in ex if r["csat"] is not None)
    for topn in (5, 10, 20, 30):
        for frac in (0.5, 1.0):
            gf = sum(x["gf"] for x in res[:topn]) * frac
            gs = sum(x["gs"] for x in res[:topn]) * frac
            print("  top %2d, captura %3.0f%% do gap: +%.0f resolvidos (FCR ex-outlier %.1f%% -> %.1f%%), +%.0f satisfeitos (CSAT %.1f%% -> %.1f%%)" % (
                topn, 100 * frac, gf, 100 * fcr0, 100 * (fcr0 + gf / tot_ex), gs, 100 * cs0, 100 * (cs0 + gs / vcs)))
    # erro-padrão dos top 10
    print("\n== SINAL/RUÍDO dos top 10 (gap de FCR em erros-padrão; n = contatos atendidos) ==")
    for x in res[:10]:
        se = math.sqrt(max(x["fcr"] * (1 - x["fcr"]), 1e-9) / x["v"])
        print("  %-18s %-30s gapFCR=%5.1f pp | EP=%4.2f pp | gap/EP=%5.1f" % (x["aba"][:18], x["motivo"][:30], 100 * (x["tf"] - x["fcr"]), 100 * se, (x["tf"] - x["fcr"]) / se))


main()
