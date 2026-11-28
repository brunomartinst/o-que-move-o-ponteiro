// Imprime os números-chave usados nos textos do artefato (conferência manual).
// Uso: node scripts/numeros.js
const DADOS = require('../src/dados.js');
const A = require('../src/analise.js');
const base = A.tratar(DADOS);
const calc = A.calcular(base.linhas);
const p = (x, d = 1) => (x === null || x === undefined) ? '-' : (100 * x).toFixed(d) + '%';
const n = x => Math.round(x).toLocaleString('pt-BR');

const tot = A.agregados(base.linhas), sem = A.agregados(base.linhas.filter(l => !l.anomalia));
console.log('TOTAL', n(tot.v), p(tot.fcr), p(tot.csat), '| SEM', n(sem.v), p(sem.fcr), p(sem.csat), '| vCsat sem', n(sem.vCsat));
console.log('ganho total FCR', n(calc.totalGanhoFcr), p(calc.totalGanhoFcr / sem.v), '| CSAT', n(calc.totalGanhoCsat), p(calc.totalGanhoCsat / sem.vCsat));

console.log('\nNATUREZA');
A.porNatureza(base.linhas, calc).forEach(x => console.log(' ', x.codigo, x.nome.padEnd(28), n(x.v).padStart(8), p(x.pct).padStart(6), 'FCR', p(x.fcr), 'CSAT', p(x.csat), 'IO', x.indice.toFixed(1), '|', x.principais.join('; ')));

console.log('\nCAUDA classificada por regra/padrão (top 25 por volume)');
base.linhas.filter(l => l.naturezaOrigem !== 'mapa').sort((a, b) => b.v - a.v).slice(0, 25).forEach(l => console.log(' ', l.natureza, l.naturezaOrigem, l.v, l.aba, '|', l.motivo));
const v = A.soma(base.linhas.filter(l => !l.anomalia), l => l.v);
['mapa', 'regra', 'padrao'].forEach(o => console.log('  origem', o, p(A.soma(base.linhas.filter(l => !l.anomalia && l.naturezaOrigem === o), l => l.v) / v, 2)));

console.log('\nPOR ABA');
A.porAba(base.linhas, calc).forEach(a => console.log(' ', a.aba.padEnd(20), n(a.v).padStart(8), p(a.pctTotal), '| sem', n(a.vSem), p(a.pctSem), '| FCR', p(a.fcr), p(a.fcrSem), '| CSAT', p(a.csat), p(a.csatSem), '| meta', p(a.metaFcr), p(a.metaCsat), '| ganho', n(a.ganhoFcr), n(a.ganhoCsat), '| IO', a.indice.toFixed(1), '| n80', a.n80, '|', a.top.slice(0, 3).map(t => t.motivo).join('; ')));

console.log('\nCENÁRIOS');
[[5, .5], [10, .5], [10, 1], [20, .5], [30, 1], [calc.linhas.length, 1]].forEach(([t, f]) => { const c = A.cenario(base.linhas, calc, t, f); console.log('  top', t, 'x', f, '| +FCR', n(c.ganhoFcr), p(c.fcrAntes), '->', p(c.fcrDepois, 2), '| +CSAT', n(c.ganhoCsat), p(c.csatAntes), '->', p(c.csatDepois, 2), '| IO', c.pctIndice.toFixed(1)); });

console.log('\nCORRELAÇÕES');
A.correlacoes(base.linhas).forEach(c => console.log(' ', c.corte.padEnd(34), 'n', c.n, 'simples', c.simples.toFixed(3), 'ponderada', c.ponderada.toFixed(3)));

console.log('\nTRANSVERSAL (top 14 por índice, em 2+ abas)');
A.transversal(base.linhas, calc).filter(t => t.abas >= 2 && !t.anomalia).sort((a, b) => b.indice - a.indice).slice(0, 14).forEach(t => console.log(' ', t.motivo.padEnd(34), n(t.v).padStart(7), t.abas, 'abas | FCR', p(t.fcrMin), '..', p(t.fcrMax), '| IO', t.indice.toFixed(2), '| +FCR', n(t.ganhoFcr), '+CSAT', n(t.ganhoCsat)));

console.log('\nTOP 15');
const est = A.estabilidade(base.linhas);
calc.linhas.slice(0, 15).forEach(x => console.log(' ', String(x.posicao).padStart(2), x.aba.padEnd(20), x.motivo.padEnd(34), n(x.v).padStart(7), p(x.fcr), p(x.csat), '| +', n(x.ganhoFcr), n(x.ganhoCsat), '| IO', x.indice.toFixed(2), '| estab', est.frequencia[x.id] || 0, '| ', x.natureza));
let acc = 0; const marcos = {};
calc.linhas.forEach((x, i) => { acc += x.indice; if ([10, 15, 20, 30, 50].includes(i + 1)) marcos[i + 1] = acc.toFixed(1); });
console.log('  IO acumulado', marcos, '| linhas com IO>0:', calc.linhas.filter(x => x.indice > 0).length, 'de', calc.linhas.length);

// volume: quantas linhas fazem 80%
const ord = base.linhas.slice().sort((a, b) => b.v - a.v); let a2 = 0, k = 0;
for (const l of ord) { a2 += l.v; k++; if (a2 >= 0.8 * tot.v) break; }
console.log('  linhas para 80% do volume:', k, '| cauda', JSON.stringify(A.caudaLonga(base.linhas).map(c => [c.limite, c.linhas, p(c.pctLinhas), p(c.pctVolume, 2)])));
const anom = base.linhas.filter(l => l.anomalia);
console.log('  anomalia', anom.map(l => [l.aba, l.v, l.fcr, l.csat]), n(A.soma(anom, l => l.v)), p(A.soma(anom, l => l.v) / tot.v));
