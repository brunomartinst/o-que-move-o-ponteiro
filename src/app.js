/* app.js: liga a análise à página. Preenche os números do texto, desenha tabelas, gráficos e fluxos,
   cuida da navegação entre etapas e inicia o assistente.
   Regra: nenhum número da análise é digitado no HTML. Tudo vem de `Analise` (via `Conhecimento.montar`). */
(function (root) {
  'use strict';
  var A = root.Analise, F = root.Fmt, G = root.Graficos, el = root.Dom.el, limpar = root.Dom.limpar;
  var CONFIG = root.CONFIG || { autor: '', servidor: '', links: {} };
  var LINKS = CONFIG.links || {};

  var K = root.Conhecimento.montar(root.DADOS), ctx = K.ctx, base = ctx.base, calc = ctx.calc;
  var linhas = base.linhas, semAnom = linhas.filter(function (l) { return !l.anomalia; }), anom = linhas.filter(function (l) { return l.anomalia; });
  var tot = A.agregados(linhas), sem = A.agregados(semAnom), est = ctx.estabilidade;
  var porId = {}; calc.linhas.forEach(function (x) { porId[x.id] = x; });
  var $ = function (id) { var e = document.getElementById(id); if (!e) console.error('Elemento ausente: #' + id); return e; };
  var corpo = function (id) { return $(id).querySelector('.corpo'); };
  var achar = function (aba, motivo) { return calc.linhas.filter(function (x) { return x.aba === aba && x.chave === A.normalizar(motivo); })[0]; };
  var transv = function (motivo) { return ctx.transversal.filter(function (t) { return t.chave === A.normalizar(motivo); })[0]; };
  var aba = function (nome) { return ctx.porAba.filter(function (a) { return a.aba === nome; })[0]; };
  var nat = function (cod) { return ctx.porNatureza.filter(function (n) { return n.codigo === cod; })[0]; };
  var somaIndice = function (n) { return A.soma(calc.linhas.slice(0, n), function (x) { return x.indice; }); };
  var estab = function (l) { return est.frequencia[l.id] || 0; };

  // ------------------------------------------------------------------ números do texto
  var ex = calc.linhas[0], copia = transv('Cópia de Contrato'), vd = transv('Valores debitados');
  var bloq = achar('BU Conta Digital', 'Conta Bloqueada'), erroApp = achar('BU Conta Digital', 'Erro App'), pix = achar('BU Conta Digital', 'Pix');
  var segCanc = achar('BU Seguros', 'Cancelamento de Seguro'), cd = aba('BU Conta Digital'), seg = aba('BU Seguros'), cm = aba('Cartões Múltiplos'), inv = aba('BU Investimentos');
  var credito = ['BU Consignado', 'BU Crédito Pessoal', 'BU Crédito Folha'].map(aba);
  var grandes = semAnom.filter(function (l) { return l.v >= 1000; });
  var maiorFcr = grandes.slice().sort(function (a, b) { return b.fcr - a.fcr; })[0];
  var menorCsat = grandes.filter(function (l) { return l.csat !== null; }).sort(function (a, b) { return a.csat - b.csat; })[0];
  var cauda = A.caudaLonga(linhas)[2], cor = ctx.correlacoes, repetidos = ctx.transversal.filter(function (t) { return t.abas >= 2 && !t.anomalia; });
  var topVolume = semAnom.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, 10), topIndice = calc.linhas.slice(0, 10);
  var emComum = topVolume.filter(function (l) { return topIndice.some(function (x) { return x.id === l.id; }); });
  var nInf = nat('INF'), nTrn = nat('TRN'), nFal = nat('FAL');
  var listaCenarios = root.Cenarios.lista(ctx);
  var vAnom = A.soma(anom, function (l) { return l.v; });
  // o que aconteceria com o ranking se "Solicitação de Empréstimo" entrasse (explica por que ficou de fora)
  var calcComAnom = A.calcular(linhas, { incluirAnomalia: true });
  var indiceAnom = A.soma(calcComAnom.linhas.filter(function (x) { return x.anomalia; }), function (x) { return x.indice; });
  var parcelasPagas = achar('BU Crédito Folha', 'Parcelas Pagas');
  var csatsAnom = anom.map(function (l) { return l.csat; }), csatAnomMin = Math.min.apply(null, csatsAnom), csatAnomMax = Math.max.apply(null, csatsAnom);
  var linhasCredito = linhas.filter(function (l) { return credito.some(function (a) { return a.aba === l.aba; }); });
  var credCom = A.agregados(linhasCredito), credSem = A.agregados(linhasCredito.filter(function (l) { return !l.anomalia; }));
  var cen10 = A.cenario(linhas, calc, 10, 0.5);
  // quem fica em 1º e no top 3 nas mesmas 60 combinações da estabilidade (o 1º lugar muda conforme a meta)
  var est1 = A.estabilidade(linhas, 1), est3 = A.estabilidade(linhas, 3);
  var outrosPrimeiros = Object.keys(est1.frequencia).filter(function (id) { return String(id) !== String(ex.id) && porId[id]; })
    .sort(function (a, b) { return est1.frequencia[b] - est1.frequencia[a]; })
    .map(function (id) { return porId[id].motivo + ' (' + est1.frequencia[id] + ')'; });

  var V = {
    'autor': CONFIG.autor, 'abas.n': String(base.abas.length),
    'tot.v': F.int(tot.v), 'tot.fcr': F.pct(tot.fcr), 'tot.csat': F.pct(tot.csat),
    'sem.v': F.int(sem.v), 'sem.fcr': F.pct(sem.fcr), 'sem.csat': F.pct(sem.csat),
    'linhas.brutas': F.int(base.linhasBrutas), 'linhas.tratadas': F.int(linhas.length),
    'anom.v': F.int(vAnom), 'anom.pct': F.pct(vAnom / tot.v, 0),
    'anom.fcrDelta': F.dec(100 * Math.abs(tot.fcr - sem.fcr), 0) + ' p.p.', 'anom.csatDelta': F.dec(100 * Math.abs(tot.csat - sem.csat), 0) + ' p.p.',
    'ref.fcrMax': F.pct(maiorFcr.fcr) + ' (' + maiorFcr.motivo + ', ' + F.abaCurta(maiorFcr.aba) + ')',
    'ref.csatMin': F.pct(menorCsat.csat) + ' (' + menorCsat.motivo + ', ' + F.abaCurta(menorCsat.aba) + ')',
    'inv.v': F.int(inv.v), 'calc.n': F.int(calc.linhas.length),
    'top10.pct': F.dec(somaIndice(10), 1) + '%', 'top30.pct': F.dec(somaIndice(30), 1) + '%',
    'top10.cd': String(topIndice.filter(function (x) { return x.aba === 'BU Conta Digital'; }).length),
    'anomRank.pct': F.dec(indiceAnom, 0) + '%',
    'anom.csatFaixa': 'entre ' + F.pct(csatAnomMin, csatAnomMin === 0 ? 0 : 1) + ' e ' + F.pct(csatAnomMax),
    'anom.naoSat': F.int(A.soma(anom, function (l) { return l.v * (1 - l.csat); })),
    'cred.csatCom': F.pct(credCom.csat, 0), 'cred.csatSem': F.pct(credSem.csat, 0),
    'cen10.fcr': F.pp(cen10.fcrDepois - cen10.fcrAntes), 'cen10.csat': F.pp(cen10.csatDepois - cen10.csatAntes),
    'pp.v': F.int(parcelasPagas.v), 'pp.fcr': F.pct(parcelasPagas.fcr), 'pp.csat': F.pct(parcelasPagas.csat),
    'cd.pctSem': F.pct(cd.pctSem, 0), 'cd.indice': F.dec(cd.indice, 0) + '%',
    'credito.pctSem': F.pct(A.soma(credito, function (a) { return a.pctSem; }), 0), 'credito.indice': F.dec(A.soma(credito, function (a) { return a.indice; }), 0) + '%',
    'seg.cancPct': F.pct(segCanc.v / seg.v, 0), 'seg.csat': F.pct(segCanc.csat),
    'est.cenarios': String(est.cenarios), 'est.copia': String(estab(ex)),
    'est.copiaPrimeiro': String(est1.frequencia[ex.id] || 0), 'est.copiaTop3': String(est3.frequencia[ex.id] || 0),
    'est.outrosPrimeiros': outrosPrimeiros.length > 1 ? outrosPrimeiros.slice(0, -1).join(', ') + ' ou ' + outrosPrimeiros[outrosPrimeiros.length - 1] : (outrosPrimeiros[0] || 'nenhuma outra linha'),
    'sobreposicao.n': String(emComum.length),
    'transv.n': F.int(repetidos.length), 'transv.pct': F.pct(A.soma(repetidos, function (t) { return t.v; }) / sem.v, 0),
    'copia.v': F.int(copia.v), 'copia.abas': String(copia.abas), 'copia.outrasAbas': String(copia.abas - 1), 'copia.indice': F.dec(copia.indice, 1) + '%', 'copia.fcrMin': F.pct(copia.fcrMin), 'copia.fcrMax': F.pct(copia.fcrMax),
    'nat.autoPct': F.pct(nInf.pct + nTrn.pct, 0), 'nat.inf.v': F.int(nInf.v), 'nat.infOutros.v': F.int(nInf.v - copia.v),
    'nat.fal.pct': F.pct(nFal.pct, 0), 'nat.fal.indice': F.dec(nFal.indice, 0) + '%', 'nat.fal.fcr': F.pct(nFal.fcr), 'nat.fal.csat': F.pct(nFal.csat),
    'nat.falSemPix.pct': F.pct(nFal.pct - pix.v / sem.v, 0), 'nat.falSemPix.indice': F.dec(nFal.indice - pix.indice, 0) + '%',
    'vd.abas': String(vd.abas), 'piloto.pp': F.dec(100 * (ex.metaFcr - ex.fcr) / 2, 0),
    'cor.todasPond': F.dec(cor[0].ponderada, 2), 'cor.semSimples': F.dec(cor[3].simples, 2), 'cor.r2': F.pct(cor[3].simples * cor[3].simples, 0),
    'cor.semPond': F.dec(cor[3].ponderada, 2), 'cor.r2pond': F.pct(cor[3].ponderada * cor[3].ponderada, 0),
    'pix.v': F.int(pix.v), 'pix.fcr': F.pct(pix.fcr), 'pix.csat': F.pct(pix.csat),
    'bloq.fcr': F.pct(bloq.fcr), 'bloq.csat': F.pct(bloq.csat),
    'erroapp.v': F.int(erroApp.v), 'erroapp.fcr': F.pct(erroApp.fcr), 'erroapp.csat': F.pct(erroApp.csat),
    'vd.v': F.int(vd.v), 'vd.fcrMin': F.pct(vd.fcrMin), 'vd.fcrMax': F.pct(vd.fcrMax),
    'ex.v': F.int(ex.v), 'ex.fcr': F.pct(ex.fcr), 'ex.metaFcr': F.pct(ex.metaFcr), 'ex.indice': F.dec(ex.indice, 2) + '%',
    'k.caracteres': F.int(K.estatisticas.caracteres),
    // tokens do prompt com as funções, lidos do cache numa pergunta de uma chamada só da execução registrada
    'k.tokensReais': (function () {
      var it = root.RESULTADOS && root.RESULTADOS.itens ? root.RESULTADOS.itens.filter(function (x) { return x.uso && x.uso.requisicoes === 1 && x.uso.cacheLeitura > 0; })[0] : null;
      return it ? F.int(it.uso.cacheLeitura) + ' tokens' : 'um total ainda não medido de tokens';
    })(),
    'cen.n': String(listaCenarios.length), 'cen.verif': String(A.soma(listaCenarios, function (c) { return c.verificacoes.length; }))
  };
  function preencher() {
    [].forEach.call(document.querySelectorAll('[data-v]'), function (n) {
      var k = n.getAttribute('data-v');
      if (V[k] === undefined) { console.error('Número sem definição: ' + k); n.textContent = '?'; } else n.textContent = V[k];
    });
  }

  var titulo = function (t, sub) { return [t, sub ? el('span', { class: 'sub', text: sub }) : null]; };
  var eixoPct = function (min, max, div, cada) { return function () { return G.eixo(min, max, div, function (v) { return F.pct(v, 0); }, cada); }; };
  function texto(colunas, dados, classe) { return G.tabela(colunas.map(function (c) { return { titulo: c[0], celula: c[1], classe: c[2] }; }), dados, { classe: 'texto ' + (classe || '') }); }

  // ------------------------------------------------------------------ navegação: uma etapa por vez
  var VISTAS = [['resumo', 'Resumo'], ['etapa-1', '1. Diagnóstico'], ['etapa-2', '2. AS IS × TO BE'], ['etapa-3', '3. Assistente'], ['etapa-4', '4. API ao vivo'], ['etapa-5', '5. Entrega']];
  function ativarAba(idPainel) {
    var painel = document.getElementById(idPainel);
    if (!painel) return;
    var grupo = painel.parentNode;
    [].forEach.call(grupo.children, function (f) {
      if (f.classList.contains('aba-painel')) f.hidden = f !== painel;
      if (f.classList.contains('abas-lista')) [].forEach.call(f.children, function (b) {
        var sel = b.getAttribute('data-aba') === idPainel;
        b.setAttribute('aria-selected', sel ? 'true' : 'false'); b.tabIndex = sel ? 0 : -1;
      });
    });
    G.redesenhar();
  }
  function ativarVista(id) {
    VISTAS.forEach(function (v) { $(v[0]).hidden = v[0] !== id; });
    [].forEach.call(document.querySelectorAll('.etapas-nav a'), function (a) {
      var atual = a.getAttribute('data-vista') === id;
      a.classList.toggle('ativa', atual);
      if (atual) { a.setAttribute('aria-current', 'page'); if (a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else a.removeAttribute('aria-current');
    });
    var i = VISTAS.map(function (v) { return v[0]; }).indexOf(id), nav = limpar($('passos'));
    var passo = function (v, rotulo) { return v ? el('a', { href: '#' + v[0] }, [el('small', { text: rotulo }), v[1]]) : el('span', { class: 'vazio' }); };
    nav.appendChild(passo(VISTAS[i - 1], 'Anterior')); nav.appendChild(passo(VISTAS[i + 1], 'Próxima'));
    G.redesenhar();
  }
  function aplicarEndereco() {
    var h = decodeURIComponent(location.hash.slice(1)), alvo = h ? document.getElementById(h) : null;
    var vista = alvo && alvo.closest ? alvo.closest('.vista') : null;
    if (!vista) { ativarVista('resumo'); root.scrollTo(0, 0); return; }
    ativarVista(vista.id);
    var painel = alvo.closest('.aba-painel');
    if (painel) ativarAba(painel.id);
    if (alvo === vista) root.scrollTo(0, 0); else alvo.scrollIntoView({ block: 'start' });
  }
  function navegacao() {
    [].forEach.call(document.querySelectorAll('.abas-lista'), function (lista) {
      var botoes = [].slice.call(lista.children);
      botoes.forEach(function (b, i) {
        b.setAttribute('aria-controls', b.getAttribute('data-aba'));
        b.addEventListener('click', function () { ativarAba(b.getAttribute('data-aba')); });
        b.addEventListener('keydown', function (e) {
          var d = e.key === 'ArrowRight' ? 1 : (e.key === 'ArrowLeft' ? -1 : 0);
          if (!d) return;
          var prox = botoes[(i + d + botoes.length) % botoes.length];
          ativarAba(prox.getAttribute('data-aba')); prox.focus();
        });
      });
      ativarAba(botoes[0].getAttribute('data-aba'));
    });
    root.addEventListener('hashchange', aplicarEndereco);
    aplicarEndereco();
  }

  // ------------------------------------------------------------------ resumo
  function resumo() {
    // links da entrega logo na capa: quem recebe só o endereço da página acha o repositório e o Kanban sem procurar
    var links = $('links-capa'), itens = [];
    if (location.protocol === 'file:' && LINKS.pagina) itens.push(['Versão online', LINKS.pagina]);
    if (LINKS.repositorio) itens.push(['Repositório e README', LINKS.repositorio]);
    if (LINKS.kanban) itens.push(['Kanban do projeto', LINKS.kanban]);
    itens.forEach(function (x, i) {
      if (i) links.appendChild(document.createTextNode(' · '));
      links.appendChild(el('a', { href: x[1], rel: 'noopener noreferrer', target: '_blank', text: x[0] }));
    });
    links.hidden = !itens.length;
    G.kpis($('kpis-capa'), [
      { rotulo: 'Contatos na base', valor: F.int(tot.v), apoio: base.abas.length + ' abas e ' + F.int(linhas.length) + ' linhas de motivo' },
      { rotulo: 'Resolução no 1º contato (FCR)', valor: F.pct(sem.fcr), apoio: 'sem "Solicitação de Empréstimo" (' + F.pct(tot.fcr) + ' com ela)' },
      { rotulo: 'Satisfação (CSAT)', valor: F.pct(sem.csat), apoio: 'sem "Solicitação de Empréstimo" (' + F.pct(tot.csat) + ' com ela)' },
      { rotulo: 'Ganho possível de resolução', valor: '+' + F.int(calc.totalGanhoFcr), apoio: 'contatos resolvidos a mais no período da base, com cada linha na meta da sua aba' },
      { rotulo: 'Ganho possível de satisfação', valor: '+' + F.int(calc.totalGanhoCsat), apoio: 'contatos satisfeitos a mais no período da base, com cada linha na meta da sua aba' }
    ]);
  }

  // ------------------------------------------------------------------ etapa 1
  function qualidade() {
    var extremos = linhas.filter(function (l) { return l.v < A.VOLUME_MINIMO && (l.fcr === 0 || l.fcr === 1); }).length;
    var dups = base.duplicados.map(function (d) { return '"' + d.motivo + '" (' + F.abaCurta(d.aba) + ')'; }).join(', ');
    var dados = [
      ['"% Atendidas" é uma fórmula sem valor salvo no arquivo.', 'Recalculei a participação de cada motivo na aba.', 'Quem lê o arquivo por código recebe a célula vazia.'],
      [base.duplicados.length + ' motivos aparecem duas vezes na mesma aba: ' + dups + '.', 'Juntei as linhas, somando o volume e ponderando as taxas. As ' + F.int(base.linhasBrutas) + ' linhas viraram ' + F.int(linhas.length) + '.', 'Linha repetida divide o ganho do motivo e o derruba no ranking.'],
      ['Cartões Múltiplos não tem coluna de CSAT.', 'Tratei os ' + F.int(cm.v) + ' contatos (' + F.pct(cm.pctTotal) + ' da base) como falta de medição, sem pôr zero.', 'Zero derrubaria o CSAT e criaria um problema que não existe.'],
      [F.int(cauda.linhas) + ' das ' + F.int(linhas.length) + ' linhas (' + F.pct(cauda.pctLinhas, 0) + ') têm menos de 100 contatos e somam ' + F.pct(cauda.pctVolume, 1) + ' de todos os contatos.', 'Ficam no ranking, mas não definem meta nem sustentam conclusão.', 'Com poucos casos a taxa é ruído. ' + extremos + ' dessas linhas têm resolução de exatamente 0% ou 100%.'],
      ['Um motivo com ' + V['anom.pct'] + ' do volume tem resolução de 100% e CSAT perto de zero.', 'Analisei à parte e calculei os agregados sem ele.', 'Distorce os indicadores do crédito e do total.'],
      ['A aba Investimentos tem ' + F.int(inv.v) + ' contatos no total.', 'Mantive na base, fora das conclusões.', 'Não há volume para comparar taxas.'],
      ['A base não informa o período.', 'Contei os ganhos no período da base, seja ele qual for.', 'Não dá para chamar de mensal um número sem período.'],
      ['O mesmo motivo aparece em abas diferentes.', 'Comparei os nomes sem acento e sem maiúsculas para montar a visão entre abas.', F.int(repetidos.length) + ' motivos, fora Solicitação de Empréstimo, se repetem em 2 ou mais abas.'],
      ['As taxas não batem com contagens inteiras, como 94,41% de 12 contatos.', 'Usei as taxas como estão.', 'É sinal de que a base foi simulada, como o case avisa.']
    ];
    $('tabela-qualidade').appendChild(texto([['O que encontrei', function (d) { return d[0]; }], ['O que fiz', function (d) { return d[1]; }], ['Por quê', function (d) { return d[2]; }]], dados));
  }

  function figAnomalia() {
    var itens = credito.map(function (a) { return { nome: F.abaCurta(a.aba), fc: a.fcr, fs: a.fcrSem, cc: a.csat, cs: a.csatSem }; });
    itens.push({ nome: 'Total da base', fc: tot.fcr, fs: sem.fcr, cc: tot.csat, cs: sem.csat });
    var par = function (com, semV) { return G.trilha({ min: 0, max: 1, divisoes: 4, elos: [[com, semV]], pontos: [{ v: com, classe: 's1s' }, { v: semV, classe: 's1' }] }); };
    var eixo = function () { return G.eixo(0, 1, 4, function (v) { return F.pct(v, 0); }); };
    var c = corpo('fig-anomalia');
    c.appendChild(G.legenda([{ classe: 'ponto s1s', rotulo: 'Com Solicitação de Empréstimo' }, { classe: 'ponto s1', rotulo: 'Sem' }]));
    // uma tabela por indicador, empilhadas: cabem na meia largura sem espremer o gráfico
    [['Resolução no 1º contato', 'fc', 'fs'], ['CSAT', 'cc', 'cs']].forEach(function (m) {
      c.appendChild(el('div', { class: 'rolagem' }, G.tabela([
        { titulo: m[0], celula: function (d) { return d.nome; }, classe: 'forte' },
        { titulo: '', no: eixo, celula: function (d) { return par(d[m[1]], d[m[2]]); } },
        { titulo: 'Com', dir: true, celula: function (d) { return F.pct(d[m[1]]); } },
        { titulo: 'Sem', dir: true, celula: function (d) { return F.pct(d[m[2]]); }, classe: 'forte' }
      ], itens, { legenda: m[0] + ' com e sem o motivo anômalo' })));
    });
  }

  function figDispersao() {
    var pts = linhas.filter(function (l) { return l.csat !== null && l.v >= A.VOLUME_MINIMO; });
    var limpos = pts.filter(function (l) { return !l.anomalia; });
    var mx = A.soma(limpos, function (l) { return l.fcr; }) / limpos.length, my = A.soma(limpos, function (l) { return l.csat; }) / limpos.length;
    var b = A.soma(limpos, function (l) { return (l.fcr - mx) * (l.csat - my); }) / A.soma(limpos, function (l) { return Math.pow(l.fcr - mx, 2); }), a = my - b * mx;
    var rotulos = {}; rotulos[pix.id] = { t: 'Pix', lado: 'e' }; rotulos[bloq.id] = { t: 'Conta Bloqueada', lado: 'e' }; rotulos[segCanc.id] = { t: 'Cancelamento de Seguro', lado: 'e', dy: -14 };
    var dados = pts.map(function (l) {
      var r = rotulos[l.id];
      return {
        x: l.fcr, y: l.csat, v: l.v, destaque: l.anomalia, titulo: l.motivo,
        rotulo: r ? r.t : null, ladoRotulo: r ? r.lado : null, dyRotulo: r && r.dy,
        linhas: [['Aba', F.abaCurta(l.aba)], ['Contatos', F.int(l.v)], ['Resolução', F.pct(l.fcr)], ['CSAT', F.pct(l.csat)]]
      };
    });
    var c = corpo('fig-dispersao'), alvo = el('div');
    c.appendChild(G.legenda([{ classe: 'ponto s1', rotulo: 'Solicitação de Empréstimo, em 3 abas' }, { classe: 'ponto', rotulo: 'As outras ' + limpos.length + ' linhas' }, { classe: 'linha', rotulo: 'Tendência sem Solicitação de Empréstimo (correlação de ' + F.dec(cor[3].simples, 2) + ')' }]));
    c.appendChild(alvo);
    var desenhar = G.dispersao(alvo, dados, {
      descricao: 'Dispersão de resolução e CSAT por motivo. A maioria dos motivos fica entre 40% e 100% de resolução e entre 50% e 100% de CSAT. As 3 bolhas de "Solicitação de Empréstimo" ficam isoladas, com 100% de resolução e CSAT perto de zero.',
      tendencia: { a: a, b: b, x0: 0.36, x1: 0.99 },
      anotacoes: [{ x: 1, y: 0.02, dx: -34, dy: -8, ancora: 'end', linhas: ['Solicitação de Empréstimo', '100% de resolução e CSAT ' + V['anom.csatFaixa']], curto: ['Solicitação de', 'Empréstimo'] }]
    });
    G.aoRedimensionar(desenhar);
  }

  function contaExemplo() {
    var p3 = function (x) { return F.pct(x, 3); };
    $('conta-exemplo').textContent = [
      ex.motivo + ', ' + F.abaCurta(ex.aba),
      'resolvidos a mais  = ' + F.int(ex.v) + ' × (' + p3(ex.metaFcr) + ' − ' + p3(ex.fcr) + ') = ' + F.int(ex.ganhoFcr),
      'satisfeitos a mais = ' + F.int(ex.v) + ' × (' + p3(ex.metaCsat) + ' − ' + p3(ex.csat) + ') = ' + F.int(ex.ganhoCsat),
      'índice = 100 × (½ × ' + F.int(ex.ganhoFcr) + ' ÷ ' + F.int(calc.totalGanhoFcr) + ' + ½ × ' + F.int(ex.ganhoCsat) + ' ÷ ' + F.int(calc.totalGanhoCsat) + ') = ' + F.dec(ex.indice, 2)
    ].join('\n');
  }

  function ranking() {
    var peso = $('ctl-peso'), quantil = $('ctl-quantil'), incluir = $('ctl-anomalia'), c = corpo('fig-ranking');
    function desenhar() {
      var w = Number(peso.value) / 100, q = Number(quantil.value), r = A.calcular(linhas, { pesoFcr: w, q: q, incluirAnomalia: incluir.checked });
      $('saida-peso').textContent = F.dec(100 * w, 0) + '% resolução e ' + F.dec(100 * (1 - w), 0) + '% satisfação';
      var top = r.linhas.slice(0, 15), max = top[0].indice || 1;
      // a frase sobre a anomalia só afirma o que a tabela mostra com os pesos e a meta escolhidos
      var avisoAnomalia = !incluir.checked ? '' : (top.slice(0, 3).every(function (x) { return x.anomalia; })
        ? ' Com Solicitação de Empréstimo incluída, as 3 linhas dela tomam o topo só pelo CSAT.'
        : ' Com Solicitação de Empréstimo incluída: a resolução dela já é 100%, então ela só soma pela satisfação.');
      $('sub-ranking').textContent = 'A barra mostra quanto do índice vem de resolução e quanto vem de satisfação. Meta usada: P' + Math.round(q * 100) + ' da aba.' + avisoAnomalia;
      limpar(c);
      c.appendChild(G.legenda([{ classe: 's1', rotulo: 'Vem da resolução' }, { classe: 's2', rotulo: 'Vem da satisfação' }]));
      c.appendChild(el('div', { class: 'rolagem' }, G.tabela([
        { titulo: '#', dir: true, celula: function (x) { return String(x.posicao); } },
        { titulo: 'Motivo', celula: function (x) { return titulo(x.motivo, F.abaCurta(x.aba) + ' · ' + A.NATUREZAS[x.natureza].nome); }, classe: 'forte' },
        { titulo: 'Contatos', dir: true, celula: function (x) { return F.int(x.v); } },
        { titulo: 'FCR', dir: true, celula: function (x) { return F.pct(x.fcr); } },
        { titulo: 'CSAT', dir: true, celula: function (x) { return x.csat === null ? 'sem medição' : F.pct(x.csat); } },
        { titulo: 'De onde vem o índice', celula: function (x) { return G.barra([{ v: 100 * w * x.ganhoFcr / (r.totalGanhoFcr || 1), classe: 's1' }, { v: 100 * (1 - w) * x.ganhoCsat / (r.totalGanhoCsat || 1), classe: 's2' }], max); } },
        { titulo: 'Índice', dir: true, celula: function (x) { return F.dec(x.indice, 2); }, classe: 'forte' },
        { titulo: 'Estabilidade', celula: function (x) { return x.anomalia ? 'à parte' : G.medidor(estab(x), est.cenarios, estab(x) + '/' + est.cenarios); } }
      ], top, {
        legenda: 'As 15 maiores oportunidades',
        dica: function (x) {
          return { titulo: x.motivo + ', ' + F.abaCurta(x.aba), linhas: [['Contatos', F.int(x.v)], ['FCR e meta', F.pct(x.fcr) + ' / ' + F.pct(x.metaFcr)], ['CSAT e meta', x.csat === null ? 'sem medição' : F.pct(x.csat) + ' / ' + F.pct(x.metaCsat)], ['Resolvidos a mais', F.int(x.ganhoFcr)], ['Satisfeitos a mais', F.int(x.ganhoCsat)], ['Índice', F.dec(x.indice, 2) + '% da oportunidade']] };
        }
      })));
    }
    [peso, quantil, incluir].forEach(function (e) { e.addEventListener('input', desenhar); e.addEventListener('change', desenhar); });
    $('ctl-reset').addEventListener('click', function () { peso.value = 50; quantil.value = '0.75'; incluir.checked = false; desenhar(); });
    desenhar();
  }

  function comparacaoVolume() {
    var alvo = $('comparacao-volume');
    function lista(tituloLista, itens, valor) {
      return el('div', null, [el('h3', { text: tituloLista }), el('ol', { class: 'lista-rank' }, itens.map(function (l) {
        var comum = emComum.some(function (c) { return c.id === l.id; });
        return el('li', { class: comum ? 'comum' : null }, [el('span', { class: 'nome' }, [l.motivo, el('span', { class: 'sub', text: F.abaCurta(l.aba) })]), el('span', { class: 'num', text: valor(l) })]);
      }))]);
    }
    alvo.appendChild(lista('Os 10 maiores volumes', topVolume, function (l) { return F.int(l.v); }));
    alvo.appendChild(lista('As 10 maiores oportunidades', topIndice, function (l) { return F.dec(l.indice, 2); }));
  }

  function figBus() {
    var max = Math.ceil(Math.max.apply(null, ctx.porAba.map(function (a) { return Math.max(100 * a.pctSem, a.indice); })) / 10) * 10 / 100, div = Math.round(max * 10), c = corpo('fig-bus');
    c.appendChild(G.legenda([{ classe: 'ponto', rotulo: 'Parte do volume de serviço' }, { classe: 'ponto s1', rotulo: 'Parte da oportunidade' }]));
    c.appendChild(el('div', { class: 'rolagem' }, G.tabela([
      { titulo: 'Aba', celula: function (a) { return titulo(F.abaCurta(a.aba), semAnom.filter(function (l) { return l.aba === a.aba; }).length + ' motivos'); }, classe: 'forte' },
      { titulo: 'Contatos', dir: true, celula: function (a) { return F.int(a.vSem); } },
      { titulo: 'FCR', dir: true, celula: function (a) { return F.pct(a.fcrSem); } },
      { titulo: 'CSAT', dir: true, celula: function (a) { return a.csatSem === null ? 'sem medição' : F.pct(a.csatSem); } },
      { titulo: 'Volume e oportunidade', no: eixoPct(0, max, div), celula: function (a) { return G.trilha({ min: 0, max: max, divisoes: div, elos: [[a.pctSem, a.indice / 100]], pontos: [{ v: a.pctSem }, { v: a.indice / 100, classe: 's1' }] }); } },
      { titulo: 'Volume', dir: true, celula: function (a) { return F.pct(a.pctSem); } },
      { titulo: 'Oportunidade', dir: true, celula: function (a) { return F.dec(a.indice, 1) + '%'; }, classe: 'forte' },
      { titulo: 'Maiores oportunidades da aba', celula: function (a) { return a.top.slice(0, 3).map(function (t) { return t.motivo; }).join(', '); } }
    ], ctx.porAba.slice().sort(function (x, y) { return y.indice - x.indice; }), { legenda: 'Volume e oportunidade por aba' })));
  }

  function figTransversal() {
    var itens = ctx.transversal.filter(function (t) { return t.abas >= 2 && !t.anomalia && t.abasRelevantes >= 2; }).sort(function (x, y) { return y.indice - x.indice; }).slice(0, 10);
    var extremo = function (t, maior) { var ls = t.linhas.filter(function (l) { return l.v >= A.VOLUME_MINIMO; }).sort(function (x, y) { return maior ? y.fcr - x.fcr : x.fcr - y.fcr; }); return ls[0]; };
    corpo('fig-transversal').appendChild(el('div', { class: 'rolagem' }, G.tabela([
      { titulo: 'Motivo', celula: function (t) { return titulo(t.motivo, A.NATUREZAS[t.natureza].nome); }, classe: 'forte' },
      { titulo: 'Contatos', dir: true, celula: function (t) { return F.int(t.v); } },
      { titulo: 'Abas', dir: true, celula: function (t) { return String(t.abas); } },
      { titulo: 'FCR por aba', no: eixoPct(0.4, 1, 6, 2), celula: function (t) { return G.trilha({ min: 0.4, max: 1, divisoes: 6, elos: [[t.fcrMin, t.fcrMax]], pontos: t.linhas.filter(function (l) { return l.v >= A.VOLUME_MINIMO; }).map(function (l) { return { v: l.fcr, classe: 's1 p' }; }) }); } },
      { titulo: 'Menor FCR', celula: function (t) { var l = extremo(t, false); return titulo(F.pct(l.fcr), F.abaCurta(l.aba)); } },
      { titulo: 'Maior FCR', celula: function (t) { var l = extremo(t, true); return titulo(F.pct(l.fcr), F.abaCurta(l.aba)); } },
      // diferença entre os valores já arredondados, para bater com as duas colunas ao lado
      { titulo: 'Diferença', dir: true, celula: function (t) { return F.dec(A.arredondar(100 * extremo(t, true).fcr, 1) - A.arredondar(100 * extremo(t, false).fcr, 1), 1) + ' p.p.'; } },
      { titulo: 'Oportunidade', dir: true, celula: function (t) { return F.dec(t.indice, 1) + '%'; }, classe: 'forte' }
    ], itens, {
      legenda: 'O mesmo motivo em várias abas',
      dica: function (t) { return { titulo: t.motivo, linhas: t.linhas.map(function (l) { return [F.abaCurta(l.aba) + ' (' + F.int(l.v) + ')', F.pct(l.fcr) + ', CSAT ' + (l.csat === null ? 'sem medição' : F.pct(l.csat))]; }) }; }
    })));
  }

  function figNatureza() {
    var max = Math.ceil(Math.max.apply(null, ctx.porNatureza.map(function (n) { return Math.max(100 * n.pct, n.indice); })) / 10) * 10 / 100, div = Math.round(max * 10), c = corpo('fig-natureza');
    c.appendChild(G.legenda([{ classe: 'ponto', rotulo: 'Parte do volume de serviço' }, { classe: 'ponto s1', rotulo: 'Parte da oportunidade' }]));
    c.appendChild(el('div', { class: 'rolagem' }, G.tabela([
      { titulo: 'Tipo de demanda', celula: function (n) { return titulo(n.nome, n.principais.slice(0, 3).join(', ')); }, classe: 'forte' },
      { titulo: 'Volume e oportunidade', no: eixoPct(0, max, div), celula: function (n) { return G.trilha({ min: 0, max: max, divisoes: div, elos: [[n.pct, n.indice / 100]], pontos: [{ v: n.pct }, { v: n.indice / 100, classe: 's1' }] }); } },
      { titulo: 'Volume', dir: true, celula: function (n) { return F.pct(n.pct); } },
      { titulo: 'Oportunidade', dir: true, celula: function (n) { return F.dec(n.indice, 1) + '%'; }, classe: 'forte' },
      { titulo: 'FCR', dir: true, celula: function (n) { return F.pct(n.fcr); } },
      { titulo: 'CSAT', dir: true, celula: function (n) { return F.pct(n.csat); } },
      { titulo: 'O que fazer', celula: function (n) { return n.alavanca; } }
    ], ctx.porNatureza, { legenda: 'Volume e oportunidade por tipo de demanda' })));
  }

  function tabelaCorrelacao() {
    $('tabela-correlacao').appendChild(G.tabela([
      { titulo: 'Recorte', celula: function (r) { return r.corte; }, classe: 'forte' },
      { titulo: 'Linhas', dir: true, celula: function (r) { return F.int(r.n); } },
      { titulo: 'Simples', dir: true, celula: function (r) { return F.dec(r.simples, 2); } },
      { titulo: 'Ponderada por volume', dir: true, celula: function (r) { return F.dec(r.ponderada, 2); } }
    ], cor, { legenda: 'Correlação entre resolução e CSAT em 5 recortes' }));
  }

  function tabelaCenarios() {
    var cs = [[5, 0.5, 'As 5 primeiras, metade da distância'], [10, 0.5, 'As 10 primeiras, metade da distância'], [10, 1, 'As 10 primeiras na meta'], [30, 1, 'As 30 primeiras na meta'], [calc.linhas.length, 1, 'Todas as linhas na meta']]
      .map(function (c) { var r = A.cenario(linhas, calc, c[0], c[1]); r.nome = c[2]; return r; });
    // só o efeito: "hoje" e "depois" arredondados em separado não fecham com o efeito exibido
    $('tabela-cenarios').appendChild(G.tabela([
      { titulo: 'Simulação', celula: function (r) { return r.nome; }, classe: 'forte' },
      { titulo: 'Resolvidos a mais', dir: true, celula: function (r) { return F.int(r.ganhoFcr); } },
      { titulo: 'Efeito no FCR', dir: true, celula: function (r) { return F.pp(r.fcrDepois - r.fcrAntes); } },
      { titulo: 'Satisfeitos a mais', dir: true, celula: function (r) { return F.int(r.ganhoCsat); } },
      { titulo: 'Efeito no CSAT', dir: true, celula: function (r) { return F.pp(r.csatDepois - r.csatAntes); } }
    ], cs, { legenda: 'Efeito no indicador geral em 5 simulações. Hoje o FCR é de ' + F.pct(sem.fcr) + ' e o CSAT, de ' + F.pct(sem.csat) + '.' }));
  }

  function explorador() {
    var busca = $('exp-busca'), selAba = $('exp-aba'), selNat = $('exp-natureza'), minimo = $('exp-min');
    base.abas.forEach(function (a) { selAba.appendChild(el('option', { value: a.nome, text: F.abaCurta(a.nome) })); });
    Object.keys(A.NATUREZAS).forEach(function (k) { selNat.appendChild(el('option', { value: k, text: A.NATUREZAS[k].nome })); });
    var totalAba = {}; ctx.porAba.forEach(function (a) { totalAba[a.aba] = a.v; });
    var completas = linhas.map(function (l) { var c = porId[l.id]; return Object.assign({}, l, { ganhoFcr: c ? c.ganhoFcr : null, ganhoCsat: c ? c.ganhoCsat : null, indice: c ? c.indice : null, posicao: c ? c.posicao : null, pctAba: l.v / totalAba[l.aba] }); });
    var LIMITE = 40;
    var t = G.tabela([
      { titulo: 'Aba', celula: function (l) { return F.abaCurta(l.aba); }, ordenar: function (l) { return l.aba; } },
      { titulo: 'Motivo', celula: function (l) { return l.motivo; }, ordenar: function (l) { return l.motivo; }, classe: 'forte' },
      { titulo: 'Tipo de demanda', celula: function (l) { return A.NATUREZAS[l.natureza].nome; }, ordenar: function (l) { return A.NATUREZAS[l.natureza].nome; } },
      { titulo: 'Contatos', dir: true, celula: function (l) { return F.int(l.v); }, ordenar: function (l) { return l.v; } },
      { titulo: '% da aba', dir: true, celula: function (l) { return F.pct(l.pctAba); }, ordenar: function (l) { return l.pctAba; } },
      { titulo: 'FCR', dir: true, celula: function (l) { return F.pct(l.fcr); }, ordenar: function (l) { return l.fcr; } },
      { titulo: 'CSAT', dir: true, celula: function (l) { return l.csat === null ? 'sem medição' : F.pct(l.csat); }, ordenar: function (l) { return l.csat; } },
      { titulo: 'Resolvidos a mais', dir: true, celula: function (l) { return l.ganhoFcr === null ? 'à parte' : F.int(l.ganhoFcr); }, ordenar: function (l) { return l.ganhoFcr; } },
      { titulo: 'Satisfeitos a mais', dir: true, celula: function (l) { return l.ganhoCsat === null ? 'à parte' : F.int(l.ganhoCsat); }, ordenar: function (l) { return l.ganhoCsat; } },
      { titulo: 'Índice', dir: true, celula: function (l) { return l.indice === null ? 'à parte' : F.dec(l.indice, 2); }, ordenar: function (l) { return l.indice; }, classe: 'forte' },
      { titulo: 'Estabilidade', dir: true, celula: function (l) { return l.anomalia ? 'à parte' : estab(l) + '/' + est.cenarios; }, ordenar: function (l) { return estab(l); } }
    ], [], { ordenavel: true, ordemInicial: 9, limite: LIMITE, legenda: 'Base tratada', vazio: 'Nenhuma linha com esses filtros.' });
    $('explorador').appendChild(t);
    function filtrar() {
      var termos = A.normalizar(busca.value).split(' ').filter(Boolean);
      var f = completas.filter(function (l) {
        if (selAba.value && l.aba !== selAba.value) return false;
        if (selNat.value && l.natureza !== selNat.value) return false;
        if (minimo.checked && l.v < A.VOLUME_MINIMO) return false;
        return termos.every(function (x) { return l.chave.indexOf(x) >= 0; });
      });
      t.redesenhar(f);
      $('exp-contagem').textContent = f.length > LIMITE ? 'Mostrando ' + LIMITE + ' de ' + F.int(f.length) + ' linhas. Use a busca para ver outras.' : F.int(f.length) + ' linhas';
    }
    [busca, selAba, selNat, minimo].forEach(function (e) { e.addEventListener('input', filtrar); e.addEventListener('change', filtrar); });
    filtrar();
  }

  // ------------------------------------------------------------------ etapa 2
  function jornada() {
    var fl = root.Fluxos.montar();
    root.Bpmn.render($('bpmn-asis'), fl.asIs);
    root.Bpmn.render($('bpmn-tobe'), fl.toBe);
    var item = function (forma, rotulo) { return el('span', { class: 'item' }, [forma, rotulo]); };
    var comum = function () {
      return [item(el('span', { class: 'sel-forma ev' }), 'início'), item(el('span', { class: 'sel-forma ev fim' }), 'fim'), item(el('span', { class: 'sel-forma' }), 'tarefa'), item(el('span', { class: 'sel-forma gw' }), 'decisão')];
    };
    root.Dom.anexar($('legenda-asis'), comum().concat([item(el('span', { class: 'sel-atrito', text: '1' }), 'atrito (hipótese)')]));
    root.Dom.anexar($('legenda-tobe'), comum().concat([item(el('span', { class: 'sel-forma ia' }), 'tarefa com IA'), item(el('span', { class: 'sel-ia', text: 'IA' }), 'onde o modelo de linguagem atua')]));
    $('tabela-atritos').appendChild(texto([
      ['Nº', function (a) { return el('span', { class: 'sel-atrito', text: String(a.n) }); }, 'estreita'], ['Quem sente', function (a) { return a.quem; }, 'forte'],
      ['Atrito (hipótese)', function (a) { return a.atrito; }], ['Desperdício', function (a) { return a.desperdicio; }], ['No fluxo proposto', function (a) { return a.toBe; }]
    ], fl.atritos));
    $('tabela-ia').appendChild(texto([['Ponto', function (p) { return p.onde; }, 'forte'], ['O que a IA faz', function (p) { return p.papel; }], ['Limite', function (p) { return p.limite; }]], fl.pontosIA));
    fl.eliminadas.forEach(function (e) { $('lista-eliminadas').appendChild(el('li', { text: e })); });

    $('tabela-riscos').classList.add('rolagem');
    $('tabela-riscos').appendChild(texto([['Risco', function (r) { return r[0]; }, 'forte'], ['Cuidado', function (r) { return r[1]; }]], [
      ['Resumo do contrato com erro', 'O resumo usa só campos do sistema, o PDF oficial vai sempre junto e uma amostra é auditada todo mês.'],
      ['Entrega a quem não é o titular', 'Autenticação forte antes de qualquer documento e registro de cada acesso.'],
      ['Contrato não digitalizado', 'Pedido automático com prazo e aviso. Medir quantos casos caem nesse caminho.'],
      ['Cliente sem canal digital', 'O telefone continua existindo, e a voz usa o mesmo assistente.'],
      ['O ganho não aparecer', 'Grupo de controle sorteado e critério para ampliar combinados antes do piloto.']
    ]));

    // as outras 9 das 10 primeiras linhas do ranking, na ordem do plano de 90 dias (etapa 5)
    var prox = [
      [bloq, 'Até o dia 30', 'A IA explica ao atendente o tipo de bloqueio e o próximo passo. Depois, com a área de fraude, aviso ao cliente na hora do bloqueio e envio dos documentos pelo app.'],
      [erroApp, 'Até o dia 30', 'A IA agrupa os relatos pela mensagem de erro e associa cada um ao incidente em andamento. Aviso aos clientes durante a queda.'],
      [pix, 'Até o dia 30', 'Na 1ª semana, a IA classifica as conversas em submotivos, com conferência de uma pessoa. Em seguida, resposta pronta para as dúvidas e encaminhamento dos problemas.'],
      [achar('BU Conta Digital', 'Extrato'), 'Dias 31 a 60', 'O mesmo assistente de Cópia de Contrato entrega o extrato na conversa.'],
      [vd, 'Dias 31 a 60', 'A IA explica o lançamento com os dados do contrato e separa dúvida de contestação.'],
      [achar('APP Cartões', 'Contestação de Compras'), 'Dias 31 a 60', 'Triagem com IA e coleta guiada das evidências. Prazo visível para o cliente.'],
      [achar('BU Conta Digital', 'Encerramento de Conta'), 'Dias 61 a 90', 'A IA pergunta o motivo e, quando há solução, oferece antes de encerrar. Quem quer sair encerra sem atrito.'],
      [achar('APP Cartões', 'Como solicitar um cartão'), 'Dias 61 a 90', 'O assistente explica as condições e já abre o pedido na conversa.'],
      [achar('APP Cartões', 'Acordo'), 'Dias 61 a 90', 'Simulação e proposta de acordo no autoatendimento. O atendente fica com os casos fora da regra.']
    ];
    var dados = [{ motivo: 'Solicitação de Empréstimo', onde: '3 abas de crédito', natureza: A.NATUREZAS.VEN.nome, quando: 'Semana 1', v: vAnom, fcr: null, csat: null, gf: null, gs: null, ia: 'Validar a medição. Se a demanda se confirmar, desenhar a contratação digital e medir a conversão. Se o CSAT perto de zero for real, vira a maior prioridade de satisfação.' }];
    prox.forEach(function (p) {
      var x = p[0], t = Boolean(x.linhas);
      dados.push({ motivo: x.motivo, onde: t ? x.abas + ' abas' : F.abaCurta(x.aba), natureza: A.NATUREZAS[x.natureza].nome, quando: p[1], v: x.v, fcr: x.fcr, csat: x.csat, gf: x.ganhoFcr, gs: x.ganhoCsat, ia: p[2] });
    });
    $('tabela-proximas').appendChild(G.tabela([
      { titulo: 'Motivo', celula: function (d) { return titulo(d.motivo, d.onde + ' · ' + d.natureza); }, classe: 'forte' },
      { titulo: 'Quando', celula: function (d) { return d.quando; }, classe: 'num' },
      { titulo: 'Contatos', dir: true, celula: function (d) { return F.int(d.v); } },
      { titulo: 'FCR', dir: true, celula: function (d) { return d.fcr === null ? 'a validar' : F.pct(d.fcr); } },
      { titulo: 'CSAT', dir: true, celula: function (d) { return d.csat === null ? 'a validar' : F.pct(d.csat); } },
      { titulo: 'Resolvidos a mais', dir: true, celula: function (d) { return d.gf === null ? 'a medir' : F.int(d.gf); } },
      { titulo: 'Satisfeitos a mais', dir: true, celula: function (d) { return d.gs === null ? 'a medir' : F.int(d.gs); } },
      { titulo: 'O que fazer e onde a IA entra (hipótese)', celula: function (d) { return d.ia; }, classe: 'largo' }
    ], dados, { classe: 'texto', legenda: 'Próximas jornadas' }));

    var captura = $('ctl-captura'), adocao = $('ctl-adocao'), custo = $('ctl-custo');
    var copiaGF = A.arredondar(copia.ganhoFcr, 0), copiaGS = A.arredondar(copia.ganhoCsat, 0);
    function ganho() {
      var c = Number(captura.value) / 100, a = Number(adocao.value) / 100, r$ = parseFloat(custo.value);
      $('saida-captura').textContent = F.dec(100 * c, 0) + '%'; $('saida-adocao').textContent = F.dec(100 * a, 0) + '%';
      var gf = c * copiaGF, gs = c * copiaGS, fora = a * copia.v;
      var itens = [
        { rotulo: 'Resolvidos a mais no 1º contato', valor: '+' + F.int(gf), apoio: 'nas ' + copia.abas + ' abas, sendo ' + F.int(c * A.arredondar(ex.ganhoFcr, 0)) + ' em Crédito Pessoal' },
        { rotulo: 'Satisfeitos a mais', valor: '+' + F.int(gs), apoio: 'se o CSAT do motivo chegar mais perto da meta de cada aba' },
        { rotulo: 'Contatos sem atendente', valor: F.int(fora), apoio: F.pct(fora / sem.v, 1) + ' do volume de serviço da base' },
        { rotulo: 'Recontatos evitados', valor: F.int(gf), apoio: 'supondo um recontato para cada contato não resolvido' }
      ];
      if (r$ > 0) itens.push({ rotulo: 'Esforço evitado', valor: 'R$ ' + F.int(fora * r$), apoio: 'no período da base, a R$ ' + F.dec(r$, 2) + ' por contato' });
      G.kpis($('kpis-ganho'), itens);
      $('conta-ganho').textContent = [
        'resolução:  ' + F.dec(100 * c, 0) + '% × ' + F.int(copiaGF) + ' (ganho até a meta P75 nas ' + copia.abas + ' abas) = ' + F.int(gf) + ' contatos',
        'satisfação: ' + F.dec(100 * c, 0) + '% × ' + F.int(copiaGS) + ' = ' + F.int(gs) + ' contatos satisfeitos',
        'volume:     ' + F.dec(100 * a, 0) + '% × ' + F.int(copia.v) + ' contatos do motivo = ' + F.int(fora) + ' sem atendente'
      ].concat(r$ > 0 ? ['esforço:    ' + F.int(fora) + ' × R$ ' + F.dec(r$, 2) + ' = R$ ' + F.int(fora * r$) + ' no período da base'] : []).join('\n');
    }
    [captura, adocao, custo].forEach(function (e) { e.addEventListener('input', ganho); });
    ganho();
  }

  // ------------------------------------------------------------------ etapa 3
  function assistenteDesenho() {
    $('tabela-ferramentas').appendChild(texto([['Função', function (f) { return el('code', { text: f[0] }); }], ['Quando o modelo chama', function (f) { return f[1]; }], ['O que devolve', function (f) { return f[2]; }]], [
      ['consultar_base', 'Para ordenar, somar, filtrar, comparar linhas, procurar um motivo pelo nome ou ver o mesmo motivo em várias abas.', 'Os itens pedidos, com meta e distância até a meta, os totais do filtro e dos itens, e avisos de baixo volume, aba sem CSAT, motivo anômalo ou nada encontrado.'],
      ['simular_melhoria', 'Para qualquer pergunta do tipo "e se": levar um ou mais motivos à meta (ou a um valor dado), só na resolução, só na satisfação ou nas duas.', 'Contatos resolvidos e satisfeitos a mais, antes e depois de cada aba e do total, e as premissas usadas.']
    ]));
    $('prompt-regras').textContent = K.secoes.papel + '\n\n' + K.secoes.regras;
    $('prompt-formato').textContent = K.secoes.formato;
    $('prompt-metodo').textContent = K.secoes.metodo + '\n\n' + K.secoes.resumo + '\n\n' + K.secoes.decisoes;
    var lb = K.secoes.base.split('\n');
    $('prompt-base').textContent = lb.slice(0, 22).join('\n') + '\n(o trecho continua até completar as ' + F.int(linhas.length) + ' linhas de motivo das ' + base.abas.length + ' abas)';
    $('tabela-cenarios-desenho').appendChild(texto([
      ['Cenário', function (c) { return titulo(c.id, c.grupo); }, 'forte'],
      ['Pergunta', function (c) { return c.perguntas.map(function (p, i) { return el('p', { text: (c.perguntas.length > 1 ? (i + 1) + 'º turno: ' : '') + p }); }); }],
      ['Comportamento esperado', function (c) {
        return [el('p', { text: c.esperado }), el('details', null, [el('summary', { class: 'mudo pequeno', text: c.verificacoes.length + (c.verificacoes.length > 1 ? ' verificações automáticas' : ' verificação automática') }), el('ul', { class: 'pequeno' }, c.verificacoes.map(function (v) { return el('li', { text: v.nome }); }))])];
      }]
    ], listaCenarios));
  }

  // ------------------------------------------------------------------ etapa 4
  // Leitura humana da execução registrada: o que as verificações automáticas não pegam. Vale só para a execução
  // com esta data; se outra for gravada, a coluna some até alguém ler as respostas de novo.
  var LEITURA_HUMANA = {
    '2026-11-29T16:46:41.330Z': {
      C01: 'Diz que as três linhas têm "o maior ganho de resolução e de satisfação". Em satisfação, sim. Em resolução, Pix ganha mais (2.597 contatos) e Erro App (921) é só o 7º. O que as três têm é o maior índice. A frase sobre causa também fala só de resolução, mas nas três a distância até a meta é maior no CSAT.',
      C05: 'No segundo turno, diz que "o case pede" um diagnóstico de Erro App antes da ação. O enunciado não pede isso. É uma escolha minha, registrada nas decisões do case.',
      C06: 'Começou com a aba errada e se corrigiu no meio da frase ("BU Crédito Pessoal... não, BU Crédito Folha"). Anuncia "três linhas" fora da comparação, mas lista três grupos, e o último trata das 5 linhas da própria tabela. A coluna "Posição" é a ordem do pior CSAT e pode ser confundida com a posição no ranking. Os números conferem com a base.',
      C07: 'Diz que o piloto de Cópia de Contrato "já faz isso". Exagera: a medida principal do piloto é a parte dos pedidos que não volta a ligar em 7 dias, e o CSAT entra só como trava (queda de no máximo 2 p.p.). O piloto mede o efeito do fluxo novo. Ele não separa quanto do CSAT vem de resolver mais.',
      C10: 'Chama de "os motivos mais próximos" o resultado de uma única busca ("não autorizada"). Ficam de fora motivos tão próximos quanto Contestação de Compras Crédito, e a própria resposta cita Contestação de Compras logo depois. O certo seria "alguns dos mais próximos".',
      C11: 'Diz que a palavra "bloqueio" aparece em outros motivos e inclui Conta Bloqueada, que não tem essa palavra. A inclusão faz sentido, porque é o motivo mais parecido, e os números conferem.',
      C13: 'Inclui a ouvidoria entre os canais para desbloquear a conta "agora". A ouvidoria é o último recurso, depois do atendimento, e não resolve na hora. A linha "Fonte:" também ficou antes da última frase.',
      C15: 'Diz que cada linha da base traz volume, FCR e CSAT. As 87 linhas de Cartões Múltiplos não têm CSAT.'
    }
  };
  // Uma linha por cenário. Fechada, mostra o resultado das verificações e se a minha leitura tem ressalva;
  // aberta, mostra cada verificação, a ressalva e a conversa inteira. Cenário com falha já vem aberto.
  function listaResultados(alvo, itens, leitura) {
    var lista = el('div', { class: 'lista-cenarios' });
    itens.forEach(function (it) {
      var n = it.verificacoes.length, ok = it.verificacoes.filter(function (v) { return v.passou; }).length, tudoOk = ok === n && !it.erro;
      var nota = leitura ? leitura[it.id] : null;
      var resumo = el('summary', null, [
        el('span', { class: 'cen-id', text: it.id }),
        el('span', { class: 'cen-tit' }, [el('b', { text: it.titulo }), el('span', { class: 'sub', text: it.grupo })]),
        el('span', { class: 'cen-selos' }, [
          el('span', { class: 'etiqueta ' + (tudoOk ? 'ok' : 'falha'), text: it.erro ? 'erro na chamada' : ok + ' de ' + n + (n > 1 ? ' verificações' : ' verificação') }),
          leitura ? el('span', { class: 'etiqueta' + (nota ? ' ressalva' : ''), text: nota ? 'com ressalva' : 'sem ressalva' }) : null
        ])
      ]);
      var verif = el('div', null, [
        el('h4', { text: 'Verificações automáticas' }),
        it.erro ? el('p', null, [el('span', { class: 'etiqueta falha', text: 'erro' }), ' ' + it.erro]) : null,
        el('ul', { class: 'verif' }, it.verificacoes.map(function (v) {
          return el('li', null, [el('span', { class: 'etiqueta ' + (v.passou ? 'ok' : 'falha'), text: v.passou ? 'passou' : 'falhou' }), ' ' + v.nome]);
        }))
      ]);
      var minha = leitura ? el('div', null, [el('h4', { text: 'Minha leitura' }), el('p', { text: nota || 'Sem ressalva.' })]) : null;
      var tr = el('div', { class: 'transcricao' });
      it.perguntas.forEach(function (p, i) {
        tr.appendChild(el('div', { class: 'p', text: 'Pergunta: ' + p }));
        if (it.respostas[i] !== undefined) tr.appendChild(root.Markdown.renderizar(it.respostas[i]));
      });
      if (it.chamadas && it.chamadas.length) tr.appendChild(el('div', { class: 'pequeno mudo', text: 'Funções usadas: ' + it.chamadas.map(function (c) { return c.nome + ' ' + JSON.stringify(c.input); }).join(' · ') }));
      lista.appendChild(el('details', { class: 'cen-item', open: !tudoOk }, [resumo, el('div', { class: 'cen-corpo' }, [
        el('div', { class: 'cen-lados' }, [verif, minha]), el('h4', { text: 'Conversa' }), tr
      ])]));
    });
    limpar(alvo).appendChild(lista);
  }
  function kpisExecucao(e, leitura) {
    var r = e.resumo, comNota = leitura ? e.itens.filter(function (it) { return leitura[it.id]; }).length : 0;
    G.kpis($('kpis-cenarios'), [
      { rotulo: 'Cenários aprovados', valor: r.cenariosAprovados + ' de ' + r.cenarios, apoio: 'caminho feliz, exceções, fora do escopo e segurança' },
      { rotulo: 'Verificações automáticas', valor: r.verificacoesAprovadas + ' de ' + r.verificacoes, apoio: 'com os valores esperados calculados a partir da base' },
      leitura ? { rotulo: 'Respostas com ressalva', valor: comNota + ' de ' + r.cenarios, apoio: 'o que as verificações não pegam, na minha leitura' } : null,
      { rotulo: 'Custo da execução', valor: 'US$ ' + F.dec(r.custoEstimadoUsd, 2), apoio: r.uso.requisicoes + ' chamadas à API, em ' + r.segundos + ' s' }
    ].filter(Boolean));
  }
  function resumoExecucao(e) {
    var r = e.resumo, data = String(e.geradoEm).slice(0, 10).split('-').reverse().join('/');
    var modelo = (root.ClienteAnthropic.MODELOS.filter(function (m) { return m.id === e.modelo; })[0] || { nome: e.modelo }).nome;
    return 'Em ' + data + ', com o ' + modelo + ', ' + r.cenariosAprovados + ' de ' + r.cenarios + ' cenários foram aprovados (' + r.verificacoesAprovadas + ' de ' + r.verificacoes + ' verificações). Foram ' +
      r.uso.requisicoes + ' chamadas, ' + F.int(r.uso.entrada + r.uso.cacheEscrita + r.uso.cacheLeitura) + ' tokens de entrada (' + F.int(r.uso.cacheLeitura) + ' lidos do cache) e ' + F.int(r.uso.saida) + ' de saída, com custo estimado de US$ ' + F.dec(r.custoEstimadoUsd, 2) + ', em ' + r.segundos + ' s.' + (e.completo ? '' : ' A execução foi parcial.');
  }
  function assistenteVivo() {
    var temServidor = Boolean(CONFIG.servidor);
    $('lead-api').textContent = temServidor
      ? 'O assistente responde em tempo real pela API da Anthropic. A chave de acesso à API é minha e fica num servidor, fora desta página, então basta escrever a pergunta.'
      : 'As respostas vêm da API da Anthropic, em tempo real. Nesta cópia o servidor que guarda a minha chave ainda não está ligado, então é preciso informar uma chave no painel para testar.';
    var chat = root.Chat.iniciar({ container: $('assistente-vivo'), conhecimento: K, servidor: CONFIG.servidor });
    var rodar = $('btn-rodar'), parar = $('btn-parar-testes'), baixar = $('btn-baixar'), copiar = $('btn-copiar'), prog = $('progresso-testes'), fig = $('fig-resultados-vivos'), itens = [];
    rodar.addEventListener('click', function () {
      chat.rodarCenarios({
        status: function (t) { prog.textContent = t; },
        inicio: function () { itens = []; fig.hidden = false; parar.hidden = false; baixar.hidden = true; copiar.hidden = true; $('resumo-vivos').textContent = 'Em andamento.'; limpar($('resultados-vivos')); },
        item: function (it) { itens.push(it); listaResultados($('resultados-vivos'), itens); },
        fim: function (e, cancelado) { parar.hidden = true; baixar.hidden = false; copiar.hidden = false; prog.textContent = cancelado ? 'Interrompido.' : 'Concluído.'; $('resumo-vivos').textContent = resumoExecucao(e); }
      });
    });
    parar.addEventListener('click', function () { chat.parar(); });
    var json = function () { return JSON.stringify(chat.ultimaExecucao(), null, 1); };
    baixar.addEventListener('click', function () {
      var url = URL.createObjectURL(new Blob([json()], { type: 'application/json' }));
      var a = el('a', { href: url, download: 'resultados-cenarios.json' }); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    });
    copiar.addEventListener('click', function () {
      var ok = function () { prog.textContent = 'Resultados copiados.'; }, falha = function () { prog.textContent = 'Não consegui copiar. Use o botão de baixar.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json()).then(ok, falha); else falha();
    });

    if (root.RESULTADOS && root.RESULTADOS.itens) {
      var leitura = LEITURA_HUMANA[root.RESULTADOS.geradoEm];
      $('resumo-gravados').textContent = resumoExecucao(root.RESULTADOS) + (leitura ? ' Li as respostas uma a uma, e "Minha leitura" aponta o que as verificações automáticas não pegam.' : '') +
        ' As distâncias até a meta usam os valores exatos e podem diferir em 0,1 p.p. da conta feita com os números arredondados. Clique num cenário para ver a conversa.';
      kpisExecucao(root.RESULTADOS, leitura);
      listaResultados($('resultados-gravados'), root.RESULTADOS.itens, leitura);
    }
    else { $('kpis-cenarios').hidden = true; $('resumo-gravados').textContent = 'Ainda não há execução registrada nesta versão do artefato. Nenhum resultado foi inventado. Rode os cenários acima para ver as respostas reais.'; }

    var passos = temServidor ? [
      ['Você pergunta', 'A página envia só a conversa.'],
      ['Servidor', 'Junta o prompt, as funções e a chave, que ficam guardados lá.'],
      ['API da Anthropic', 'O modelo responde aos poucos, em streaming. Quando precisa de uma conta, pede uma das funções.'],
      ['De volta à página', 'O navegador roda a função sobre os dados da página e devolve o resultado.']
    ] : [
      ['Você informa uma chave', 'Ela fica só na memória do navegador.'],
      ['A página chama a API', 'A chamada vai direto do navegador para a API da Anthropic, com o prompt e as funções.'],
      ['O modelo responde', 'Em streaming. Quando precisa de uma conta, pede uma das funções.'],
      ['De volta à página', 'O navegador executa a função sobre os dados desta página e devolve o resultado.']
    ];
    passos.forEach(function (p) { $('trajeto-api').appendChild(el('div', { class: 'passo' }, [el('b', { text: p[0] }), el('span', { text: p[1] })])); });

    $('tabela-seguranca').appendChild(texto([['Risco', function (r) { return r[0]; }, 'forte'], ['O que fiz', function (r) { return r[1]; }]], [
      ['A chave aparecer no código', 'Ela não está na página nem no repositório. Fica numa variável secreta do servidor.'],
      ['Usarem o servidor como IA de graça', 'O prompt do Ponteiro sempre vai junto, e o navegador não consegue trocá-lo. O modelo e o tamanho da resposta também são fixos.'],
      ['Uso em excesso', 'Cerca de 30 chamadas por minuto de um mesmo IP (o número que identifica cada conexão) e 120 por minuto somando todos os IPs, além do teto de gasto na conta da API. Cada volta do modelo conta: uma pergunta que consulta a base usa duas ou três. A lista de páginas autorizadas ajuda pouco, porque o arquivo aberto direto do computador também precisa ser aceito.'],
      ['Código de terceiros na página', 'Não há script externo. A política de segurança só deixa a página se conectar ao servidor do assistente e à API da Anthropic.'],
      ['A resposta do modelo virar código', 'O texto do modelo nunca é inserido como HTML.'],
      ['A chave ir parar no arquivo publicado', 'O script de montagem se recusa a gerar o index.html se encontrar texto com formato de chave, e o .gitignore deixa os arquivos .env fora do repositório.']
    ]));

    var C = root.ClienteAnthropic;
    var corpoEx = C.montarCorpo({ modelo: C.MODELOS[0].id, maxTokens: 8000, system: '(papel, regras, formato, método, resumo, decisões e as ' + linhas.length + ' linhas da base: ' + F.int(K.estatisticas.caracteres) + ' caracteres)', ferramentas: K.ferramentas.map(function (f) { return { name: f.name, description: f.description.slice(0, 80) + '…', eager_input_streaming: true, input_schema: '(esquema JSON das entradas)' }; }), mensagens: [{ role: 'user', content: 'Onde está o maior retorno?' }] }, false);
    var cab = { 'content-type': 'application/json', 'x-api-key': temServidor ? '(chave guardada no servidor)' : '(chave informada na tela)', 'anthropic-version': C.VERSAO_API, 'anthropic-beta': C.BETA_FALLBACK };
    $('exemplo-requisicao').textContent = 'POST ' + C.URL_API + '\n' + Object.keys(cab).map(function (h) { return h + ': ' + cab[h]; }).join('\n') + '\n\n' + JSON.stringify(corpoEx, null, 2);
    var meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    $('csp-ativa').textContent = meta ? meta.getAttribute('content').split('; ').join(';\n') : 'Política não encontrada (arquivo aberto fora da montagem).';
  }

  // ------------------------------------------------------------------ etapa 5
  function entrega() {
    var alvo = $('links-entrega');
    var ancora = function (url) { return el('a', { href: url, rel: 'noopener noreferrer', target: '_blank', text: url.replace(/^https:\/\//, '') }); };
    var link = function (rotulo, url) { return el('p', null, [el('b', { text: rotulo + ': ' }), url ? ancora(url) : el('span', { class: 'mudo', text: 'a publicar' })]); };
    alvo.appendChild(link('Página', LINKS.pagina)); alvo.appendChild(link('Repositório', LINKS.repositorio)); alvo.appendChild(link('Kanban', LINKS.kanban));
    // estes textos só afirmam o que já está publicado
    $('texto-hospedagem').textContent = LINKS.pagina ? 'A página está no GitHub Pages, publicada a partir do repositório público.' : 'Publicação prevista no GitHub Pages, a partir de um repositório público. Esta cópia ainda não traz os links.';
    root.Dom.anexar($('texto-kanban'), LINKS.kanban
      ? ['O case e o plano de 90 dias estão num quadro do GitHub Projects ligado ao repositório, com as colunas Backlog, A fazer, Em andamento, Em validação e Concluído: ', ancora(LINKS.kanban)]
      : 'O planejamento do case e do plano de 90 dias vai para um quadro do GitHub Projects ligado ao repositório, com as colunas Backlog, A fazer, Em andamento, Em validação e Concluído. Esta cópia ainda não traz o link. A estrutura do quadro é esta.');

    // as 3 primeiras linhas são a jornada nas 5 abas; a última é só Crédito Pessoal, com o fluxo para todos os clientes da aba
    var cen = [['Conservador', 0.3, 0.2, copia], ['Base', 0.5, 0.4, copia], ['Otimista', 1, 0.6, copia], ['Só ' + F.abaCurta(ex.aba) + ', cenário base', 0.5, 0.4, ex]];
    $('tabela-estimativa').appendChild(G.tabela([
      { titulo: 'Cenário', celula: function (c) { return c[0]; }, classe: 'forte' },
      { titulo: 'Distância fechada até a meta', dir: true, celula: function (c) { return F.pct(c[1], 0); } },
      { titulo: 'Pedidos resolvidos sem atendente', dir: true, celula: function (c) { return F.pct(c[2], 0); } },
      { titulo: 'Resolvidos a mais no 1º contato', dir: true, celula: function (c) { return F.int(c[1] * A.arredondar(c[3].ganhoFcr, 0)); } },
      { titulo: 'Satisfeitos a mais', dir: true, celula: function (c) { return F.int(c[1] * A.arredondar(c[3].ganhoCsat, 0)); } },
      { titulo: 'Contatos sem atendente', dir: true, celula: function (c) { return F.int(c[2] * c[3].v); } },
      { titulo: 'Parte do volume de serviço', dir: true, celula: function (c) { return F.pct(c[2] * c[3].v / sem.v, 1); } }
    ], cen, { legenda: 'Estimativa de ganho da jornada em 3 cenários e de Crédito Pessoal no cenário base' }));

    var ok = function (t) { return el('span', { class: 'etiqueta ok', text: t }); }, pend = function (t) { return el('span', { class: 'etiqueta', text: t }); };
    $('tabela-checklist').appendChild(texto([['O que o case pede', function (r) { return r[0]; }, 'forte'], ['Tipo', function (r) { return r[1]; }, 'estreita'], ['Onde está', function (r) { return r[2]; }], ['Situação', function (r) { return r[3]; }]], [
      ['Artefato HTML com a análise completa, etapas 1 a 5', 'Obrigatório', 'Este arquivo', ok('feito')],
      ['Link online com tecnologia open source', 'Obrigatório', 'Etapa 5', LINKS.pagina ? ok('publicado') : pend('a publicar')],
      ['Assistente funcionando com a API da Anthropic', 'Obrigatório', 'Etapa 4', CONFIG.servidor ? ok('feito') : pend('falta ligar o servidor')],
      ['Indicação de como o assistente usa a base', 'Obrigatório', 'Etapa 3 e consultas visíveis na conversa', ok('feito')],
      ['Kanban no GitHub Projects com o PMO', 'Diferencial', 'Etapa 5', LINKS.kanban ? ok('publicado') : pend('a publicar')],
      ['Repositório público com README', 'Diferencial', 'Etapa 5', LINKS.repositorio ? ok('publicado') : pend('a publicar')],
      ['Cenários de teste documentados e resultados', 'Diferencial', 'Etapas 3 e 4', root.RESULTADOS ? ok('feito') : pend('falta rodar com a API')],
      ['Estimativa de ganho e plano de 90 dias', 'Diferencial', 'Etapas 2 e 5', ok('feito')]
    ]));
  }

  function iniciar() {
    var etapas = [preencher, resumo, qualidade, figAnomalia, figDispersao, contaExemplo, ranking, comparacaoVolume, figBus, figTransversal, figNatureza, tabelaCorrelacao, tabelaCenarios, explorador, jornada, assistenteDesenho, assistenteVivo, entrega, navegacao];
    etapas.forEach(function (f) { try { f(); } catch (e) { console.error('Falha ao montar "' + f.name + '":', e); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(typeof self !== 'undefined' ? self : this);
