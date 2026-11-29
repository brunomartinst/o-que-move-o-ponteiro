/* chat.js: interface do assistente (etapa 4).
   Dois modos de conversa:
   - servidor (padrão): a página manda só a conversa para a função de servidor, que tem a chave do autor.
     Quem usa não digita nada.
   - chave própria (opcional): a pessoa informa uma chave e a chamada sai direto do navegador para a API.
     Essa chave fica só na variável `chave` deste módulo. Não vai para localStorage, sessionStorage,
     cookie, URL nem console, e o campo é limpo assim que ela é aceita. Recarregou a página, sumiu. */
(function (root) {
  'use strict';
  var el = root.Dom.el, limpar = root.Dom.limpar, F = root.Fmt, C = root.ClienteAnthropic;

  function iniciar(o) {
    var conhecimento = o.conhecimento, cenarios = root.Cenarios.lista(conhecimento.ctx);
    var servidor = o.servidor || '';                   // endereço da função de servidor ('' = não configurado nesta cópia)
    var chave = null;                                  // único lugar onde uma chave digitada existe
    var modelo = C.MODELOS[0].id;                      // só vale no modo de chave própria
    var mensagens = [], ocupado = false, controle = null, usoConversa = C.novoUso(), custoConversa = 0, travada = false, modeloVisto = null;
    var pedidoFetch = function (url, init) { return root.fetch(url, init); };
    var modoServidor = function () { return Boolean(servidor) && !chave; };

    // ---------------------------------------------------------------- estrutura
    var campoChave = el('input', { class: 'campo', type: 'password', id: 'campo-chave', name: 'chave-api-anthropic', autocomplete: 'off', spellcheck: 'false', placeholder: 'sk-ant-…' });
    var botaoChave = el('button', { class: 'botao', type: 'button', text: 'Usar esta chave' });
    var seletor = el('select', { class: 'campo', id: 'campo-modelo' }, C.MODELOS.map(function (m) { return el('option', { value: m.id, text: m.nome + ' · ' + m.nota }); }));
    var painelChave = el('div', { class: 'painel-chave', hidden: Boolean(servidor) }, [
      el('label', { class: 'controle', for: 'campo-chave' }, ['Chave da API da Anthropic', campoChave]),
      el('div', { class: 'controle fixo' }, [el('span', { 'aria-hidden': 'true', text: ' ' }), botaoChave]),
      el('label', { class: 'controle curto', for: 'campo-modelo' }, ['Modelo', seletor])
    ]);
    var estado = el('div', { class: 'estado-chat', role: 'status' });
    var lista = el('div', { class: 'mensagens', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversa com o assistente' });
    var sugestoes = el('div', { class: 'sugestoes' });
    var caixa = el('textarea', { rows: '1', placeholder: 'Pergunte sobre a base (Enter envia, Shift+Enter quebra a linha)', 'aria-label': 'Sua pergunta' });
    var botaoEnviar = el('button', { class: 'botao', type: 'button', text: 'Enviar' });
    var botaoParar = el('button', { class: 'botao sec', type: 'button', text: 'Parar', hidden: true });
    var rodapeUso = el('span');
    var botaoNova = el('button', { class: 'botao sec', type: 'button', text: 'Nova conversa' });

    var chat = el('div', { class: 'chat' }, [
      el('div', { class: 'chat-topo' }, [estado, painelChave]),
      lista, sugestoes,
      el('div', { class: 'entrada' }, [caixa, botaoParar, botaoEnviar]),
      el('div', { class: 'chat-rodape' }, [rodapeUso, botaoNova])
    ]);
    limpar(o.container).appendChild(chat);

    // ---------------------------------------------------------------- estado e chave
    function pintarEstado() {
      limpar(estado);
      estado.className = 'estado-chat' + (modoServidor() || chave ? ' ok' : '');
      estado.appendChild(el('span', { class: 'bola', 'aria-hidden': 'true' }));
      if (chave) {
        estado.appendChild(el('span', { text: 'Usando a chave informada (termina em …' + chave.slice(-4) + '). Ela fica só na memória do navegador e some quando a página é recarregada ou fechada.' }));
        estado.appendChild(el('button', { class: 'botao texto', type: 'button', text: servidor ? 'Voltar para a chave do servidor' : 'Esquecer a chave', on: { click: esquecerChave } }));
      } else if (servidor) {
        estado.appendChild(el('span', { text: 'Pronto para conversar.' }));
        estado.appendChild(el('button', { class: 'botao texto', type: 'button', text: painelChave.hidden ? 'Usar outra chave' : 'Fechar', on: { click: function () { painelChave.hidden = !painelChave.hidden; pintarEstado(); if (!painelChave.hidden) campoChave.focus(); } } }));
      } else {
        estado.appendChild(el('span', { text: 'Nesta cópia o servidor do assistente não está ligado. Informe uma chave da API para conversar.' }));
      }
      botaoChave.textContent = 'Usar esta chave';
      campoChave.disabled = Boolean(chave); seletor.disabled = false;
      campoChave.placeholder = chave ? 'chave em memória' : 'sk-ant-…';
      if (o.aoMudarModo) o.aoMudarModo({ servidor: modoServidor(), temChave: Boolean(chave), pronto: modoServidor() || Boolean(chave) });
      atualizar();
    }
    function esquecerChave() {
      if (ocupado) return;
      chave = null;
      if (servidor) painelChave.hidden = true;
      novaConversa(); pintarEstado();
    }
    function aceitarChave() {
      var v = campoChave.value.trim();
      campoChave.value = '';                            // tira a chave do campo na hora
      if (v.length < 20 || /\s/.test(v)) { nota('erro', 'Isso não parece uma chave de API. Ela é um texto longo, sem espaços, gerado em console.anthropic.com, no menu API Keys.'); return; }
      chave = v;
      if (servidor) painelChave.hidden = false;
      novaConversa(); pintarEstado();
      if (!/^sk-ant-/.test(v)) nota('sistema', 'As chaves da Anthropic costumam começar com "sk-ant-". Vou tentar usar mesmo assim.');
      caixa.focus();
    }
    botaoChave.addEventListener('click', aceitarChave);
    campoChave.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); aceitarChave(); } });
    seletor.addEventListener('change', function () {
      if (seletor.value === modelo) return;
      modelo = seletor.value;
      if (chave && mensagens.length) { novaConversa(); nota('sistema', 'Troquei o modelo e comecei uma nova conversa, porque o histórico de um modelo não serve para outro.'); }
    });

    // ---------------------------------------------------------------- mensagens
    function pertoDoFim() { return lista.scrollHeight - lista.scrollTop - lista.clientHeight < 80; }
    function rolar(forcar) { if (forcar || pertoDoFim()) lista.scrollTop = lista.scrollHeight; }
    function nota(tipo, texto) { var n = el('div', { class: 'msg ' + tipo, text: texto }); lista.appendChild(n); rolar(true); return n; }
    function boasVindas() {
      limpar(lista);
      var b = el('div', { class: 'msg assistente' }, [el('div', { class: 'autor', text: conhecimento.nome })]);
      b.appendChild(root.Markdown.renderizar('Oi, eu sou o **' + conhecimento.nome + '**. Ajudo a decidir onde melhorar o atendimento primeiro, usando só a base deste case (' + F.int(conhecimento.estatisticas.linhas) + ' linhas, uma por motivo em cada aba). Quando faço uma conta, a consulta aparece aqui na conversa.\n\nEscolha uma das perguntas abaixo ou escreva a sua.'));
      lista.appendChild(b);
    }
    function novaBolhaAssistente() {
      var corpo = el('div');
      var espera = el('div', { class: 'digitando', 'aria-label': 'O assistente está respondendo' }, [el('i'), el('i'), el('i')]);
      var b = el('div', { class: 'msg assistente' }, [el('div', { class: 'autor', text: conhecimento.nome }), corpo, espera]);
      lista.appendChild(b); rolar(true);
      var partes = [], pendente = false;
      function parteTexto() {
        var u = partes[partes.length - 1];
        if (u && u.tipo === 'texto') return u;
        var p = { tipo: 'texto', texto: '', no: el('div') };
        partes.push(p); corpo.appendChild(p.no); return p;
      }
      function pintar() {
        pendente = false;
        partes.forEach(function (p) { if (p.tipo === 'texto' && p.sujo) { limpar(p.no).appendChild(root.Markdown.renderizar(p.texto)); p.sujo = false; } });
        rolar(false);
      }
      return {
        texto: function (delta) { var p = parteTexto(); p.texto += delta; p.sujo = true; if (!pendente) { pendente = true; root.requestAnimationFrame(pintar); } },
        ferramenta: function (ev) {
          var dados = ev.conteudo;
          try { dados = JSON.stringify(JSON.parse(ev.conteudo), null, 1); } catch (e) { /* mantém como veio */ }
          if (dados.length > 2400) dados = dados.slice(0, 2400) + '\n… (cortado na tela; o modelo recebeu tudo)';
          var no = el('div', { class: 'uso-ferramenta' + (ev.erro ? ' erro' : '') }, [
            el('span', { class: 'ic', text: ev.nome === 'simular_melhoria' ? 'SIMULAÇÃO' : 'CONSULTA' }),
            el('details', null, [el('summary', { text: ev.rotulo || ev.nome }), el('pre', { text: 'entrada: ' + JSON.stringify(ev.input) + '\n\nsaída devolvida ao modelo:\n' + dados })])
          ]);
          partes.push({ tipo: 'ferramenta', no: no }); corpo.appendChild(no); rolar(false);
        },
        aviso: function (texto) { var n = el('div', { class: 'pequeno mudo', text: texto }); partes.push({ tipo: 'aviso', no: n }); corpo.appendChild(n); rolar(false); },
        fim: function (meta) { pintar(); if (espera.parentNode) espera.parentNode.removeChild(espera); if (meta) b.appendChild(el('div', { class: 'pequeno mudo', text: meta })); rolar(false); },
        remover: function () { if (b.parentNode) b.parentNode.removeChild(b); },
        vazia: function () { return partes.length === 0; }
      };
    }

    function pintarUso() {
      if (!usoConversa.requisicoes) { rodapeUso.textContent = 'Nenhuma chamada feita ainda.'; return; }
      var entradaTotal = usoConversa.entrada + usoConversa.cacheEscrita + usoConversa.cacheLeitura;
      rodapeUso.textContent = 'Esta conversa: ' + usoConversa.requisicoes + ' chamadas, ' + F.int(entradaTotal) + ' tokens de entrada (' + F.int(usoConversa.cacheLeitura) + ' lidos do cache), ' + F.int(usoConversa.saida) + ' de saída, custo estimado de US$ ' + F.dec(custoConversa, 3);
    }
    function atualizar() {
      botaoEnviar.disabled = ocupado || travada; botaoParar.hidden = !ocupado; caixa.disabled = travada;
      [].forEach.call(sugestoes.querySelectorAll('button'), function (b) { b.disabled = ocupado || travada; });
      [].forEach.call(document.querySelectorAll('[data-rodar-cenarios]'), function (b) { b.disabled = ocupado; });
    }
    function modeloDaConta() { return modoServidor() ? (modeloVisto || C.MODELOS[0].id) : modelo; }
    function somar(uso) {
      ['entrada', 'cacheEscrita', 'cacheLeitura', 'saida', 'requisicoes'].forEach(function (k) { usoConversa[k] += uso[k]; });
      custoConversa += C.custoEstimado(uso, modeloDaConta()); pintarUso();
    }

    /** Uma pergunta até a resposta final. Usada pelo chat e pelo executor de cenários (com histórico próprio). */
    async function perguntar(texto, historico, bolha) {
      var marco = historico.length, t0 = Date.now();
      historico.push({ role: 'user', content: texto });
      controle = new AbortController();
      try {
        var r = await C.conversar({
          servidor: modoServidor() ? servidor : null, chave: chave, modelo: modelo,
          system: conhecimento.system, ferramentas: conhecimento.ferramentas, mensagens: historico,
          executar: conhecimento.executar, fetchImpl: pedidoFetch, sinal: controle.signal,
          aoEvento: function (ev) {
            if (ev.tipo === 'uso' && ev.modelo) modeloVisto = ev.modelo;
            if (!bolha) return;
            if (ev.tipo === 'texto') bolha.texto(ev.delta);
            else if (ev.tipo === 'ferramenta_fim') bolha.ferramenta(ev);
            else if (ev.tipo === 'aguardando') bolha.aviso('O serviço está ocupado (' + ev.status + '). Nova tentativa em ' + ev.segundos + ' s.');
            else if (ev.tipo === 'modo_compativel') bolha.aviso('A API recusou um recurso opcional. Refiz a chamada no formato básico.');
            else if (ev.tipo === 'fallback') bolha.aviso('O modelo principal recusou esta resposta, e a API usou o modelo substituto' + (ev.para ? ' (' + ev.para + ')' : '') + '.');
          }
        });
        if (!r.turnoGravado) historico.length = marco;
        r.ms = Date.now() - t0;
        return r;
      } catch (e) {
        historico.length = marco;                         // desfaz o turno para o histórico nunca ficar pela metade
        throw e;
      } finally { controle = null; }
    }

    function semAcesso() {
      nota('erro', 'Informe uma chave da API no topo deste painel para conversar.');
      painelChave.hidden = false; campoChave.focus();
    }
    async function enviar(texto) {
      texto = (texto || '').trim();
      if (!texto || ocupado || travada) return;
      if (!modoServidor() && !chave) { semAcesso(); return; }
      ocupado = true; atualizar();
      lista.appendChild(el('div', { class: 'msg usuario', text: texto })); rolar(true);
      var bolha = novaBolhaAssistente();
      try {
        var r = await perguntar(texto, mensagens, bolha);
        somar(r.uso);
        var idModelo = r.modelo || modeloDaConta(), infoModelo = root.ClienteAnthropic.MODELOS.filter(function (m) { return m.id === idModelo; })[0];
        var meta = (infoModelo ? infoModelo.nome : idModelo) + ', ' + F.dec(r.ms / 1000, 1) + ' s, ' + F.int(r.uso.entrada + r.uso.cacheEscrita + r.uso.cacheLeitura) + ' tokens de entrada e ' + F.int(r.uso.saida) + ' de saída' + (r.chamadas.length ? ', ' + r.chamadas.length + (r.chamadas.length > 1 ? ' consultas' : ' consulta') + ' à base' : '');
        if (r.parada === 'refusal') { bolha.fim(); if (bolha.vazia()) bolha.remover(); travada = true; nota('erro', 'O modelo se recusou a responder a esta mensagem. Comece uma nova conversa para continuar.'); }
        else if (r.parada === 'limite_de_iteracoes') { bolha.fim(meta); nota('erro', 'O assistente fez muitas consultas seguidas, e a conversa parou por segurança. Tente uma pergunta mais direta.'); }
        else { bolha.fim(meta + (r.parada === 'max_tokens' ? ', resposta cortada pelo limite de tamanho' : '')); }
      } catch (e) {
        bolha.fim(); if (bolha.vazia()) bolha.remover();
        nota(e && e.name === 'AbortError' ? 'sistema' : 'erro', C.mensagemAmigavel(e));
        if (chave && e instanceof C.ErroApi && e.status === 401) { chave = null; pintarEstado(); }
      } finally { ocupado = false; atualizar(); caixa.focus(); }
    }
    function novaConversa() {
      if (ocupado) return;
      mensagens = []; usoConversa = C.novoUso(); custoConversa = 0; travada = false;
      boasVindas(); pintarUso(); atualizar();
    }

    botaoEnviar.addEventListener('click', function () { var t = caixa.value; caixa.value = ''; ajustarAltura(); enviar(t); });
    botaoParar.addEventListener('click', function () { if (controle) controle.abort(); });
    botaoNova.addEventListener('click', novaConversa);
    function ajustarAltura() { caixa.style.height = 'auto'; caixa.style.height = Math.min(140, caixa.scrollHeight + 2) + 'px'; }
    caixa.addEventListener('input', ajustarAltura);
    caixa.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); botaoEnviar.click(); } });
    ['C01', 'C03', 'C04', 'C06', 'C07'].forEach(function (id) {
      var c = cenarios.filter(function (x) { return x.id === id; })[0];
      if (c) sugestoes.appendChild(el('button', { class: 'sugestao', type: 'button', text: c.perguntas[0], on: { click: function () { enviar(c.perguntas[0]); } } }));
    });

    // ---------------------------------------------------------------- cenários de teste
    var ultimaExecucao = null;
    async function rodarCenarios(ui) {
      if (ocupado) return;
      if (!modoServidor() && !chave) { ui.status('Informe uma chave no painel do assistente antes de rodar os cenários.'); semAcesso(); chat.scrollIntoView({ block: 'center' }); return; }
      ocupado = true; atualizar();
      var itens = [], usoTotal = C.novoUso(), cancelado = false, t0 = Date.now(), pelaChaveDoAutor = modoServidor();
      ui.inicio(cenarios.length);
      for (var i = 0; i < cenarios.length; i++) {
        var c = cenarios[i], historico = [], respostas = [], chamadas = [], erro = null, usoC = C.novoUso(), ultimo = null;
        ui.status('Rodando ' + c.id + ' (' + (i + 1) + ' de ' + cenarios.length + '): ' + c.titulo);
        try {
          for (var j = 0; j < c.perguntas.length; j++) {
            ultimo = await perguntar(c.perguntas[j], historico, null);
            respostas.push(ultimo.texto); chamadas = chamadas.concat(ultimo.chamadas);
            ['entrada', 'cacheEscrita', 'cacheLeitura', 'saida', 'requisicoes'].forEach(function (k) { usoC[k] += ultimo.uso[k]; usoTotal[k] += ultimo.uso[k]; });
          }
        } catch (e) {
          if (e && e.name === 'AbortError') { cancelado = true; break; }
          erro = C.mensagemAmigavel(e);
          if (chave && e instanceof C.ErroApi && e.status === 401) { chave = null; pintarEstado(); itens.push(montarItem(c, respostas, chamadas, erro, usoC, ultimo)); ui.item(itens[itens.length - 1]); break; }
        }
        var item = montarItem(c, respostas, chamadas, erro, usoC, ultimo);
        itens.push(item); ui.item(item);
      }
      var verificacoes = 0, aprovadas = 0, cenariosOk = 0;
      itens.forEach(function (it) { verificacoes += it.verificacoes.length; var ok = it.verificacoes.filter(function (v) { return v.passou; }).length; aprovadas += ok; if (ok === it.verificacoes.length && !it.erro) cenariosOk++; });
      var modeloUsado = modeloDaConta();
      ultimaExecucao = {
        geradoEm: new Date().toISOString(), modelo: modeloUsado, versaoApi: C.VERSAO_API, via: pelaChaveDoAutor ? 'servidor' : 'chave própria', completo: !cancelado && itens.length === cenarios.length,
        resumo: { cenarios: itens.length, cenariosAprovados: cenariosOk, verificacoes: verificacoes, verificacoesAprovadas: aprovadas, segundos: Math.round((Date.now() - t0) / 1000), uso: usoTotal, custoEstimadoUsd: Number(C.custoEstimado(usoTotal, modeloUsado).toFixed(4)) },
        itens: itens
      };
      somar(usoTotal);
      ocupado = false; atualizar();
      ui.fim(ultimaExecucao, cancelado);
    }
    function montarItem(c, respostas, chamadas, erro, uso, ultimo) {
      var resp = { texto: respostas[respostas.length - 1] || '', textos: respostas, chamadas: chamadas };
      return {
        id: c.id, grupo: c.grupo, titulo: c.titulo, perguntas: c.perguntas, esperado: c.esperado, respostas: respostas,
        chamadas: chamadas.map(function (x) { return { nome: x.nome, input: x.input, erro: x.erro }; }),
        verificacoes: erro ? c.verificacoes.map(function (v) { return { nome: v.nome, passou: false }; }) : root.Cenarios.avaliar(c, resp),
        erro: erro, parada: ultimo ? ultimo.parada : null, uso: uso
      };
    }

    boasVindas(); pintarEstado(); pintarUso();
    return {
      cenarios: cenarios, rodarCenarios: rodarCenarios,
      parar: function () { if (controle) controle.abort(); },
      ultimaExecucao: function () { return ultimaExecucao; }
    };
  }

  root.Chat = { iniciar: iniciar };
})(typeof self !== 'undefined' ? self : this);
