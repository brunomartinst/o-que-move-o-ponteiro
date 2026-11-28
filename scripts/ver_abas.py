"""Imprime as abas extraídas (saida/bruto.json) em formato legível.

Uso: python -I scripts/ver_abas.py saida/bruto.json [aba] [inicio] [fim]
"""
import json
import sys

sys.stdout.reconfigure(encoding="utf-8")


def main():
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    alvo = sys.argv[2] if len(sys.argv) > 2 else None
    ini = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    fim = int(sys.argv[4]) if len(sys.argv) > 4 else 10 ** 9
    for sh in data["sheets"]:
        if alvo and alvo.lower() not in sh["name"].lower():
            continue
        rows = {}
        for c in sh["cells"]:
            rows.setdefault(c["row"], {})[c["col"]] = c
        print("\n=== %s (dim %s) ===" % (sh["name"], sh["dimension"]))
        for r in sorted(rows):
            if r < ini or r > fim:
                continue
            parts = []
            for col in sorted(rows[r]):
                c = rows[r][col]
                v = c["v"]
                if isinstance(v, float):
                    v = round(v, 6)
                s = repr(v) if isinstance(v, str) else str(v)
                if c["f"] is not None or c["f_attrs"]:
                    s += "  {f: %s %s}" % (c["f"], c["f_attrs"] if c["f_attrs"] else "")
                if c["t"] not in (None, "s", "n"):
                    s += " [t=%s]" % c["t"]
                parts.append("%s=%s" % (c["ref"], s))
            print(" | ".join(parts))


main()
