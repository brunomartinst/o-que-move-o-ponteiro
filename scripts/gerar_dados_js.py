"""Gera src/dados.js a partir de saida/linhas.json (linhas brutas da planilha, sem tratamento).

Uso: python -I scripts/gerar_dados_js.py saida/linhas.json src/dados.js
Formato de cada linha: [indice_da_aba, linha_na_planilha, motivo, atendidas, resolucao, csat|null]
"""
import json
import sys

raw = json.load(open(sys.argv[1], encoding="utf-8"))
abas = []
for o in raw:
    if o["aba"] not in abas:
        abas.append(o["aba"])
linhas = [[abas.index(o["aba"]), o["linha"], o["motivo"], o["atendidas"], o["resol"], o["csat"]] for o in raw]
with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as fh:
    fh.write("/* dados.js: GERADO por scripts/gerar_dados_js.py a partir de dados/Base_de_dados_SINTETICA.xlsx.\n")
    fh.write("   Linhas brutas, exatamente como na planilha (sem tratamento). Base 100% sintética. */\n")
    fh.write("(function (root) {\n  'use strict';\n  var DADOS = {\n")
    fh.write("    arquivo: 'Base_de_dados_SINTETICA.xlsx',\n")
    fh.write("    abas: " + json.dumps(abas, ensure_ascii=False) + ",\n")
    fh.write("    // [aba, linha, motivo, atendidas, resolucao, csat]\n    linhas: [\n")
    for i, l in enumerate(linhas):
        fh.write("      " + json.dumps(l, ensure_ascii=False, separators=(",", ":")) + ("," if i < len(linhas) - 1 else "") + "\n")
    fh.write("    ]\n  };\n")
    fh.write("  if (typeof module !== 'undefined' && module.exports) module.exports = DADOS; else root.DADOS = DADOS;\n")
    fh.write("})(typeof self !== 'undefined' ? self : this);\n")
print("abas:", abas)
print("linhas:", len(linhas))
