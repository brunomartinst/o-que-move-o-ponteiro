// Testes da análise: compara a implementação JavaScript (usada no artefato) com a referência em Python.
// Rodar: node --test testes/
const test = require('node:test');
const assert = require('node:assert/strict');
const DADOS = require('../src/dados.js');
const A = require('../src/analise.js');
const REF = require('./referencia.json');

const perto = (a, b, tol = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= tol, msg + ' esperado ' + b + ', obtido ' + a);
const base = A.tratar(DADOS);
const calc = A.calcular(base.linhas);

test('tratamento: contagens e duplicados', () => {
  assert.equal(base.linhasBrutas, REF.linhas_brutas);
  assert.equal(base.linhas.length, REF.linhas_tratadas);
  assert.equal(new Set(base.linhas.map(l => l.chave)).size, REF.motivos_distintos);
  assert.equal(base.duplicados.length, 3);
});

test('agregados com e sem a anomalia', () => {
  const t = A.agregados(base.linhas), s = A.agregados(base.linhas.filter(l => !l.anomalia));
  assert.equal(t.v, REF.total.v);
  perto(t.fcr, REF.total.fcr); perto(t.csat, REF.total.csat);
  assert.equal(s.v, REF.total_sem_anomalia.v);
  perto(s.fcr, REF.total_sem_anomalia.fcr); perto(s.csat, REF.total_sem_anomalia.csat);
});

test('metas P75 por aba', () => {
  for (const [aba, r] of Object.entries(REF.abas)) {
    perto(calc.metas[aba].fcr, r.meta_fcr, 1e-12, aba + ' meta fcr');
    if (r.meta_csat === null) assert.equal(calc.metas[aba].csat, null); else perto(calc.metas[aba].csat, r.meta_csat, 1e-12, aba + ' meta csat');
  }
});

test('ranking do índice de oportunidade (top 40) idêntico ao Python', () => {
  perto(calc.totalGanhoFcr, REF.ganho_fcr_total, 1e-6);
  perto(calc.totalGanhoCsat, REF.ganho_csat_total, 1e-6);
  REF.ranking.forEach((r, i) => {
    const x = calc.linhas[i];
    assert.equal(x.aba + '|' + x.chave, r.aba + '|' + r.key, 'posição ' + (i + 1));
    perto(x.ganhoFcr, r.gf, 1e-6); perto(x.ganhoCsat, r.gs, 1e-6); perto(x.indice, r.io, 1e-9);
  });
  perto(calc.linhas.reduce((s, x) => s + x.indice, 0), 100, 1e-9, 'índice soma 100');
});

test('estabilidade em 60 cenários', () => {
  const e = A.estabilidade(base.linhas);
  assert.equal(e.cenarios, REF.estabilidade.cenarios);
  const porNome = {};
  base.linhas.forEach(l => { if (e.frequencia[l.id]) porNome[l.aba + '|' + l.chave] = e.frequencia[l.id]; });
  assert.deepEqual(porNome, REF.estabilidade.frequencia);
});

test('correlações', () => {
  const c = A.correlacoes(base.linhas);
  perto(c[0].simples, REF.correlacao.todas_simples, 1e-9); perto(c[0].ponderada, REF.correlacao.todas_ponderada, 1e-9);
  perto(c[3].simples, REF.correlacao.v100_sem_simples, 1e-9); perto(c[3].ponderada, REF.correlacao.v100_sem_ponderada, 1e-9);
});

test('natureza da demanda: cobertura do mapa explícito', () => {
  const sem = base.linhas.filter(l => !l.anomalia);
  const v = A.soma(sem, l => l.v);
  const mapa = A.soma(sem.filter(l => l.naturezaOrigem === 'mapa'), l => l.v) / v;
  const out = A.soma(sem.filter(l => l.natureza === 'OUT'), l => l.v) / v;
  assert.ok(mapa > 0.97, 'mapa explícito cobre ' + (100 * mapa).toFixed(1) + '% do volume');
  assert.ok(out < 0.02, 'não classificado = ' + (100 * out).toFixed(2) + '%');
});

test('ferramenta consultar: filtros, ordenação e avisos', () => {
  const r = A.consultar(base.linhas, calc, { abas: ['BU Conta Digital'], ordenar_por: 'indice', limite: 3 });
  assert.deepEqual(r.itens.map(i => i.motivo), ['Conta Bloqueada', 'Erro App', 'Pix']);
  const pix = A.consultar(base.linhas, calc, { busca: 'pix', abas: ['BU Conta Digital'], ordenar_por: 'volume' });
  assert.equal(pix.itens[0].motivo, 'Pix'); perto(pix.itens[0].fcr, 0.5754, 1e-9); perto(pix.itens[0].csat, 0.8773, 1e-9);
  const nada = A.consultar(base.linhas, calc, { busca: 'cartao clonado no exterior' });
  assert.equal(nada.itens.length, 0); assert.ok(nada.avisos.some(a => /Nenhuma linha/.test(a)));
  const cm = A.consultar(base.linhas, calc, { abas: ['Cartões Múltiplos'], limite: 2 });
  assert.ok(cm.avisos.some(a => /não tem coluna de CSAT/.test(a))); assert.equal(cm.itens[0].csat, null);
  const anom = A.consultar(base.linhas, calc, { busca: 'solicitação de empréstimo' });
  assert.equal(anom.itens.length, 3); assert.ok(anom.avisos.some(a => /não confiáveis/.test(a)));
  const transv = A.consultar(base.linhas, calc, { busca: 'copia de contrato', agrupar_por: 'motivo' });
  assert.equal(transv.itens[0].por_aba.length, 5); assert.equal(transv.itens[0].atendidas, 34548);
  const pior = A.consultar(base.linhas, calc, { ordenar_por: 'csat', ordem: 'asc', limite: 5 });
  assert.ok(pior.avisos.some(a => /menos de 100 contatos/.test(a)));
});

test('ferramenta simular: a conta fecha', () => {
  const s = A.simular(base.linhas, calc, [{ aba: 'BU Conta Digital', motivo: 'Conta Bloqueada', fcr_alvo: 0.74 }]);
  const l = base.linhas.find(x => x.aba === 'BU Conta Digital' && x.chave === 'conta bloqueada');
  perto(s.itens[0].contatos_a_mais_resolvidos, (0.74 - l.fcr) * l.v, 1e-9);
  perto(s.itens[0].impacto_fcr_da_aba_pp, 100 * (0.74 - l.fcr) * l.v / 109894, 1e-9);
  const meta = A.simular(base.linhas, calc, [{ aba: 'BU Crédito Pessoal', motivo: 'Cópia de Contrato' }]);
  perto(meta.itens[0].contatos_a_mais_resolvidos, calc.linhas[0].ganhoFcr, 1e-9);
  perto(meta.itens[0].clientes_a_mais_satisfeitos, calc.linhas[0].ganhoCsat, 1e-9);
  const erro = A.simular(base.linhas, calc, [{ aba: 'BU Seguros', motivo: 'Motivo que não existe' }]);
  assert.equal(erro.itens.length, 0); assert.equal(erro.erros.length, 1);
});
