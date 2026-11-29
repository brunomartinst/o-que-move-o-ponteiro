/* fluxos.js: jornada "Cópia de Contrato": AS IS (hipótese de processo) e TO BE (proposta), como dados.
   O desenho não leva números: a base dá a resolução total do motivo, não quanto passa por cada caminho.
   O AS IS é hipótese a validar em campo (escuta de contatos e acompanhamento do atendimento), e isso está dito no artefato. */
(function (root) {
  'use strict';

  function montar() {
    var asIs = {
      descricao: 'Fluxo atual (hipótese) do pedido de cópia de contrato: o cliente liga, passa por URA e fila, o atendente confirma a identidade, procura o contrato em sistemas diferentes e, se houver PDF, envia por e-mail; se não houver, abre chamado ao backoffice e o cliente volta a ligar.',
      colunas: 9,
      raias: [{ nome: 'Cliente' }, { nome: 'Canal de voz' }, { nome: 'Atendente' }, { nome: 'Backoffice' }],
      nos: [
        { id: 'i', tipo: 'inicio', raia: 0, col: 0, rotulo: 'Liga pedindo a cópia do contrato' },
        { id: 'ura', raia: 1, col: 1, rotulo: 'URA: menus genéricos e identificação por CPF', atrito: 1 },
        { id: 'fila', raia: 1, col: 2, rotulo: 'Fila de espera', atrito: 2 },
        { id: 'aut', raia: 2, col: 3, rotulo: 'Confirma a identidade com perguntas', atrito: 3 },
        { id: 'busca', raia: 2, col: 4, rotulo: 'Procura o contrato em sistemas diferentes por produto', atrito: 4 },
        { id: 'gw', tipo: 'gw', raia: 2, col: 5, rotulo: 'PDF disponível?' },
        { id: 'envia', raia: 2, col: 6, rotulo: 'Envia ao e-mail do cadastro e tabula à mão', atrito: 5 },
        // sem percentuais nos fins: a base dá a resolução total, não quanto passa por cada caminho
        { id: 'fimA', tipo: 'fim', raia: 0, col: 7, rotulo: 'Resolvido no 1º contato' },
        { id: 'chamado', raia: 3, col: 5, rotulo: 'Abre chamado, sem data para o cliente', atrito: 6 },
        { id: 'digit', raia: 3, col: 6, rotulo: 'Localiza ou digitaliza o contrato e envia' },
        { id: 'fimB', tipo: 'fim', raia: 0, col: 8, rotulo: 'Sem notícia, volta a ligar', atrito: 7 }
      ],
      fluxos: [
        { de: 'i', para: 'ura', meio: 0.96 }, { de: 'ura', para: 'fila' }, { de: 'fila', para: 'aut' }, { de: 'aut', para: 'busca' }, { de: 'busca', para: 'gw' },
        { de: 'gw', para: 'envia', rotulo: 'sim' }, { de: 'envia', para: 'fimA' },
        { de: 'gw', para: 'chamado', sai: 'b', entra: 'c', rotulo: 'não' }, { de: 'chamado', para: 'digit' }, { de: 'digit', para: 'fimB', meio: 8 }
      ]
    };

    var toBe = {
      descricao: 'Fluxo proposto: o cliente pede o contrato em qualquer canal, o assistente de IA entende o pedido, os sistemas autenticam e buscam o contrato; se existir em formato digital, a IA entrega o PDF com um resumo e confirma se era isso; se não existir, um pedido automático é aberto e o cliente é avisado quando chegar. O atendente só entra nas exceções, já com o caso resumido.',
      colunas: 9,
      raias: [{ nome: 'Cliente' }, { nome: 'Assistente de IA' }, { nome: 'Sistemas do banco' }, { nome: 'Atendente' }, { nome: 'Backoffice' }],
      nos: [
        { id: 'i', tipo: 'inicio', raia: 0, col: 0, rotulo: 'Pede o contrato no app, WhatsApp ou telefone' },
        { id: 'entende', raia: 1, col: 1, ia: true, rotulo: 'Entende o pedido em linguagem natural' },
        { id: 'aut', raia: 2, col: 2, rotulo: 'Autentica por biometria ou token' },
        { id: 'busca', raia: 2, col: 3, rotulo: 'Busca única dos contratos do CPF' },
        { id: 'gw1', tipo: 'gw', raia: 1, col: 4, rotulo: 'Contrato digital disponível?' },
        { id: 'entrega', raia: 1, col: 5, ia: true, rotulo: 'Entrega o PDF e um resumo em linguagem simples' },
        { id: 'gw2', tipo: 'gw', raia: 1, col: 6, ia: true, rotulo: 'Era disso que você precisava?' },
        { id: 'registra', raia: 2, col: 7, ia: true, rotulo: 'Registra motivo e resultado; envia a pesquisa' },
        { id: 'fim', tipo: 'fim', raia: 0, col: 8, rotulo: 'Resolvido, com status visível até o fim' },
        { id: 'pedido', raia: 4, col: 4, rotulo: 'Pedido automático de digitalização, com prazo' },
        { id: 'aviso', raia: 2, col: 5, rotulo: 'Avisa o cliente e envia o link quando chega' },
        { id: 'humano', raia: 3, col: 6, ia: true, rotulo: 'Recebe o caso resumido e a próxima ação sugerida' }
      ],
      fluxos: [
        { de: 'i', para: 'entende', meio: 0.96 }, { de: 'entende', para: 'aut' }, { de: 'aut', para: 'busca' }, { de: 'busca', para: 'gw1' },
        { de: 'gw1', para: 'entrega', rotulo: 'sim' }, { de: 'entrega', para: 'gw2' },
        { de: 'gw2', para: 'registra', sai: 'd', entra: 'c', rotulo: 'sim' },
        { de: 'gw2', para: 'humano', sai: 'b', entra: 'c', rotulo: 'não' }, { de: 'humano', para: 'registra', sai: 'd', entra: 'b' },
        { de: 'gw1', para: 'pedido', sai: 'b', entra: 'c', rotulo: 'não' }, { de: 'pedido', para: 'aviso', sai: 'd', entra: 'b' }, { de: 'aviso', para: 'registra' },
        { de: 'registra', para: 'fim' }
      ]
    };

    var atritos = [
      { n: 1, quem: 'Cliente', atrito: 'Não há opção de "cópia de contrato" na URA, e o cliente cai na fila geral.', desperdicio: 'Movimentação', toBe: 'Pedido entendido em linguagem natural, sem menu.' },
      { n: 2, quem: 'Cliente', atrito: 'Espera na fila por um documento, que não exige análise.', desperdicio: 'Espera', toBe: 'Canal digital sem fila; telefone só para exceção.' },
      { n: 3, quem: 'Cliente e atendente', atrito: 'A identidade é confirmada por perguntas, de novo a cada ligação.', desperdicio: 'Superprocessamento', toBe: 'Biometria ou token do app, uma única vez.' },
      { n: 4, quem: 'Atendente', atrito: 'O contrato fica em sistemas diferentes por produto, e os antigos nem sempre estão digitalizados.', desperdicio: 'Movimentação e talento subutilizado', toBe: 'Uma busca por CPF em todos os produtos.' },
      { n: 5, quem: 'Atendente', atrito: 'O envio é manual, para um e-mail que pode estar desatualizado, e o contato é tabulado à mão.', desperdicio: 'Superprocessamento e defeito', toBe: 'Entrega na própria conversa e registro automático.' },
      { n: 6, quem: 'Atendente', atrito: 'Sem PDF, o atendente só consegue abrir chamado. Não resolve na hora e não sabe dar prazo.', desperdicio: 'Espera e transporte', toBe: 'Pedido automático, com prazo visível para o cliente.' },
      { n: 7, quem: 'Cliente', atrito: 'O cliente não recebe notícia do pedido e liga de novo para perguntar.', desperdicio: 'Defeito e retrabalho', toBe: 'Aviso automático com o link do contrato.' }
    ];

    var pontosIA = [
      { onde: 'Entender o pedido', papel: 'O modelo de linguagem classifica a intenção ("quero meu contrato") em qualquer canal, inclusive voz transcrita.', limite: 'Se a confiança for baixa, pergunta antes de agir.' },
      { onde: 'Resumo do contrato', papel: 'Junto com o PDF, explica em linguagem simples as parcelas, a taxa e o saldo, que são as dúvidas que costumam vir depois.', limite: 'O resumo usa só campos do sistema. O PDF oficial vai junto e prevalece.' },
      { onde: '"Era disso que você precisava?"', papel: 'Percebe quando o pedido esconde uma dúvida de cobrança ou uma contestação e encaminha para o fluxo certo.', limite: 'Não decide contestação. Encaminha o caso com o contexto.' },
      { onde: 'Apoio ao atendente', papel: 'Nas exceções, entrega o caso resumido e a próxima ação sugerida.', limite: 'A decisão continua sendo do atendente.' },
      { onde: 'Registro do contato', papel: 'Classifica motivo e resultado automaticamente e dispara a pesquisa de satisfação.', limite: 'Uma pessoa audita uma amostra todo mês.' }
    ];

    var eliminadas = ['Navegação nos menus da URA', 'Fila para pedir um documento', 'Perguntas de segurança a cada ligação', 'Busca manual em vários sistemas', 'Envio manual por e-mail', 'Tabulação manual do contato', 'Ligação de acompanhamento ("cadê meu contrato?")'];

    return { asIs: asIs, toBe: toBe, atritos: atritos, pontosIA: pontosIA, eliminadas: eliminadas };
  }

  root.Fluxos = { montar: montar };
})(typeof self !== 'undefined' ? self : this);
