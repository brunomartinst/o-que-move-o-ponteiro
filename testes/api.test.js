// Testes do cliente da API SEM rede e SEM chave: um fetch falso devolve streams SSE no formato da Messages API.
// Rodar: node --test testes/api.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/api.js');

const CHAVE_FALSA = 'chave-de-teste-nao-e-real';
const FERRAMENTAS = [{ name: 'consultar_base', description: 'x', eager_input_streaming: true, input_schema: { type: 'object', properties: {} } }];

/** Monta uma Response de streaming, quebrada em pedaços de bytes arbitrários (testa o buffer do leitor SSE). */
function sse(eventos, pedaco = 23) {
  const bytes = new TextEncoder().encode(eventos.map(e => 'event: ' + e.type + '\r\ndata: ' + JSON.stringify(e) + '\r\n\r\n').join(''));
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += pedaco) c.enqueue(bytes.slice(i, i + pedaco)); c.close(); } });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
const erroHttp = (status, tipo, mensagem, headers = {}) => new Response(JSON.stringify({ type: 'error', error: { type: tipo, message: mensagem }, request_id: 'req_teste' }), { status, headers });
const inicio = (model = 'claude-opus-5-5', usage = { input_tokens: 12, cache_creation_input_tokens: 13000, cache_read_input_tokens: 0, output_tokens: 1 }) => ({ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model, content: [], usage } });
const fim = (stop_reason, extra = {}) => [{ type: 'message_delta', delta: Object.assign({ stop_reason }, extra), usage: { output_tokens: 40 } }, { type: 'message_stop' }];
const texto = (index, partes) => [{ type: 'content_block_start', index, content_block: { type: 'text', text: '' } }, ...partes.map(t => ({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: t } })), { type: 'content_block_stop', index }];
const pensamento = (index, assinatura) => [{ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } }, { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: assinatura } }, { type: 'content_block_stop', index }];
const ferramenta = (index, id, name, pedacosJson) => [{ type: 'content_block_start', index, content_block: { type: 'tool_use', id, name, input: {} } }, ...pedacosJson.map(pj => ({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: pj } })), { type: 'content_block_stop', index }];

/** fetch falso: devolve as respostas na ordem e guarda o que foi enviado. */
function fetchFalso(respostas) {
  const pedidos = [];
  const f = async (url, init) => {
    pedidos.push({ url, headers: init.headers, corpo: JSON.parse(init.body) });
    const r = respostas.shift();
    if (!r) throw new Error('fetch falso: sem resposta programada');
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r() : r;
  };
  f.pedidos = pedidos;
  return f;
}
const base = (fetchImpl, extra = {}) => Object.assign({
  chave: CHAVE_FALSA, modelo: 'claude-opus-5-5', system: 'REGRAS E BASE', ferramentas: FERRAMENTAS, esperas: [1, 1],
  mensagens: [{ role: 'user', content: 'Qual a prioridade?' }], executar: () => ({ erro: false, conteudo: '{"ok":true}', rotulo: 'Consultou' }), fetchImpl
}, extra);

