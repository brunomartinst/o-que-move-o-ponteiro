// handler.mjs: a função de servidor do Ponteiro.
//
// O que ela faz: recebe a conversa do navegador, junta com o prompt e as ferramentas que ficam
// guardados aqui (o navegador não consegue trocar), coloca a chave da API que está em variável de
// ambiente e repassa a resposta da Anthropic em streaming.
//
// Por que existe: a página é estática e não pode guardar segredo. A chave fica só neste servidor.
// Como o prompt, o modelo e o tamanho da resposta são fixados aqui, o endereço não serve como
// "Claude de graça": só responde como Ponteiro, sobre a base do case.
//
// Usa só APIs padrão da web (fetch, Request, Response). Roda no Cloudflare Workers e é testado em Node.

const URL_API = 'https://api.anthropic.com/v1/messages';
const VERSAO_API = '2026-10-21';
const BETA_FALLBACK = 'server-side-fallback-2026-07-01';
const MODELO_PADRAO = 'claude-opus-5-5';
const MODELOS_COM_FALLBACK = ['claude-opus-5-5', 'claude-sonnet-5-5'];
const TIPOS_DE_BLOCO = ['text', 'tool_use', 'tool_result', 'thinking', 'redacted_thinking', 'fallback'];
const LIMITE = {
  mensagens: 60,          // turnos por conversa
  blocos: 40,             // blocos por mensagem
  pergunta: 4000,         // caracteres de uma pergunta do usuário
  resultado: 60000,       // caracteres de um resultado de ferramenta
  corpo: 400000,          // caracteres do corpo inteiro
  porMinutoIp: 30,        // usado só quando o binding de rate limit não existe
  porMinutoGlobal: 120
};

function json(status, corpo, cabecalhos) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, cabecalhos || {})
  });
}
// Mesmo formato de erro da API da Anthropic, para o navegador tratar tudo de um jeito só.
function erro(status, tipo, mensagem, cabecalhos) {
  return json(status, { type: 'error', error: { type: tipo, message: mensagem } }, cabecalhos);
}

