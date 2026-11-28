"""Consolida as 8 abas de negócio em uma tabela única (linha a linha, sem tratar).

Uso: python -I scripts/consolidar.py saida/bruto.json saida/linhas.json [--print]

Saída: lista de {aba, linha, motivo, atendidas, resol, csat}
(csat = None quando a aba não tem a coluna Receptivo_CSAT).
"""
import json
import sys

sys.stdout.reconfigure(encoding="utf-8")


def main():
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    out = []
    for sh in data["sheets"]:
        if sh["name"].upper().startswith("LEIA"):
            continue
        rows = {}
        for c in sh["cells"]:
            rows.setdefault(c["row"], {})[c["col"]] = c
        header = {col: (c["v"] or "").strip() for col, c in rows[1].items()}
        inv = {v: k for k, v in header.items()}
        c_mot, c_at, c_res = inv["Motivo_original"], inv["Atendidas"], inv["Resolut."]
        c_csat = inv.get("Receptivo_CSAT")
        for r in sorted(rows):
            if r == 1:
                continue
            row = rows[r]
            out.append({
                "aba": sh["name"],
                "linha": r,
                "motivo": row[c_mot]["v"],
                "atendidas": row[c_at]["v"],
                "resol": row[c_res]["v"],
                "csat": (row[c_csat]["v"] if c_csat and c_csat in row else None),
            })
    json.dump(out, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("linhas:", len(out))
    if "--print" in sys.argv:
        abas = []
        for o in out:
            if o["aba"] not in abas:
                abas.append(o["aba"])
        for aba in abas:
            linhas = [o for o in out if o["aba"] == aba]
            tot = sum(o["atendidas"] for o in linhas)
            print("\n### %s | motivos=%d | atendidas=%d" % (aba, len(linhas), tot))
            for o in sorted(linhas, key=lambda x: -x["atendidas"]):
                cs = "-" if o["csat"] is None else "%.3f" % o["csat"]
                print("%6d | %5.1f%% | res %.3f | csat %s | %s" % (
                    o["atendidas"], 100.0 * o["atendidas"] / tot, o["resol"], cs, o["motivo"]))


main()