test('resposta simples: texto com acentos, uso de tokens, cabeçalhos e corpo corretos', async () => {
  const f = fetchFalso([sse([inicio(), ...pensamento(0, 'assinatura-abc'), ...texto(1, ['A prioridade é ', 'Cópia de Contrato', ', com 7,65% da oportunidade.']), ...fim('end_turn')])]);
  const eventos = [];
  const p = base(f, { aoEvento: e => eventos.push(e) });
  const r = await C.conversar(p);
  assert.equal(r.texto, 'A prioridade é Cópia de Contrato, com 7,65% da oportunidade.');
  assert.equal(r.parada, 'end_turn'); assert.equal(r.turnoGravado, true); assert.equal(r.compativel, false);
  assert.deepEqual(r.uso, { entrada: 12, cacheEscrita: 13000, cacheLeitura: 0, saida: 40, requisicoes: 1 });
  // histórico só-acréscimo, com o bloco de raciocínio devolvido intacto (assinatura preservada)
  assert.equal(p.mensagens.length, 2);
  assert.deepEqual(p.mensagens[1].content[0], { type: 'thinking', thinking: '', signature: 'assinatura-abc' });
  assert.equal(p.mensagens[1].content[1].text, r.texto);
  const ped = f.pedidos[0];
  assert.equal(ped.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(ped.headers['x-api-key'], CHAVE_FALSA);
  assert.equal(ped.headers['anthropic-version'], '2026-10-21');
  assert.equal(ped.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(ped.headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(ped.corpo.model, 'claude-opus-5-5'); assert.equal(ped.corpo.stream, true);
  assert.deepEqual(ped.corpo.system, [{ type: 'text', text: 'REGRAS E BASE', cache_control: { type: 'ephemeral' } }]);
  assert.deepEqual(ped.corpo.cache_control, { type: 'ephemeral' });
  assert.deepEqual(ped.corpo.output_config, { effort: 'medium' });
  assert.equal(ped.corpo.fallbacks, 'default');
  assert.equal(ped.corpo.tools[0].eager_input_streaming, true);
  assert.ok(!('temperature' in ped.corpo) && !('thinking' in ped.corpo), 'não envia parâmetros removidos da API');
  assert.ok(!JSON.stringify(ped.corpo).includes(CHAVE_FALSA), 'a chave nunca vai no corpo');
  assert.ok(eventos.some(e => e.tipo === 'uso'));
});

test('laço de ferramentas: executa, devolve tool_result com o mesmo id e conclui', async () => {
  const f = fetchFalso([
    sse([inicio(), ...pensamento(0, 'sig1'), ...texto(1, ['Vou consultar a base.']), ...ferramenta(2, 'toolu_1', 'consultar_base', ['{"abas":["BU Conta', ' Digital"],"lim', 'ite":3}']), ...fim('tool_use')]),
    sse([inicio('claude-opus-5-5', { input_tokens: 30, cache_read_input_tokens: 13000, cache_creation_input_tokens: 200 }), ...texto(0, ['Conta Bloqueada lidera.']), ...fim('end_turn')], 7)
  ]);
  const chamadas = [], eventos = [];
  const p = base(f, { executar: (nome, input) => { chamadas.push({ nome, input }); return { erro: false, conteudo: '{"itens":[1,2,3]}', rotulo: 'Consultou a base' }; }, aoEvento: e => eventos.push(e.tipo) });
  const r = await C.conversar(p);
  assert.deepEqual(chamadas, [{ nome: 'consultar_base', input: { abas: ['BU Conta Digital'], limite: 3 } }]);
  assert.equal(r.texto, 'Vou consultar a base.\n\nConta Bloqueada lidera.');
  assert.equal(r.uso.requisicoes, 2); assert.equal(r.uso.cacheLeitura, 13000);
  assert.deepEqual(p.mensagens.map(m => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.deepEqual(p.mensagens[1].content.map(b => b.type), ['thinking', 'text', 'tool_use']);
  assert.deepEqual(p.mensagens[2].content, [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '{"itens":[1,2,3]}' }]);
  assert.deepEqual(f.pedidos[1].corpo.messages.length, 3, 'a 2ª requisição leva o histórico completo');
  assert.deepEqual(eventos.filter(t => t.startsWith('ferramenta')), ['ferramenta_inicio', 'ferramenta_fim']);
  assert.equal(r.chamadas[0].rotulo, 'Consultou a base');
});

test('entrada de ferramenta com JSON inválido: não executa e devolve INVALID_JSON ao modelo', async () => {
  const f = fetchFalso([
    sse([inicio(), ...ferramenta(0, 'toolu_x', 'consultar_base', ['{"abas": ["BU Conta']), ...fim('tool_use')]),
    sse([inicio(), ...texto(0, ['Corrigido.']), ...fim('end_turn')])
  ]);
  let executou = 0;
  const p = base(f, { executar: () => { executou++; return { erro: false, conteudo: '{}' }; } });
  await C.conversar(p);
  assert.equal(executou, 0);
  assert.equal(p.mensagens[2].content[0].is_error, true);
  assert.deepEqual(JSON.parse(p.mensagens[2].content[0].content), { INVALID_JSON: '{"abas": ["BU Conta' });
});

test('erro 400 em recurso opcional: refaz uma vez no formato básico', async () => {
  const f = fetchFalso([erroHttp(400, 'invalid_request_error', 'fallbacks: Extra inputs are not permitted'), sse([inicio(), ...texto(0, ['ok']), ...fim('end_turn')])]);
  const eventos = [];
  const r = await C.conversar(base(f, { aoEvento: e => eventos.push(e) }));
  assert.equal(r.compativel, true); assert.equal(r.texto, 'ok');
  const c2 = f.pedidos[1];
  assert.ok(!('fallbacks' in c2.corpo) && !('output_config' in c2.corpo) && !('cache_control' in c2.corpo));
  assert.ok(!('eager_input_streaming' in c2.corpo.tools[0]) && !('anthropic-beta' in c2.headers));
  assert.deepEqual(c2.corpo.system[0].cache_control, { type: 'ephemeral' }, 'o cache da base continua ligado');
  assert.ok(eventos.some(e => e.tipo === 'modo_compativel'));
});

test('erro 400 persistente: devolve a mensagem da API', async () => {
  const f = fetchFalso([erroHttp(400, 'invalid_request_error', 'Your credit balance is too low'), erroHttp(400, 'invalid_request_error', 'Your credit balance is too low')]);
  await assert.rejects(C.conversar(base(f)), e => e instanceof C.ErroApi && e.status === 400 && /sem créditos/.test(C.mensagemAmigavel(e)));
  assert.equal(f.pedidos.length, 2);
});

test('429 e 529: espera e tenta de novo; 401: falha na hora, sem vazar a chave', async () => {
  const f = fetchFalso([erroHttp(429, 'rate_limit_error', 'devagar', { 'retry-after': '0' }), erroHttp(529, 'overloaded_error', 'cheio'), sse([inicio(), ...texto(0, ['agora foi']), ...fim('end_turn')])]);
  const eventos = [];
  const r = await C.conversar(base(f, { aoEvento: e => eventos.push(e.tipo) }));
  assert.equal(r.texto, 'agora foi'); assert.equal(eventos.filter(t => t === 'aguardando').length, 2);

  const f401 = fetchFalso([erroHttp(401, 'authentication_error', 'invalid x-api-key')]);
  await assert.rejects(C.conversar(base(f401)), e => {
    assert.equal(e.status, 401); assert.equal(e.requestId, 'req_teste');
    const m = C.mensagemAmigavel(e);
    assert.match(m, /401/); assert.ok(!m.includes(CHAVE_FALSA) && !String(e.message).includes(CHAVE_FALSA));
    return true;
  });
  assert.equal(f401.pedidos.length, 1, '401 não é repetido');
});

test('erro no meio do stream depois de texto emitido: não repete (evitaria resposta duplicada)', async () => {
  const f = fetchFalso([sse([inicio(), ...texto(0, ['metade da resp']).slice(0, 2), { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }])]);
  await assert.rejects(C.conversar(base(f)), e => e.tipo === 'overloaded_error');
  assert.equal(f.pedidos.length, 1);
});

test('stream cortado sem stop_reason vira erro explícito', async () => {
  const f = fetchFalso([sse([inicio(), ...texto(0, ['cortou']).slice(0, 2)])]);
  await assert.rejects(C.conversar(base(f)), e => e.tipo === 'stream_incompleto' && /cortada/.test(C.mensagemAmigavel(e)));
});

test('recusa do modelo: não grava o turno', async () => {
  const f = fetchFalso([sse([inicio(), ...fim('refusal', { stop_details: { type: 'refusal', category: null } })])]);
  const p = base(f);
  const r = await C.conversar(p);
  assert.equal(r.parada, 'refusal'); assert.equal(r.turnoGravado, false); assert.equal(p.mensagens.length, 1);
});

test('fallback no meio da resposta: antes da fronteira só volta texto; ferramentas antigas não são executadas', () => {
  const content = [
    { type: 'thinking', thinking: '', signature: 'a' }, { type: 'text', text: 'parcial' }, { type: 'tool_use', id: 't0', name: 'consultar_base', input: {} },
    { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } },
    { type: 'thinking', thinking: '', signature: 'b' }, { type: 'text', text: '' }, { type: 'tool_use', id: 't1', name: 'consultar_base', input: {} }
  ];
  assert.deepEqual(C.blocosParaEcoar(content).map(b => b.type + (b.signature || b.id || '')), ['text', 'fallback', 'thinkingb', 'tool_uset1']);
  assert.deepEqual(C.ferramentasExecutaveis(content).map(b => b.id), ['t1']);
});

test('Haiku: sem fallbacks nem cabeçalho beta', async () => {
  const f = fetchFalso([sse([inicio('claude-haiku-5-5'), ...texto(0, ['oi']), ...fim('end_turn')])]);
  await C.conversar(base(f, { modelo: 'claude-haiku-5-5' }));
  assert.ok(!('fallbacks' in f.pedidos[0].corpo) && !('anthropic-beta' in f.pedidos[0].headers));
  assert.equal(f.pedidos[0].corpo.model, 'claude-haiku-5-5');
});

test('max_tokens no meio de uma chamada de ferramenta: não executa, avisa o modelo e continua', async () => {
  const f = fetchFalso([
    sse([inicio(), ...ferramenta(0, 'toolu_c', 'consultar_base', ['{"limite":5}']), ...fim('max_tokens')]),
    sse([inicio(), ...texto(0, ['pronto']), ...fim('end_turn')])
  ]);
  let executou = 0;
  const p = base(f, { executar: () => { executou++; return { erro: false, conteudo: '{}' }; } });
  const r = await C.conversar(p);
  assert.equal(executou, 0); assert.equal(p.mensagens[2].content[0].is_error, true); assert.equal(r.texto, 'pronto');
});

test('limite de voltas de ferramenta e cancelamento pelo usuário', async () => {
  const volta = () => sse([inicio(), ...ferramenta(0, 'toolu_l', 'consultar_base', ['{}']), ...fim('tool_use')]);
  const f = fetchFalso([volta, volta, volta]);
  const r = await C.conversar(base(f, { maxIteracoes: 3 }));
  assert.equal(r.parada, 'limite_de_iteracoes'); assert.equal(r.turnoGravado, false); assert.equal(f.pedidos.length, 3);

  const abort = new Error('abortado'); abort.name = 'AbortError';
  await assert.rejects(C.conversar(base(fetchFalso([abort]))), e => e.name === 'AbortError' && C.mensagemAmigavel(e) === 'Resposta interrompida.');
});

test('estimativa de custo usa a tabela do modelo', () => {
  const uso = { entrada: 1000, cacheEscrita: 13000, cacheLeitura: 26000, saida: 800, requisicoes: 3 };
  assert.ok(Math.abs(C.custoEstimado(uso, 'claude-opus-5-5') - (1000 * 4 + 13000 * 5 + 26000 * 0.2 + 800 * 20) / 1e6) < 1e-12);
  assert.ok(C.custoEstimado(uso, 'claude-haiku-5-5') < C.custoEstimado(uso, 'claude-opus-5-5') / 20);
});
