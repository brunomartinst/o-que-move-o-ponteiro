"""Leitor de .xlsx usando apenas a biblioteca padrão (zipfile + xml).

Uso: python -I scripts/ler_xlsx.py <arquivo.xlsx> <saida.json>

Extrai, para cada aba, todas as células com: referência, valor em cache,
fórmula (quando houver) e tipo. Não executa nada do arquivo.
"""
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = {
    "m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "pr": "http://schemas.openxmlformats.org/package/2006/relationships",
}


def col_to_idx(col):
    n = 0
    for ch in col:
        n = n * 26 + (ord(ch) - 64)
    return n


def main(path, out):
    z = zipfile.ZipFile(path)
    names = z.namelist()

    shared = []
    if "xl/sharedStrings.xml" in names:
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in root.findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))

    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    rid_to_target = {r.get("Id"): r.get("Target") for r in rels.findall("pr:Relationship", NS)}

    sheets = []
    for s in wb.find("m:sheets", NS).findall("m:sheet", NS):
        rid = s.get("{%s}id" % NS["r"])
        target = rid_to_target[rid]
        target = target.lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target
        sheets.append({"name": s.get("name"), "state": s.get("state", "visible"), "path": target})

    result = {"files": names, "sheets": []}
    for s in sheets:
        root = ET.fromstring(z.read(s["path"]))
        dim = root.find("m:dimension", NS)
        cells = []
        for row in root.iter("{%s}row" % NS["m"]):
            for c in row.findall("m:c", NS):
                ref = c.get("r")
                t = c.get("t")
                f = c.find("m:f", NS)
                v = c.find("m:v", NS)
                is_ = c.find("m:is", NS)
                val = None
                if t == "s" and v is not None:
                    val = shared[int(v.text)]
                elif t == "inlineStr" and is_ is not None:
                    val = "".join(x.text or "" for x in is_.iter("{%s}t" % NS["m"]))
                elif v is not None:
                    txt = v.text
                    if t in ("str", "e", "b"):
                        val = txt
                    else:
                        try:
                            val = float(txt)
                            if val.is_integer() and "." not in txt and "E" not in txt.upper():
                                val = int(txt)
                        except (TypeError, ValueError):
                            val = txt
                m = re.match(r"([A-Z]+)(\d+)", ref)
                cells.append({
                    "ref": ref,
                    "col": col_to_idx(m.group(1)),
                    "row": int(m.group(2)),
                    "t": t,
                    "s": c.get("s"),
                    "v": val,
                    "f": (f.text if f is not None else None),
                    "f_attrs": (dict(f.attrib) if f is not None else None),
                })
        merged = [mc.get("ref") for mc in root.iter("{%s}mergeCell" % NS["m"])]
        result["sheets"].append({
            "name": s["name"],
            "state": s["state"],
            "dimension": dim.get("ref") if dim is not None else None,
            "merged": merged,
            "cells": cells,
        })

    with open(out, "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, indent=1)

    # resumo no terminal
    print("ARQUIVOS NO ZIP:", len(names))
    for n in names:
        print("  ", n)
    for sh in result["sheets"]:
        rows = {}
        for c in sh["cells"]:
            rows.setdefault(c["row"], []).append(c)
        nform = sum(1 for c in sh["cells"] if c["f"] is not None or c["f_attrs"] is not None)
        print("\n=== ABA: %r | estado=%s | dim=%s | linhas=%d | celulas=%d | formulas=%d | mescladas=%s" % (
            sh["name"], sh["state"], sh["dimension"], len(rows), len(sh["cells"]), nform, sh["merged"]))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
