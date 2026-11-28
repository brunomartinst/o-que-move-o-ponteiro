/* api.js: cliente da Messages API da Anthropic para o navegador: fetch + streaming (SSE) + laço de ferramentas.
   Decisões (explicadas na etapa 4 do artefato):
   - HTTP direto, sem SDK: a página não carrega NENHUM script de terceiros no mesmo contexto em que a chave é digitada.
   - A chave nunca sai deste módulo a não ser no cabeçalho x-api-key enviado a api.anthropic.com (a CSP impede outro destino).
   - `fetchImpl` é injetável: os testes em Node simulam a API sem rede e sem chave. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ClienteAnthropic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var URL_API = 'https://api.anthropic.com/v1/messages';
  var VERSAO_API = '2026-10-21';
  var BETA_FALLBACK = 'server-side-fallback-2026-07-01';
  var MAX_TOKENS = 16000;
  var MAX_ITERACOES = 6; // voltas modelo -> ferramenta -> modelo por pergunta

  // Preços em US$ por milhão de tokens (tabela pública consultada em nov/2026), usados só para a ESTIMATIVA de custo na tela.
  var MODELOS = [
    { id: 'claude-opus-5-5', nome: 'Claude Opus 5.5', nota: 'padrão, o mais capaz', fallback: true, preco: { entrada: 4, saida: 20, cacheLeitura: 0.20, cacheEscrita: 5 } },
    { id: 'claude-sonnet-5-5', nome: 'Claude Sonnet 5.5', nota: 'intermediário', fallback: true, preco: { entrada: 2, saida: 10, cacheLeitura: 0.10, cacheEscrita: 2.5 } },
    { id: 'claude-haiku-5-5', nome: 'Claude Haiku 5.5', nota: 'mais rápido e barato', fallback: false, preco: { entrada: 0.10, saida: 0.50, cacheLeitura: 0.01, cacheEscrita: 0.125 } }
  ];
  function modeloPorId(id) { for (var i = 0; i < MODELOS.length; i++) if (MODELOS[i].id === id) return MODELOS[i]; return MODELOS[0]; }

  // ------------------------------------------------------------------ erros
  function ErroApi(status, tipo, mensagem, extra) {
    this.name = 'ErroApi'; this.status = status; this.tipo = tipo; this.message = mensagem || tipo || 'Erro na API';
    this.requestId = extra && extra.requestId || null; this.retryAfter = extra && extra.retryAfter || null;
  }
  ErroApi.prototype = Object.create(Error.prototype);
  ErroApi.prototype.constructor = ErroApi;

  async function erroDeResposta(resp) {
    var texto = '';
    try { texto = await resp.text(); } catch (e) { /* corpo ilegível */ }
    var tipo = 'http_' + resp.status, mensagem = texto.slice(0, 500), requestId = null;
    try {
      var j = JSON.parse(texto);
      if (j && j.error) { tipo = j.error.type || tipo; mensagem = j.error.message || mensagem; }
      requestId = j && j.request_id || null;
    } catch (e) { /* não era JSON */ }
    var ra = resp.headers && resp.headers.get ? resp.headers.get('retry-after') : null;
    return new ErroApi(resp.status, tipo, mensagem, { requestId: requestId, retryAfter: ra ? Number(ra) : null });
  }

  /** Mensagem em português para quem está usando a página (nunca inclui a chave). */
  function mensagemAmigavel(e) {
    if (e && e.name === 'AbortError') return 'Resposta interrompida.';
    if (!(e instanceof ErroApi)) return 'Não consegui falar com api.anthropic.com. Verifique a conexão; redes corporativas e extensões de navegador às vezes bloqueiam esse endereço.';
    var m = e.message || '';
    if (e.tipo === 'limite_do_servidor') return 'Muitas perguntas em pouco tempo. Espere um minuto e tente de novo.';
    if (e.tipo === 'servidor_sem_chave' || e.tipo === 'servidor_indisponivel') return 'O assistente publicado está fora do ar agora. Tente mais tarde ou use a opção de informar a sua própria chave.';
    if (e.tipo === 'origem_nao_permitida') return 'Esta cópia da página não está autorizada a usar o assistente publicado. Abra a página publicada ou use a opção de informar a sua própria chave.';
    if (e.tipo === 'conversa_longa') return 'A conversa ficou longa demais. Comece uma nova conversa.';
    if (e.status === 401) return 'A API recusou a chave (401). Confira se colou a chave inteira e se ela não foi revogada.';
    if (e.status === 403) return 'Esta chave não tem permissão para este modelo ou recurso (403). Tente outro modelo.';
    if (e.status === 404) return 'Modelo não encontrado para esta conta (404). Escolha outro modelo na lista.';
    if (e.status === 402 || /credit balance|billing/i.test(m)) return 'A conta desta chave está sem créditos. Adicione créditos no Console da Anthropic e tente de novo.';
    if (e.status === 429) return 'Limite de uso atingido (429). Aguarde um pouco e envie de novo.' + (/spend/i.test(m) ? ' Parece ser o limite de gasto mensal da conta.' : '');
    if (e.status === 529 || e.status >= 500 || e.tipo === 'overloaded_error') return 'A API da Anthropic está sobrecarregada ou instável agora. Tente novamente em instantes.';
    if (e.status === 413) return 'A requisição ficou grande demais. Comece uma nova conversa.';
    if (e.status === 400) return 'A API recusou a requisição (400): ' + m;
    if (e.tipo === 'stream_incompleto') return 'A resposta foi cortada antes do fim (conexão interrompida). Envie de novo.';
    return 'Erro da API' + (e.status ? ' (' + e.status + ')' : '') + ': ' + m;
  }

  // ------------------------------------------------------------- requisição
  function semCampo(obj, campo) { var c = {}; Object.keys(obj).forEach(function (k) { if (k !== campo) c[k] = obj[k]; }); return c; }

  /** Corpo da requisição. `compativel` = versão sem os recursos opcionais, usada só se a API recusar a versão completa. */
  function montarCorpo(p, compativel) {
    var modelo = modeloPorId(p.modelo);
    var corpo = {
      model: modelo.id,
      max_tokens: p.maxTokens || MAX_TOKENS,
      stream: true,
      // base de conhecimento: prefixo estável -> entra no cache de prompt (leituras custam uma fração do preço)
      system: [{ type: 'text', text: p.system, cache_control: { type: 'ephemeral' } }],
      tools: p.ferramentas.map(function (f) { return compativel ? semCampo(f, 'eager_input_streaming') : f; }),
      messages: p.mensagens
    };
    if (!compativel) {
      corpo.cache_control = { type: 'ephemeral' };        // cache automático do histórico da conversa
      corpo.output_config = { effort: 'medium' };          // profundidade de raciocínio fixada (não varia por requisição)
      if (modelo.fallback) corpo.fallbacks = 'default';    // se o classificador de segurança recusar, a própria API tenta o modelo substituto
    }
    return corpo;
  }
  function cabecalhos(chave, corpo) {
    var h = {
      'content-type': 'application/json',
      'x-api-key': chave,
      'anthropic-version': VERSAO_API,
      'anthropic-dangerous-direct-browser-access': 'true' // obrigatório para chamadas feitas direto do navegador (CORS)
    };
    if (corpo.fallbacks) h['anthropic-beta'] = BETA_FALLBACK;
    return h;
  }

  // ------------------------------------------------------------------ SSE
  async function lerSSE(resposta, aoEvento) {
    var leitor = resposta.body.getReader(), dec = new TextDecoder('utf-8'), buf = '';
    for (;;) {
      var r = await leitor.read();
      if (r.done) break;
      buf = (buf + dec.decode(r.value, { stream: true })).replace(/\r\n/g, '\n');
      var i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        var bloco = buf.slice(0, i);
        buf = buf.slice(i + 2);
        var dados = bloco.split('\n').filter(function (l) { return l.indexOf('data:') === 0; })
          .map(function (l) { return l.slice(5).replace(/^ /, ''); }).join('\n');
        if (!dados) continue;
        var ev;
        try { ev = JSON.parse(dados); } catch (e) { continue; }
        aoEvento(ev);
      }
    }
  }

  /** Para onde vai a requisição. Com `p.servidor`, o navegador manda só a conversa: prompt, ferramentas,
      modelo e chave ficam na função de servidor. Sem ele, chama a API direto com a chave informada na tela. */
  function requisicao(p, compativel) {
    if (p.servidor) return { url: p.servidor, cabecalhos: { 'content-type': 'application/json' }, corpo: { messages: p.mensagens } };
    var corpo = montarCorpo(p, compativel);
    return { url: URL_API, cabecalhos: cabecalhos(p.chave, corpo), corpo: corpo };
  }

  /** Uma chamada à API: devolve a mensagem completa reconstruída a partir do stream. */
  async function umaResposta(p, req, emitir) {
    var resp = await p.fetchImpl(req.url, { method: 'POST', headers: req.cabecalhos, body: JSON.stringify(req.corpo), signal: p.sinal });
    if (!resp.ok) throw await erroDeResposta(resp);
    var msg = { id: null, model: null, content: [], stop_reason: null, stop_details: null, usage: {}, invalidos: {} };
    var jsonParcial = {}, erroNoStream = null;
    await lerSSE(resp, function (ev) {
      var b, d;
      switch (ev.type) {
        case 'message_start':
          msg.id = ev.message.id; msg.model = ev.message.model; msg.usage = Object.assign({}, ev.message.usage || {});
          break;
        case 'content_block_start':
          msg.content[ev.index] = JSON.parse(JSON.stringify(ev.content_block));
          if (ev.content_block.type === 'tool_use') jsonParcial[ev.index] = '';
          if (ev.content_block.type === 'text' && ev.content_block.text) emitir({ tipo: 'texto', delta: ev.content_block.text });
          if (ev.content_block.type === 'fallback') emitir({ tipo: 'fallback', de: ev.content_block.from && ev.content_block.from.model, para: ev.content_block.to && ev.content_block.to.model });
          break;
        case 'content_block_delta':
          b = msg.content[ev.index]; d = ev.delta || {};
          if (!b) break;
          if (d.type === 'text_delta') { b.text = (b.text || '') + d.text; emitir({ tipo: 'texto', delta: d.text }); }
          else if (d.type === 'input_json_delta') jsonParcial[ev.index] = (jsonParcial[ev.index] || '') + d.partial_json;
          else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking;
          else if (d.type === 'signature_delta') b.signature = d.signature;
          break;
        case 'content_block_stop':
          b = msg.content[ev.index];
          if (b && b.type === 'tool_use') {
            var bruto = jsonParcial[ev.index] || '';
            try { b.input = bruto.trim() ? JSON.parse(bruto) : {}; }
            catch (e) { b.input = {}; msg.invalidos[b.id] = bruto; } // JSON inválido: não executa; devolve o erro ao modelo
          }
          break;
        case 'message_delta':
          if (ev.delta) { if (ev.delta.stop_reason) msg.stop_reason = ev.delta.stop_reason; if (ev.delta.stop_details) msg.stop_details = ev.delta.stop_details; }
          if (ev.usage) Object.assign(msg.usage, ev.usage);
          break;
        case 'error':
          erroNoStream = new ErroApi(0, ev.error && ev.error.type || 'erro_no_stream', ev.error && ev.error.message || 'Erro durante o streaming');
          break;
        default: break; // ping, message_stop e tipos futuros
      }
    });
    if (erroNoStream) throw erroNoStream;
    if (!msg.stop_reason) throw new ErroApi(0, 'stream_incompleto', 'A resposta terminou sem stop_reason.');
    msg.content = msg.content.filter(Boolean);
    return msg;
  }

  // ------------------------------------------------- histórico e ferramentas
  function ultimaFronteira(content) { var u = -1; content.forEach(function (b, i) { if (b.type === 'fallback') u = i; }); return u; }

  /** Blocos que voltam para a API no próximo turno. O histórico é só-acréscimo: blocos de raciocínio voltam intactos.
      Única exceção documentada: depois de um fallback no meio da resposta, o que veio ANTES da fronteira volta só como texto. */
  function blocosParaEcoar(content) {
    var u = ultimaFronteira(content);
    return content.filter(function (b, i) {
      if (b.type === 'text' && !b.text) return false;                    // a API rejeita bloco de texto vazio
      if (i < u) return b.type === 'text' || b.type === 'fallback';
      return true;
    });
  }
  function ferramentasExecutaveis(content) {
    var u = ultimaFronteira(content);
    return content.filter(function (b, i) { return i > u && b.type === 'tool_use'; });
  }

  function novoUso() { return { entrada: 0, cacheEscrita: 0, cacheLeitura: 0, saida: 0, requisicoes: 0 }; }
  function somarUso(total, u) {
    total.entrada += u.input_tokens || 0; total.cacheEscrita += u.cache_creation_input_tokens || 0;
    total.cacheLeitura += u.cache_read_input_tokens || 0; total.saida += u.output_tokens || 0; total.requisicoes += 1;
    return total;
  }
  function custoEstimado(uso, idModelo) {
    var p = modeloPorId(idModelo).preco;
    return (uso.entrada * p.entrada + uso.cacheEscrita * p.cacheEscrita + uso.cacheLeitura * p.cacheLeitura + uso.saida * p.saida) / 1e6;
  }

  function esperar(ms, sinal) {
    return new Promise(function (resolve, reject) {
      if (sinal && sinal.aborted) { reject(erroAbort()); return; }
      var t = setTimeout(function () { if (sinal) sinal.removeEventListener('abort', aoAbortar); resolve(); }, ms);
      function aoAbortar() { clearTimeout(t); reject(erroAbort()); }
      if (sinal) sinal.addEventListener('abort', aoAbortar, { once: true });
    });
  }
  function erroAbort() { var e = new Error('Abortado'); e.name = 'AbortError'; return e; }
  function repetivel(e) { return e instanceof ErroApi && (e.status === 429 || e.status === 529 || (e.status >= 500 && e.status < 600) || e.tipo === 'overloaded_error'); }

  /**
   * Conduz UMA pergunta do usuário até a resposta final, executando as ferramentas que o modelo pedir.
   * `p.mensagens` é o histórico da conversa e recebe os novos turnos (só-acréscimo). Em caso de erro, quem chama desfaz o turno.
   */
  async function conversar(p) {
    var emitir = p.aoEvento || function () {};
    var uso = novoUso(), texto = '', chamadas = [], compativel = !!p.compativel, modeloFinal = null, esperas = p.esperas || [1500, 4000];
    var limite = p.maxIteracoes || MAX_ITERACOES;
    for (var it = 0; it < limite; it++) {
      var msg = null, tentativa = 0, emitiuTexto = false;
      var emitirMarcando = function (ev) {
        if (ev.tipo === 'texto') { if (!emitiuTexto && texto) texto += '\n\n'; emitiuTexto = true; texto += ev.delta; }
        emitir(ev);
      };
      for (;;) {
        try {
          msg = await umaResposta(p, requisicao(p, compativel), emitirMarcando);
          break;
        } catch (e) {
          if (e && e.name === 'AbortError') throw e;
          // A API recusou algum recurso opcional? Tenta UMA vez no formato básico antes de desistir.
          if (!p.servidor && !compativel && e instanceof ErroApi && e.status === 400 && e.tipo === 'invalid_request_error' && !emitiuTexto) {
            compativel = true; emitir({ tipo: 'modo_compativel', motivo: e.message }); continue;
          }
          if (repetivel(e) && tentativa < esperas.length && !emitiuTexto) {
            var ms = (e.retryAfter && e.retryAfter <= 30) ? e.retryAfter * 1000 : esperas[tentativa];
            tentativa++; emitir({ tipo: 'aguardando', segundos: Math.round(ms / 1000), status: e.status });
            await esperar(ms, p.sinal); continue;
          }
          throw e;
        }
      }
      somarUso(uso, msg.usage); modeloFinal = msg.model;
      emitir({ tipo: 'uso', uso: uso, modelo: msg.model });

      if (msg.stop_reason === 'refusal') {
        return { texto: texto, parada: 'refusal', detalhe: msg.stop_details, uso: uso, modelo: modeloFinal, chamadas: chamadas, compativel: compativel, turnoGravado: false };
      }
      var eco = blocosParaEcoar(msg.content);
      if (!eco.length) throw new ErroApi(0, 'resposta_vazia', 'O modelo devolveu uma resposta vazia.');
      p.mensagens.push({ role: 'assistant', content: eco });

      var pedidos = ferramentasExecutaveis(msg.content);
      if (pedidos.length && (msg.stop_reason === 'tool_use' || msg.stop_reason === 'max_tokens')) {
        var cortado = msg.stop_reason === 'max_tokens';
        var resultados = pedidos.map(function (b) {
          if (cortado) return { type: 'tool_result', tool_use_id: b.id, is_error: true, content: 'A chamada foi cortada pelo limite de tokens antes de terminar. Refaça com uma entrada menor.' };
          if (Object.prototype.hasOwnProperty.call(msg.invalidos, b.id)) return { type: 'tool_result', tool_use_id: b.id, is_error: true, content: JSON.stringify({ INVALID_JSON: msg.invalidos[b.id] }) };
          emitir({ tipo: 'ferramenta_inicio', id: b.id, nome: b.name, input: b.input });
          var r = p.executar(b.name, b.input);
          chamadas.push({ nome: b.name, input: b.input, rotulo: r.rotulo, erro: !!r.erro });
          emitir({ tipo: 'ferramenta_fim', id: b.id, nome: b.name, input: b.input, rotulo: r.rotulo, erro: !!r.erro, conteudo: r.conteudo });
          var tr = { type: 'tool_result', tool_use_id: b.id, content: r.conteudo };
          if (r.erro) tr.is_error = true;
          return tr;
        });
        p.mensagens.push({ role: 'user', content: resultados }); // todos os resultados em UMA mensagem
        continue;
      }
      return { texto: texto, parada: msg.stop_reason, uso: uso, modelo: modeloFinal, chamadas: chamadas, compativel: compativel, turnoGravado: true };
    }
    // estourou o limite de voltas: o histórico terminaria num resultado de ferramenta sem resposta; quem chama desfaz o turno
    return { texto: texto, parada: 'limite_de_iteracoes', uso: uso, modelo: modeloFinal, chamadas: chamadas, compativel: compativel, turnoGravado: false };
  }

  return {
    URL_API: URL_API, VERSAO_API: VERSAO_API, BETA_FALLBACK: BETA_FALLBACK, MODELOS: MODELOS, MAX_TOKENS: MAX_TOKENS,
    ErroApi: ErroApi, conversar: conversar, montarCorpo: montarCorpo, cabecalhos: cabecalhos, requisicao: requisicao, mensagemAmigavel: mensagemAmigavel,
    custoEstimado: custoEstimado, novoUso: novoUso, blocosParaEcoar: blocosParaEcoar, ferramentasExecutaveis: ferramentasExecutaveis
  };
});
