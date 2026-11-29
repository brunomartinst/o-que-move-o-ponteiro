/* analise.js: tratamento da base e cálculo do Índice de Oportunidade.
   Funções puras, sem DOM: o MESMO código alimenta a página, as ferramentas do assistente
   e os testes automatizados (Node). Assim o assistente nunca usa um número diferente do artefato. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Analise = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CHAVE_ANOMALIA = 'solicitacao de emprestimo'; // motivo com resolução 100% e CSAT ~0 (ver etapa 1.2)
  var VOLUME_MINIMO = 100;                          // abaixo disso a taxa é ruído e não entra na meta
  var PADRAO = { q: 0.75, pesoFcr: 0.5, escopo: 'aba', ponderado: false, incluirAnomalia: false };

  // ---------------------------------------------------------------- utilidades
  function normalizar(s) {
    return String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function soma(lista, f) { var t = 0; for (var i = 0; i < lista.length; i++) t += f(lista[i]); return t; }
  /** Arredondamento único do projeto (meio para cima, sem ruído de ponto flutuante): 71,55 -> 71,6 em qualquer tela. */
  function arredondar(x, casas) {
    if (x === null || x === undefined) return null;
    var f = Math.pow(10, casas || 0);
    return Math.round(Number((x * f).toPrecision(12))) / f;
  }
  function mediaPonderada(linhas, campo) {
    var num = 0, den = 0;
    linhas.forEach(function (l) { if (l[campo] !== null && l[campo] !== undefined) { num += l.v * l[campo]; den += l.v; } });
    return den ? num / den : null;
  }
  /** Quantil. Sem pesos: interpolação linear (tipo 7, igual ao PERCENTIL.INC do Excel). */
  function quantil(valores, q, pesos) {
    if (!valores.length) return null;
    if (!pesos) {
      var xs = valores.slice().sort(function (a, b) { return a - b; });
      var pos = q * (xs.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos);
      return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo);
    }
    var pares = valores.map(function (v, i) { return [v, pesos[i]]; }).sort(function (a, b) { return a[0] - b[0]; });
    var total = soma(pares, function (p) { return p[1]; }), acc = 0;
    for (var i = 0; i < pares.length; i++) { acc += pares[i][1]; if (acc >= q * total) return pares[i][0]; }
    return pares[pares.length - 1][0];
  }
  function pearson(linhas, ponderado) {
    var pts = linhas.filter(function (l) { return l.csat !== null; });
    if (pts.length < 3) return null;
    var sw = 0, mx = 0, my = 0;
    pts.forEach(function (l) { var w = ponderado ? l.v : 1; sw += w; mx += w * l.fcr; my += w * l.csat; });
    mx /= sw; my /= sw;
    var cov = 0, vx = 0, vy = 0;
    pts.forEach(function (l) {
      var w = ponderado ? l.v : 1;
      cov += w * (l.fcr - mx) * (l.csat - my); vx += w * Math.pow(l.fcr - mx, 2); vy += w * Math.pow(l.csat - my, 2);
    });
    return (vx > 0 && vy > 0) ? cov / Math.sqrt(vx * vy) : null;
  }

  // ------------------------------------------------- natureza da demanda (hipótese)
  // Classificação MINHA, pelo nome do motivo, porque a base não traz essa coluna. Serve para indicar o
  // tipo de alavanca (automatizar x eliminar causa x tratar com especialista). Validar com a operação.
  var NATUREZAS = {
    INF: { nome: 'Informação / documento', alavanca: 'Autoatendimento com IA, com a resposta ou o documento na hora' },
    TRN: { nome: 'Transação simples', alavanca: 'Automatizar o pedido de ponta a ponta' },
    FAL: { nome: 'Falha / incidente', alavanca: 'Corrigir a causa e avisar o cliente antes que ele ligue' },
    FRD: { nome: 'Fraude / contestação', alavanca: 'Triagem com IA e análise por especialista' },
    VEN: { nome: 'Venda / contratação', alavanca: 'Contratação digital com aviso de andamento' },
    RET: { nome: 'Cancelamento / retenção', alavanca: 'Entender por que o cliente sai e tentar reter' },
    NEG: { nome: 'Negociação / cobrança', alavanca: 'Canal digital de negociação' },
    OUT: { nome: 'Outros / não classificado', alavanca: 'Avaliar caso a caso' }
  };
  var MAPA_NATUREZA = {
    INF: ['copia de contrato', 'parcelas pagas', 'extrato', 'demonstrativo evolucao de divida', 'valor a receber', 'limite disponivel',
      'duvidas do produto', 'status conta', 'limite', 'tarifas', '2a via de fatura', 'informacao sobre status do cartao',
      'detalhamento de fatura', 'pagamento beneficio', 'informacoes da fonte', 'comprovante de quitacao', 'como consultar saldo',
      'compensacao', 'dados da conta banco alfa', 'informacao sobre emissao', 'forma de pagamento da fatura', 'como acessar conta',
      'tarifa de comunicacao', 'informacao de como utilizar o cartao', 'tarifa 2a via de cartao', 'informacoes sobre compras',
      'duvida valor liberado', 'saque em loterica', 'valores liberados', 'margem rmc', 'beneficios', 'valor a receber (cobertura)',
      'saldo', 'comprovante', 'comprovante de transacao', 'informe de rendimentos', 'consulta de saldo ura', 'taxas de juros',
      'informacao de encargos', 'certificado seguro de vida - apolice', 'melhor dia de compra', 'composicao do limite',
      'limite total do cartao', 'data corte / faturamento', 'calculo de margem', 'informacao sobre investimentos', 'consulta',
      'limite de saque atm', 'como baixar/instalar o app', 'juros do emprestimo'],
    TRN: ['antecipacao de parcelas', '2a via de cartao', 'desaverbar margem', 'desbloqueio de cartao', 'aumento de limite',
      'desbloqueio funcao credito - bloqueio 57', 'portabilidade de salario', 'desbloqueio', 'forma de envio da fatura',
      'reset de senha', '2a via de senha', 'contactless', 'devolucao svr', 'sinistro', 'alteracao de endereco',
      'portabilidade de divida', 'pix reverso', 'alteracao de e-mail - procedimento', 'atualizacao cadastral anual - app',
      'troca da forma de pagamento', 'debito automatico fatura', 'alteracao de data de vencimento', 'troca da data de pagamento',
      'gerar boleto', 'pagar contas/boletos', 'ted manual', 'efetuar ted', 'transferencia entre contas', 'prova de vida', 'resgate',
      'aplicacao', 'alteracao do limite do cartao', 'saque terminal', 'mudanca de cnpj', 'alteracao de fonte pagadora',
      'pix - automatico', 'auxilio funeral', 'liberacao status status de perda'],
    FAL: ['valores debitados', 'pix', 'erro app', 'baixa de pagamento', 'ressarcimento', 'conta bloqueada', 'bloqueio de saldo',
      'saldo reservado', 'bloqueio', 'transacao nao autorizada', 'transferencia de saldo (conta encerrada/bloqueada)',
      'desconto consignado - indevido', 'indisponibilidade temporaria', 'estorno', 'revisao de fatura', 'bloqueio cautelar',
      'transacao nao autorizada - sms', 'erro pagar fatura', 'nao liberou limite', 'limite inconsistente', 'liberar transacoes',
      'acao bloqueio temporario', 'debito indevido', 'erro de captura biometria app', 'credito inconsistente', 'desconto consignado',
      'revisao', 'revisao de encargos', 'debito', 'informacao indevida', 'bloqueio preventivo/pagamentos suspeitos',
      'bloqueio preventivo antifraude - sms', 'pagamento no limbo', 'boleto nao registrado', 'contrato nao cancelado',
      'erro no vinculo do cartao', 'transacao e-wallet negada', 'nao recebeu pre-saque/saque complementar',
      'parcela descontada parcialmente'],
    FRD: ['contestacao de compras', 'vitima de golpe - pix/med', 'contestacao de emprestimo', 'vitima de golpe - boleto/ted',
      'desconhece transacoes', 'contestacao de compras credito', 'vitima de golpe - boleto', 'vitima de golpe - ted',
      'desconhece abertura de conta', 'desconhece contratacao', 'disputa', 'disputa saque atm - ca', 'contestacao de tarifa',
      'contestacao de tarifa de anuidade', 'bloqueio de celular - roubo'],
    VEN: ['solicitacao de emprestimo', 'proposta em andamento', 'como solicitar um cartao', 'duvidas contratacao',
      'pendencia na contratacao', 'cancelamento de originacao', 'abertura de conta', 'assinatura digital', 'assinatura digital 20%',
      'reprovacao analise', 'reprovacao', 'duvida consignado digital', 'originacao', 'duvida documentacao proposta',
      'pendencia de documentos', 'duvidas digitacao da proposta', 'aquisicao do produto', 'erro simulacao - originacao',
      'efetivando produtos', 'refinanciamento', 'conta reprovada', 'reprovacao averbacao', 'concessao de limite'],
    RET: ['cancelamento de seguro', 'cancelamento de optante', 'cancelamento de contrato', 'encerramento de conta',
      'cancelamento de cartao', 'cancelamento de limite', 'cancelamento de contrato - refin', 'conta em processo de encerramento',
      'reversao de cancelamento', 'sad refin retencao', 'retencao de portabilidade', 'solicitacao de portabilidade outra if'],
    NEG: ['acordo', 'pagamento valores em atraso', 'parcela em atraso', 'reapresentacao de pagamento',
      'informacao sobre acordo de divida', 'repactuacao', 'parcelamento rotativo', 'parcelamento regra regulatoria',
      'reducao do valor de parcelas', 'negociacao - plataforma de negociacao', 'venda de divida', 'duvidas cp recuperacao',
      'exclusao spc/serasa', 'proposta de acordo', 'negociacao de fatura', 'acordo - automatico',
      'renegociacao - motor de renegociacao']
  };
  var INDICE_NATUREZA = {};
  Object.keys(MAPA_NATUREZA).forEach(function (cod) { MAPA_NATUREZA[cod].forEach(function (k) { INDICE_NATUREZA[k] = cod; }); });
  var REGRAS_CAUDA = [ // só para a cauda longa que não está no mapa explícito
    [/^(vitima de golpe|contestacao|desconhece|disputa)/, 'FRD'],
    [/^(cancelamento|encerramento)/, 'RET'],
    [/(^erro|bloqueio|indevid|inconsistent|negad)/, 'FAL'],
    [/^(duvida|informac|como |consulta|comprovante|tarifa)/, 'INF'],
    [/(acordo|negociac|atraso|divida)/, 'NEG'],
    [/^(alteracao|troca|desbloqueio|2a via)/, 'TRN'],
    [/(proposta|contratac|originac)/, 'VEN']
  ];
  function classificarNatureza(chave) {
    if (INDICE_NATUREZA[chave]) return { codigo: INDICE_NATUREZA[chave], origem: 'mapa' };
    for (var i = 0; i < REGRAS_CAUDA.length; i++) if (REGRAS_CAUDA[i][0].test(chave)) return { codigo: REGRAS_CAUDA[i][1], origem: 'regra' };
    return { codigo: 'OUT', origem: 'padrao' };
  }

  // ------------------------------------------------------------------ tratamento
  /** Limpa a base bruta: junta motivos repetidos na mesma aba (soma o volume, pondera as taxas). */
  function tratar(dados) {
    var grupos = {}, ordem = [];
    dados.linhas.forEach(function (r) {
      var aba = dados.abas[r[0]], chave = normalizar(r[2]), id = r[0] + '|' + chave;
      if (!grupos[id]) { grupos[id] = { aba: aba, abaIdx: r[0], chave: chave, brutas: [] }; ordem.push(id); }
      grupos[id].brutas.push({ linha: r[1], motivo: r[2], atendidas: r[3], resol: r[4], csat: r[5] });
    });
    var linhas = [], duplicados = [];
    ordem.forEach(function (id) {
      var g = grupos[id];
      var v = soma(g.brutas, function (b) { return b.atendidas; });
      var fcr = v ? soma(g.brutas, function (b) { return b.atendidas * b.resol; }) / v : 0;
      var temCsat = g.brutas.every(function (b) { return b.csat !== null && b.csat !== undefined; });
      var csat = temCsat ? (v ? soma(g.brutas, function (b) { return b.atendidas * b.csat; }) / v : 0) : null;
      var nat = classificarNatureza(g.chave);
      var linha = {
        id: id, aba: g.aba, abaIdx: g.abaIdx, chave: g.chave, motivo: g.brutas[0].motivo.trim(),
        v: v, fcr: fcr, csat: csat, nLinhas: g.brutas.length, anomalia: g.chave === CHAVE_ANOMALIA,
        natureza: nat.codigo, naturezaOrigem: nat.origem
      };
      linhas.push(linha);
      if (g.brutas.length > 1) duplicados.push({ aba: g.aba, motivo: linha.motivo, brutas: g.brutas, consolidado: { v: v, fcr: fcr, csat: csat } });
    });
    var abas = dados.abas.map(function (nome, i) {
      var doAba = linhas.filter(function (l) { return l.abaIdx === i; });
      return { nome: nome, idx: i, temCsat: doAba.some(function (l) { return l.csat !== null; }) };
    });
    return { linhas: linhas, duplicados: duplicados, abas: abas, linhasBrutas: dados.linhas.length };
  }

  function agregados(linhas) {
    var comCsat = linhas.filter(function (l) { return l.csat !== null; });
    return {
      n: linhas.length, v: soma(linhas, function (l) { return l.v; }),
      fcr: mediaPonderada(linhas, 'fcr'), csat: mediaPonderada(linhas, 'csat'),
      vCsat: soma(comCsat, function (l) { return l.v; })
    };
  }

  // ----------------------------------------------------------------------- metas
  /** Meta de cada aba = quantil q das taxas dos motivos "de referência" (>= 100 contatos, sem a anomalia). */
  function metas(linhas, opcoes) {
    var o = Object.assign({}, PADRAO, opcoes || {});
    var refGlobal = linhas.filter(function (l) { return l.v >= VOLUME_MINIMO && !l.anomalia; });
    var nomes = [];
    linhas.forEach(function (l) { if (nomes.indexOf(l.aba) < 0) nomes.push(l.aba); });
    var out = {};
    nomes.forEach(function (aba) {
      var ref = o.escopo === 'global' ? refGlobal : refGlobal.filter(function (l) { return l.aba === aba; });
      var origem = o.escopo === 'global' ? 'global' : 'aba';
      if (!ref.length) { ref = refGlobal; origem = 'global (aba sem motivo com volume mínimo)'; }
      var comCsat = ref.filter(function (l) { return l.csat !== null; });
      out[aba] = {
        fcr: quantil(ref.map(function (l) { return l.fcr; }), o.q, o.ponderado ? ref.map(function (l) { return l.v; }) : null),
        csat: comCsat.length ? quantil(comCsat.map(function (l) { return l.csat; }), o.q, o.ponderado ? comCsat.map(function (l) { return l.v; }) : null) : null,
        nRef: ref.length, origem: origem
      };
    });
    return out;
  }

  // ------------------------------------------------------- índice de oportunidade
  /**
   * Para cada motivo x aba:
   *   ganhoFcr  = volume x max(0, metaFcr  - fcr)   -> contatos a mais resolvidos no 1º contato
   *   ganhoCsat = volume x max(0, metaCsat - csat)  -> clientes a mais satisfeitos
   *   indice    = 100 x ( pesoFcr x ganhoFcr/ΣganhoFcr + (1-pesoFcr) x ganhoCsat/ΣganhoCsat )
   * O índice soma 100 na base inteira: lê-se como "% da oportunidade total".
   */
  function calcular(linhas, opcoes) {
    var o = Object.assign({}, PADRAO, opcoes || {});
    var m = metas(linhas, o);
    var res = [];
    linhas.forEach(function (l) {
      if (l.anomalia && !o.incluirAnomalia) return;
      var meta = m[l.aba];
      var gapF = Math.max(0, meta.fcr - l.fcr);
      var gapS = (l.csat !== null && meta.csat !== null) ? Math.max(0, meta.csat - l.csat) : 0;
      res.push(Object.assign({}, l, { metaFcr: meta.fcr, metaCsat: meta.csat, gapFcr: gapF, gapCsat: gapS, ganhoFcr: gapF * l.v, ganhoCsat: gapS * l.v }));
    });
    var totF = soma(res, function (x) { return x.ganhoFcr; }), totS = soma(res, function (x) { return x.ganhoCsat; });
    res.forEach(function (x) {
      x.indice = 100 * (o.pesoFcr * (totF ? x.ganhoFcr / totF : 0) + (1 - o.pesoFcr) * (totS ? x.ganhoCsat / totS : 0));
    });
    res.sort(function (a, b) { return (b.indice - a.indice) || (b.v - a.v); });
    res.forEach(function (x, i) { x.posicao = i + 1; });
    return { linhas: res, metas: m, totalGanhoFcr: totF, totalGanhoCsat: totS, opcoes: o };
  }

  /** Estabilidade: em quantos dos 60 cenários (2 escopos x 2 formas de quantil x 3 quantis x 5 pesos) o motivo fica no top 10. */
  function estabilidade(linhas, topN) {
    topN = topN || 10;
    var freq = {}, n = 0;
    ['aba', 'global'].forEach(function (escopo) {
      [true, false].forEach(function (ponderado) {
        [0.5, 0.75, 0.9].forEach(function (q) {
          [0, 0.25, 0.5, 0.75, 1].forEach(function (peso) {
            var r = calcular(linhas, { escopo: escopo, ponderado: ponderado, q: q, pesoFcr: peso });
            n++;
            r.linhas.slice(0, topN).forEach(function (x) { freq[x.id] = (freq[x.id] || 0) + 1; });
          });
        });
      });
    });
    return { cenarios: n, frequencia: freq };
  }

  // -------------------------------------------------------------- visões agregadas
  function porAba(linhas, calc) {
    var total = agregados(linhas);
    var semAnom = linhas.filter(function (l) { return !l.anomalia; });
    var totalSem = agregados(semAnom);
    var nomes = [];
    linhas.forEach(function (l) { if (nomes.indexOf(l.aba) < 0) nomes.push(l.aba); });
    return nomes.map(function (aba) {
      var todas = linhas.filter(function (l) { return l.aba === aba; });
      var sem = todas.filter(function (l) { return !l.anomalia; });
      var c = calc.linhas.filter(function (x) { return x.aba === aba; });
      var a = agregados(todas), s = agregados(sem);
      var ordenadas = todas.slice().sort(function (x, y) { return y.v - x.v; });
      var acc = 0, n80 = 0;
      for (var i = 0; i < ordenadas.length; i++) { acc += ordenadas[i].v; n80++; if (acc >= 0.8 * a.v) break; }
      return {
        aba: aba, motivos: todas.length, v: a.v, pctTotal: a.v / total.v, vSem: s.v, pctSem: totalSem.v ? s.v / totalSem.v : 0,
        fcr: a.fcr, csat: a.csat, fcrSem: s.fcr, csatSem: s.csat, temAnomalia: todas.length !== sem.length,
        metaFcr: calc.metas[aba].fcr, metaCsat: calc.metas[aba].csat, metaOrigem: calc.metas[aba].origem, nRef: calc.metas[aba].nRef,
        ganhoFcr: soma(c, function (x) { return x.ganhoFcr; }), ganhoCsat: soma(c, function (x) { return x.ganhoCsat; }),
        indice: soma(c, function (x) { return x.indice; }), n80: n80, top: c.slice(0, 5)
      };
    });
  }

  function transversal(linhas, calc) {
    var g = {};
    linhas.forEach(function (l) { (g[l.chave] = g[l.chave] || []).push(l); });
    var porId = {};
    (calc ? calc.linhas : []).forEach(function (x) { porId[x.id] = x; });
    return Object.keys(g).map(function (k) {
      var lst = g[k].slice().sort(function (a, b) { return b.v - a.v; });
      var relevantes = lst.filter(function (l) { return l.v >= VOLUME_MINIMO; });
      var a = agregados(lst);
      return {
        chave: k, motivo: lst[0].motivo, natureza: lst[0].natureza, anomalia: lst[0].anomalia, abas: lst.length, v: a.v, fcr: a.fcr, csat: a.csat,
        fcrMin: relevantes.length ? Math.min.apply(null, relevantes.map(function (l) { return l.fcr; })) : null,
        fcrMax: relevantes.length ? Math.max.apply(null, relevantes.map(function (l) { return l.fcr; })) : null,
        abasRelevantes: relevantes.length,
        indice: soma(lst, function (l) { return porId[l.id] ? porId[l.id].indice : 0; }),
        ganhoFcr: soma(lst, function (l) { return porId[l.id] ? porId[l.id].ganhoFcr : 0; }),
        ganhoCsat: soma(lst, function (l) { return porId[l.id] ? porId[l.id].ganhoCsat : 0; }),
        linhas: lst
      };
    }).sort(function (a, b) { return b.v - a.v; });
  }

  function porNatureza(linhas, calc) {
    var porId = {};
    calc.linhas.forEach(function (x) { porId[x.id] = x; });
    var sem = linhas.filter(function (l) { return !l.anomalia; });
    var totalV = soma(sem, function (l) { return l.v; });
    return Object.keys(NATUREZAS).map(function (cod) {
      var lst = sem.filter(function (l) { return l.natureza === cod; });
      var a = agregados(lst);
      return {
        codigo: cod, nome: NATUREZAS[cod].nome, alavanca: NATUREZAS[cod].alavanca, motivos: lst.length, v: a.v, pct: totalV ? a.v / totalV : 0,
        fcr: a.fcr, csat: a.csat,
        indice: soma(lst, function (l) { return porId[l.id] ? porId[l.id].indice : 0; }),
        ganhoFcr: soma(lst, function (l) { return porId[l.id] ? porId[l.id].ganhoFcr : 0; }),
        ganhoCsat: soma(lst, function (l) { return porId[l.id] ? porId[l.id].ganhoCsat : 0; }),
        principais: lst.slice().sort(function (x, y) { return y.v - x.v; }).slice(0, 5).map(function (l) { return l.motivo; }).filter(function (m, i, arr) { return arr.indexOf(m) === i; })
      };
    }).filter(function (n) { return n.v > 0; }).sort(function (a, b) { return b.v - a.v; });
  }

  function correlacoes(linhas) {
    var comCsat = linhas.filter(function (l) { return l.csat !== null; });
    function corte(nome, filtro) {
      var s = comCsat.filter(filtro);
      return { corte: nome, n: s.length, simples: pearson(s, false), ponderada: pearson(s, true) };
    }
    return [
      corte('Todas as linhas com CSAT', function () { return true; }),
      corte('Todas com CSAT, sem a anomalia', function (l) { return !l.anomalia; }),
      corte('Só linhas com 100+ contatos', function (l) { return l.v >= VOLUME_MINIMO; }),
      corte('100+ contatos, sem a anomalia', function (l) { return l.v >= VOLUME_MINIMO && !l.anomalia; }),
      corte('1.000+ contatos, sem a anomalia', function (l) { return l.v >= 1000 && !l.anomalia; })
    ];
  }

  function caudaLonga(linhas) {
    var total = soma(linhas, function (l) { return l.v; });
    return [10, 30, 100].map(function (lim) {
      var s = linhas.filter(function (l) { return l.v < lim; });
      return { limite: lim, linhas: s.length, pctLinhas: s.length / linhas.length, pctVolume: soma(s, function (l) { return l.v; }) / total };
    });
  }

  /** Cenário: capturar uma fração do gap nos N primeiros do ranking. */
  function cenario(linhas, calc, topN, fracao) {
    var sem = agregados(linhas.filter(function (l) { return !l.anomalia; }));
    var alvo = calc.linhas.slice(0, topN);
    var gf = soma(alvo, function (x) { return x.ganhoFcr; }) * fracao;
    var gs = soma(alvo, function (x) { return x.ganhoCsat; }) * fracao;
    return {
      topN: topN, fracao: fracao, ganhoFcr: gf, ganhoCsat: gs, fcrAntes: sem.fcr, fcrDepois: sem.fcr + gf / sem.v,
      csatAntes: sem.csat, csatDepois: sem.csat + gs / sem.vCsat, pctIndice: soma(alvo, function (x) { return x.indice; })
    };
  }

  // --------------------------------------------------- funções usadas pelo assistente
  function localizar(linhas, aba, motivo) {
    var ka = normalizar(aba || ''), km = normalizar(motivo || '');
    var doAba = linhas.filter(function (l) { return !ka || normalizar(l.aba) === ka || normalizar(l.aba).replace(/^(bu|app) /, '') === ka.replace(/^(bu|app) /, ''); });
    var exato = doAba.filter(function (l) { return l.chave === km; });
    if (exato.length) return exato;
    return doAba.filter(function (l) { return km && l.chave.indexOf(km) >= 0; });
  }

  /** Consulta determinística à base tratada (ferramenta `consultar_base`). */
  function consultar(linhas, calc, f) {
    f = f || {};
    var porId = {};
    calc.linhas.forEach(function (x) { porId[x.id] = x; });
    var avisos = [];
    var abasFiltro = (f.abas || []).map(normalizar);
    var busca = f.busca ? normalizar(f.busca) : '';
    var termos = busca ? busca.split(' ').filter(Boolean) : [];
    function passa(l) {
      if (abasFiltro.length && abasFiltro.indexOf(normalizar(l.aba)) < 0) return false;
      if (f.natureza && l.natureza !== f.natureza) return false;
      if (f.volume_minimo && l.v < f.volume_minimo) return false;
      if (termos.length && !termos.every(function (t) { return l.chave.indexOf(t) >= 0; })) return false;
      return true;
    }
    function anomaliaEntra(l) { return Boolean(f.incluir_solicitacao_emprestimo || (busca && l.chave.indexOf(busca) >= 0)); }
    var excluidas = linhas.filter(function (l) { return l.anomalia && !anomaliaEntra(l) && passa(l); });
    var sel = linhas.filter(function (l) { return passa(l) && (!l.anomalia || anomaliaEntra(l)); }).map(function (l) {
      var c = porId[l.id];
      return Object.assign({}, l, c ? { metaFcr: c.metaFcr, metaCsat: c.metaCsat, ganhoFcr: c.ganhoFcr, ganhoCsat: c.ganhoCsat, indice: c.indice, posicao: c.posicao }
        : { metaFcr: calc.metas[l.aba].fcr, metaCsat: calc.metas[l.aba].csat, ganhoFcr: null, ganhoCsat: null, indice: null, posicao: null });
    });
    // distância até a meta com os valores EXATOS (subtrair taxas e metas já arredondadas erra 0,1 p.p.)
    function distFcr(l) { return l.anomalia ? null : l.metaFcr - l.fcr; }
    function distCsat(l) { return (l.anomalia || l.csat === null || l.metaCsat === null) ? null : l.metaCsat - l.csat; }
    var campo = { volume: 'v', fcr: 'fcr', csat: 'csat', ganho_fcr: 'ganhoFcr', ganho_csat: 'ganhoCsat', indice: 'indice' }[f.ordenar_por || 'indice'] || 'indice';
    var sinal = (f.ordem === 'asc') ? 1 : -1;
    var agrupar = f.agrupar_por || 'nenhum';
    function totais(lst) {
      var a = agregados(lst);
      return {
        volume: a.v, fcr_ponderado: a.fcr, csat_ponderado: a.csat,
        ganho_fcr: soma(lst, function (x) { return x.ganhoFcr || 0; }), ganho_csat: soma(lst, function (x) { return x.ganhoCsat || 0; }),
        indice: soma(lst, function (x) { return x.indice || 0; })
      };
    }
    var resumo = Object.assign({ linhas_encontradas: sel.length }, totais(sel));
    if (excluidas.length) avisos.push('"Solicitação de Empréstimo" ficou de fora, como no índice (' + soma(excluidas, function (l) { return l.v; }) + ' contatos): volumes e taxas são do volume de serviço. Para incluir, use incluir_solicitacao_emprestimo.');
    if (sel.some(function (l) { return l.anomalia; })) avisos.push('Inclui "Solicitação de Empréstimo" (resolução 100% e CSAT perto de zero): indicadores não confiáveis, tratados à parte na análise.');
    if (sel.some(function (l) { return l.csat === null; })) avisos.push('A aba "Cartões Múltiplos" não tem coluna de CSAT: ausência de medição, não é CSAT zero.');
    if (!sel.length) avisos.push('Nenhuma linha encontrada com esses filtros. Não invente dados: informe que não consta na base.');
    var limite = Math.max(1, Math.min(50, f.limite || 10));
    function ordena(lst, c) {
      return lst.slice().sort(function (x, y) {
        var vx = x[c], vy = y[c];
        if (vx === null || vx === undefined) return 1;
        if (vy === null || vy === undefined) return -1;
        return sinal * (vx - vy) || (y.v - x.v);
      });
    }
    var itens, devolvidas;
    if (agrupar === 'nenhum') {
      devolvidas = ordena(sel, campo).slice(0, limite);
      itens = devolvidas.map(function (l) {
        if (l.v < VOLUME_MINIMO && avisos.indexOf('baixo') < 0) { avisos.push('baixo'); }
        return {
          aba: l.aba, motivo: l.motivo, atendidas: l.v, fcr: l.fcr, csat: l.csat, meta_fcr: l.metaFcr, meta_csat: l.metaCsat,
          dist_meta_fcr: distFcr(l), dist_meta_csat: distCsat(l),
          ganho_fcr: l.ganhoFcr, ganho_csat: l.ganhoCsat, indice: l.indice, posicao_no_ranking: l.posicao,
          tipo_demanda: NATUREZAS[l.natureza].nome, baixo_volume: l.v < VOLUME_MINIMO
        };
      });
    } else {
      var chaveDe = { aba: function (l) { return l.aba; }, motivo: function (l) { return l.motivo; }, natureza: function (l) { return NATUREZAS[l.natureza].nome; } }[agrupar];
      var grupos = {};
      sel.forEach(function (l) { var k = agrupar === 'motivo' ? l.chave : chaveDe(l); (grupos[k] = grupos[k] || []).push(l); });
      var lista = Object.keys(grupos).map(function (k) {
        var lst = grupos[k], ag = agregados(lst);
        var item = {
          grupo: chaveDe(lst[0]), lst: lst, linhas: lst.length, v: ag.v, fcr: ag.fcr, csat: ag.csat,
          ganhoFcr: soma(lst, function (x) { return x.ganhoFcr || 0; }), ganhoCsat: soma(lst, function (x) { return x.ganhoCsat || 0; }),
          indice: soma(lst, function (x) { return x.indice || 0; })
        };
        if (agrupar === 'motivo') {
          item.por_aba = lst.slice().sort(function (x, y) { return y.v - x.v; }).map(function (l) {
            return {
              aba: l.aba, atendidas: l.v, parte_do_volume_do_motivo: ag.v ? l.v / ag.v : null,
              fcr: l.fcr, csat: l.csat, meta_fcr: l.metaFcr, meta_csat: l.metaCsat,
              dist_meta_fcr: distFcr(l), dist_meta_csat: distCsat(l), ganho_fcr: l.ganhoFcr, ganho_csat: l.ganhoCsat,
              indice: l.indice, parte_do_indice_do_motivo: item.indice ? (l.indice || 0) / item.indice : null,
              posicao_no_ranking: l.posicao, baixo_volume: l.v < VOLUME_MINIMO
            };
          });
        }
        if (agrupar === 'aba') { var m = calc.metas[lst[0].aba]; item.meta_fcr = m.fcr; item.meta_csat = m.csat; item.meta_global = m.origem !== 'aba'; }
        return item;
      });
      var gruposDevolvidos = ordena(lista, campo).slice(0, limite);
      devolvidas = [].concat.apply([], gruposDevolvidos.map(function (g) { return g.lst; }));
      itens = gruposDevolvidos.map(function (g) {
        var o = { grupo: g.grupo, linhas: g.linhas, atendidas: g.v, fcr_ponderado: g.fcr, csat_ponderado: g.csat, ganho_fcr: g.ganhoFcr, ganho_csat: g.ganhoCsat, indice: g.indice };
        if (agrupar === 'aba') { o.meta_fcr = g.meta_fcr; o.meta_csat = g.meta_csat; }
        if (g.por_aba) o.por_aba = g.por_aba;
        if (g.v < VOLUME_MINIMO || g.meta_global) o.baixo_volume = true;
        return o;
      });
      var fracos = gruposDevolvidos.filter(function (g) { return g.v < VOLUME_MINIMO || g.meta_global; }).map(function (g) { return g.grupo + ' (' + g.v + ' contatos)'; });
      if (fracos.length) avisos.push('Volume baixo demais para comparar taxas: ' + fracos.slice(0, 5).join(', ') + (fracos.length > 5 ? ' e mais ' + (fracos.length - 5) : '') + '. Deixe fora das comparações e diga isso.');
    }
    var iBaixo = avisos.indexOf('baixo');
    if (iBaixo >= 0) avisos[iBaixo] = 'Há linhas com menos de ' + VOLUME_MINIMO + ' contatos: a taxa delas é instável (poucos casos) e não deve sustentar conclusões.';
    var somaItens = Object.assign({ itens: itens.length, linhas: devolvidas.length }, totais(devolvidas));
    somaItens.parte_do_volume_do_filtro = resumo.volume ? somaItens.volume / resumo.volume : null;
    somaItens.parte_do_indice_do_filtro = resumo.indice ? somaItens.indice / resumo.indice : null;
    return { filtros: f, resumo: resumo, soma_dos_itens: somaItens, itens: itens, avisos: avisos };
  }

  /**
   * Simulação "e se" (ferramenta `simular_melhoria`). Alvos em fração (0-1).
   * Por alvo: indicadores = 'fcr' | 'csat' | 'ambos' diz o que muda; o que não muda fica no valor atual.
   * Padrão: muda o indicador que tem alvo informado; sem alvo informado, muda os dois.
   * Sem alvo, vai até a meta P75 EXATA da aba, ou fecha só `fracao_da_distancia` (0-1) da distância até ela.
   * "Solicitação de Empréstimo" não é simulada: o CSAT perto de zero levaria a contas sem sentido (CSAT acima de 100%).
   */
  function simular(linhas, calc, alvos, opcoes) {
    opcoes = opcoes || {};
    var taxaRecontato = opcoes.recontatosPorNaoResolvido === undefined ? 1 : opcoes.recontatosPorNaoResolvido;
    var sem = linhas.filter(function (l) { return !l.anomalia; });
    var totalSem = agregados(sem), totalCom = agregados(linhas);
    var itens = [], erros = [], vistos = {};
    function informado(x) { return x !== null && x !== undefined; }
    function pctTexto(x) { return String(arredondar(100 * x, 1)).replace('.', ','); }
    (alvos || []).forEach(function (alvo) {
      var achadas = localizar(linhas, alvo.aba, alvo.motivo);
      if (!achadas.length) { erros.push('Não encontrei "' + alvo.motivo + '"' + (alvo.aba ? ' na aba "' + alvo.aba + '"' : '') + ' na base.'); return; }
      if (achadas.length > 1 && !alvo.aba) {
        var exatas = achadas.filter(function (l) { return l.chave === normalizar(alvo.motivo); });
        if (exatas.length) achadas = exatas;
      }
      if (achadas.some(function (l) { return l.anomalia; })) {
        erros.push('"Solicitação de Empréstimo" não é simulada: resolução de 100% e CSAT perto de zero parecem erro de medição. Para o efeito desse motivo nos indicadores, use os números com e sem ele no RESUMO.');
        achadas = achadas.filter(function (l) { return !l.anomalia; });
      }
      var temF = informado(alvo.fcr_alvo), temS = informado(alvo.csat_alvo);
      var ind = alvo.indicadores || (temF && !temS ? 'fcr' : (temS && !temF ? 'csat' : 'ambos'));
      var mudaF = temF || ind !== 'csat', mudaS = temS || ind !== 'fcr';   // alvo informado sempre muda o indicador
      var fr = informado(alvo.fracao_da_distancia) ? alvo.fracao_da_distancia : 1;
      achadas.forEach(function (l) {
        if (vistos[l.id]) { erros.push('"' + l.motivo + '" (' + l.aba + ') apareceu mais de uma vez; simulei uma vez só.'); return; }
        vistos[l.id] = true;
        var meta = calc.metas[l.aba];
        var nomeMeta = meta.origem === 'aba' ? 'meta P75 da aba' : 'meta P75 de toda a base (aba sem motivo com 100 contatos)';
        function alvoDe(atual, metaX, tem, valor, muda) {
          if (atual === null) return { alvo: null, origem: 'aba sem CSAT' };
          if (!muda) return { alvo: atual, origem: 'mantido no valor atual' };
          if (tem) return { alvo: valor, origem: 'informado' };
          if (metaX === null || atual >= metaX) return { alvo: atual, origem: 'já está na meta ou acima: mantido' };
          if (fr >= 1) return { alvo: metaX, origem: nomeMeta };
          return { alvo: atual + fr * (metaX - atual), origem: 'fecha ' + pctTexto(fr) + '% da distância até a ' + nomeMeta };
        }
        var aF = alvoDe(l.fcr, meta.fcr, temF, alvo.fcr_alvo, mudaF), aS = alvoDe(l.csat, meta.csat, temS, alvo.csat_alvo, mudaS);
        var doAba = agregados(sem.filter(function (x) { return x.aba === l.aba; }));
        var dF = (aF.alvo - l.fcr) * l.v, dS = aS.alvo === null ? null : (aS.alvo - l.csat) * l.v;
        itens.push({
          aba: l.aba, motivo: l.motivo, atendidas: l.v, anomalia: false, baixo_volume: l.v < VOLUME_MINIMO,
          meta_fcr: meta.fcr, meta_csat: meta.csat,
          dist_meta_fcr: meta.fcr - l.fcr, dist_meta_csat: (l.csat === null || meta.csat === null) ? null : meta.csat - l.csat,
          fcr_atual: l.fcr, fcr_alvo: aF.alvo, fcr_alvo_origem: aF.origem,
          csat_atual: l.csat, csat_alvo: aS.alvo, csat_alvo_origem: aS.origem,
          contatos_a_mais_resolvidos: dF, clientes_a_mais_satisfeitos: dS,
          recontatos_evitados_estimados: dF * taxaRecontato,
          impacto_fcr_da_aba_pp: doAba.v ? 100 * dF / doAba.v : null,
          impacto_csat_da_aba_pp: (dS === null || !doAba.vCsat) ? null : 100 * dS / doAba.vCsat,
          impacto_fcr_total_pp: 100 * dF / totalSem.v,
          impacto_csat_total_pp: dS === null ? null : 100 * dS / totalSem.vCsat
        });
      });
    });
    // efeito combinado por aba: evita que o modelo some impactos arredondados de cada motivo
    var nomesAbas = [];
    itens.forEach(function (i) { if (nomesAbas.indexOf(i.aba) < 0) nomesAbas.push(i.aba); });
    var porAbaSim = nomesAbas.map(function (aba) {
      var doAba = agregados(sem.filter(function (x) { return x.aba === aba; }));
      var its = itens.filter(function (i) { return i.aba === aba; });
      var dF = soma(its, function (i) { return i.contatos_a_mais_resolvidos; }), dS = soma(its, function (i) { return i.clientes_a_mais_satisfeitos || 0; });
      return {
        aba: aba, motivos: its.length, fcr_antes: doAba.fcr, fcr_depois: doAba.fcr + dF / doAba.v,
        csat_antes: doAba.csat, csat_depois: doAba.csat === null ? null : doAba.csat + dS / doAba.vCsat
      };
    });
    var tF = soma(itens, function (i) { return i.contatos_a_mais_resolvidos; });
    var tS = soma(itens, function (i) { return i.clientes_a_mais_satisfeitos || 0; });
    return {
      itens: itens, erros: erros, por_aba: porAbaSim,
      total: {
        contatos_a_mais_resolvidos: tF, clientes_a_mais_satisfeitos: tS, recontatos_evitados_estimados: tF * taxaRecontato,
        fcr_agregado_antes: totalSem.fcr, fcr_agregado_depois: totalSem.fcr + tF / totalSem.v,
        csat_agregado_antes: totalSem.csat, csat_agregado_depois: totalSem.csat + tS / totalSem.vCsat
      },
      premissas: [
        'Antes e depois calculados no volume de serviço, sem "Solicitação de Empréstimo".',
        'Volumes do período da base (a planilha não informa o período).',
        'Sem alvo informado, o indicador vai até a meta P75 exata da aba (na BU Investimentos, a meta de toda a base). O indicador que não muda fica no valor atual.',
        'Recontatos evitados: premissa de ' + taxaRecontato + ' recontato por contato não resolvido. Isso não é dado da base.'
      ],
      referencia: { volume_total_com_anomalia: totalCom.v, volume_total_sem_anomalia: totalSem.v }
    };
  }

  return {
    CHAVE_ANOMALIA: CHAVE_ANOMALIA, VOLUME_MINIMO: VOLUME_MINIMO, PADRAO: PADRAO, NATUREZAS: NATUREZAS,
    normalizar: normalizar, arredondar: arredondar, quantil: quantil, pearson: pearson, mediaPonderada: mediaPonderada, soma: soma,
    classificarNatureza: classificarNatureza, tratar: tratar, agregados: agregados, metas: metas, calcular: calcular,
    estabilidade: estabilidade, porAba: porAba, transversal: transversal, porNatureza: porNatureza, correlacoes: correlacoes,
    caudaLonga: caudaLonga, cenario: cenario, localizar: localizar, consultar: consultar, simular: simular
  };
});