function origensPermitidas(env) {
  return String(env.ORIGENS || '').split(',').map((s) => s.trim()).filter(Boolean);
}
function cors(origem) {
  return { 'access-control-allow-origin': origem, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin' };
}

/** Confere o formato da conversa e devolve uma cópia limpa. Lança Error com mensagem legível se algo estiver fora. */
export function validarMensagens(mensagens) {
  if (!Array.isArray(mensagens) || !mensagens.length) throw new Error('Envie "messages" com pelo menos uma mensagem.');
  if (mensagens.length > LIMITE.mensagens) throw new Error('Conversa longa demais. Comece uma nova conversa.');
  const limpas = mensagens.map((m, i) => {
    if (!m || typeof m !== 'object' || (m.role !== 'user' && m.role !== 'assistant')) throw new Error('Mensagem ' + i + ': papel inválido.');
    if (typeof m.content === 'string') {
      if (!m.content.trim()) throw new Error('Mensagem ' + i + ': texto vazio.');
      if (m.role === 'user' && m.content.length > LIMITE.pergunta) throw new Error('Pergunta longa demais (máximo de ' + LIMITE.pergunta.toLocaleString('pt-BR') + ' caracteres).');
      return { role: m.role, content: m.content };
    }
    if (!Array.isArray(m.content) || !m.content.length || m.content.length > LIMITE.blocos) throw new Error('Mensagem ' + i + ': conteúdo inválido.');
    const blocos = m.content.map((b) => {
      if (!b || typeof b !== 'object' || !TIPOS_DE_BLOCO.includes(b.type)) throw new Error('Mensagem ' + i + ': tipo de bloco não aceito.');
      if (m.role === 'user' && b.type !== 'text' && b.type !== 'tool_result') throw new Error('Mensagem ' + i + ': bloco não aceito em mensagem do usuário.');
      if (b.type === 'text' && m.role === 'user' && String(b.text || '').length > LIMITE.pergunta) throw new Error('Pergunta longa demais.');
      if (b.type === 'tool_result' && JSON.stringify(b.content === undefined ? '' : b.content).length > LIMITE.resultado) throw new Error('Resultado de função grande demais.');
      const copia = Object.assign({}, b);
      delete copia.cache_control; // quem decide o que entra em cache é o servidor
      return copia;
    });
    return { role: m.role, content: blocos };
  });
  if (limpas[0].role !== 'user' || limpas[limpas.length - 1].role !== 'user') throw new Error('A conversa precisa começar e terminar com mensagem do usuário.');
  return limpas;
}

/** Corpo enviado à Anthropic. `basico` = sem os recursos opcionais, usado só se a API recusar a versão completa. */
export function montarCorpo(base, env, mensagens, basico) {
  const modelo = env.MODELO || MODELO_PADRAO;
  const corpo = {
    model: modelo,
    max_tokens: Number(env.MAX_TOKENS) || 8000,
    stream: true,
    system: [{ type: 'text', text: base.system, cache_control: { type: 'ephemeral' } }],
    tools: base.ferramentas.map((f) => {
      if (!basico) return f;
      const c = Object.assign({}, f);
      delete c.eager_input_streaming;
      return c;
    }),
    messages: mensagens
  };
  if (!basico) {
    corpo.cache_control = { type: 'ephemeral' };
    corpo.output_config = { effort: 'medium' };
    if (MODELOS_COM_FALLBACK.includes(modelo)) corpo.fallbacks = 'default';
  }
  return corpo;
}

export function criarTratador(base, opcoes) {
  const o = opcoes || {};
  const agora = o.agora || (() => Date.now());
  const janelas = new Map(); // limite em memória, usado quando o binding do Cloudflare não está configurado

  function limiteEmMemoria(chave, maximo) {
    const t = agora();
    const lista = (janelas.get(chave) || []).filter((x) => t - x < 60000);
    if (lista.length >= maximo) { janelas.set(chave, lista); return false; }
    lista.push(t);
    janelas.set(chave, lista);
    if (janelas.size > 5000) janelas.clear();
    return true;
  }
  async function dentroDoLimite(env, ip) {
    if (env.LIMITE_IP && typeof env.LIMITE_IP.limit === 'function') {
      const a = await env.LIMITE_IP.limit({ key: ip });
      if (!a.success) return false;
      if (env.LIMITE_GLOBAL && typeof env.LIMITE_GLOBAL.limit === 'function') {
        const g = await env.LIMITE_GLOBAL.limit({ key: 'todos' });
        return g.success;
      }
      return true;
    }
    return limiteEmMemoria('ip:' + ip, LIMITE.porMinutoIp) && limiteEmMemoria('todos', LIMITE.porMinutoGlobal);
  }

  async function chamarAnthropic(env, corpo, buscar) {
    const cabecalhos = { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': VERSAO_API };
    if (corpo.fallbacks) cabecalhos['anthropic-beta'] = BETA_FALLBACK;
    return buscar(URL_API, { method: 'POST', headers: cabecalhos, body: JSON.stringify(corpo) });
  }

  return async function tratar(request, env) {
    env = env || {};
    const buscar = o.fetch || fetch;
    const origem = request.headers.get('origin');
    const permitidas = origensPermitidas(env);
    const origemOk = origem !== null && permitidas.includes(origem);

    if (request.method === 'GET') {
      // verificação de saúde: não revela a chave, só se ela existe
      return json(200, { ok: true, servico: 'ponteiro', modelo: env.MODELO || MODELO_PADRAO, chave_configurada: Boolean(env.ANTHROPIC_API_KEY), origens: permitidas.length });
    }
    if (request.method === 'OPTIONS') {
      return origemOk ? new Response(null, { status: 204, headers: cors(origem) }) : new Response(null, { status: 403 });
    }
    if (request.method !== 'POST') return erro(405, 'metodo_nao_permitido', 'Use POST.');
    if (!origemOk) return erro(403, 'origem_nao_permitida', 'Esta página não está autorizada a usar o assistente.');
    const comCors = cors(origem);

    if (!env.ANTHROPIC_API_KEY) return erro(503, 'servidor_sem_chave', 'O servidor do assistente ainda não tem chave configurada.', comCors);

    const ip = request.headers.get('cf-connecting-ip') || 'desconhecido';
    if (!(await dentroDoLimite(env, ip))) {
      return erro(429, 'limite_do_servidor', 'Muitas perguntas em pouco tempo. Espere um minuto e tente de novo.', Object.assign({ 'retry-after': '60' }, comCors));
    }

    let mensagens;
    try {
      const texto = await request.text();
      if (texto.length > LIMITE.corpo) return erro(413, 'conversa_longa', 'Conversa longa demais. Comece uma nova conversa.', comCors);
      mensagens = validarMensagens(JSON.parse(texto).messages);
    } catch (e) {
      return erro(400, 'invalid_request_error', e instanceof SyntaxError ? 'Corpo da requisição não é JSON válido.' : e.message, comCors);
    }

    let resposta;
    try {
      resposta = await chamarAnthropic(env, montarCorpo(base, env, mensagens, false), buscar);
      if (resposta.status === 400) {
        // a API recusou algum recurso opcional? tenta uma vez no formato básico
        const segunda = await chamarAnthropic(env, montarCorpo(base, env, mensagens, true), buscar);
        if (segunda.ok || segunda.status === 400) {
          if (resposta.body && resposta.body.cancel) resposta.body.cancel().catch(() => {});
          resposta = segunda;
        }
      }
    } catch (e) {
      return erro(502, 'servidor_indisponivel', 'Não consegui falar com a API da Anthropic agora.', comCors);
    }

    // problema com a chave do servidor não é problema de quem está usando a página: não repassa detalhes
    if (resposta.status === 401 || resposta.status === 403) {
      return erro(502, 'servidor_indisponivel', 'O servidor do assistente está com a chave inválida ou sem permissão.', comCors);
    }
    const cab = Object.assign({ 'content-type': resposta.headers.get('content-type') || 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, comCors);
    const espera = resposta.headers.get('retry-after');
    if (espera) cab['retry-after'] = espera;
    return new Response(resposta.body, { status: resposta.status, headers: cab }); // streaming repassado sem guardar em memória
  };
}

export const CONSTANTES = { URL_API, VERSAO_API, BETA_FALLBACK, MODELO_PADRAO, LIMITE };
