# O que move o ponteiro

Case prático para a vaga de Especialista em Excelência Operacional e IA. Parti de uma planilha de atendimento com oito abas, fiz o diagnóstico, redesenhei uma jornada e montei um assistente que responde usando a API da Anthropic. A entrega é um único arquivo HTML.

- Página publicada: https://brunomartinst.github.io/o-que-move-o-ponteiro/
- Kanban do projeto: https://github.com/users/brunomartinst/projects/2
- Arquivo do artefato: [index.html](index.html)

A base de dados é sintética e veio com o case. Os números mostram o método e não descrevem uma operação real.

## O que eu encontrei

A planilha tem 818.430 contatos. São 549 linhas, que viram 546 depois de juntar três duplicadas.

1. Um motivo sozinho distorce os indicadores. "Solicitação de Empréstimo" tem 312.757 contatos (38% da base), resolução de 100% e CSAT entre 0% e 4,2% nas três BUs de crédito. Com ele, a base mostra 83,2% de resolução e 51,0% de CSAT. Sem ele, 72,9% e 82,9%. Isso tem cara de regra de registro, e não de resultado. Se ele entrasse no ranking, as três linhas dele ficariam com os três primeiros lugares e 45% de toda a oportunidade, só por causa do CSAT quase zero. Por isso a primeira ação é conferir a medição, e o ranking de melhorias usa os outros 505.673 contatos.
2. Volume sozinho não serve para priorizar. Criei um índice que multiplica o volume pela distância até a meta, e a meta é o nível que a própria BU já atinge em um de cada quatro motivos (percentil 75). Dez linhas concentram 34,5% da oportunidade. A primeira é Cópia de Contrato em Crédito Pessoal. A Conta Digital tem 22% do volume de serviço e 28% da oportunidade.
3. O tipo de demanda indica a solução. Metade dos contatos de serviço é pedido de informação, de documento ou transação simples, onde o autoatendimento com IA pode entrar. As falhas (erro de aplicativo, bloqueio, débito indevido) são 19% do volume e 32% da oportunidade, e ali o ganho vem de corrigir a causa.

Recalculei o ranking em 60 cenários, mudando os pesos, a meta e a forma de calcular a meta. Conta Bloqueada ficou entre as dez primeiras nos 60. Cópia de Contrato e Erro App, em 58.

## Onde está cada etapa

O artefato abre em um resumo e tem uma tela para cada etapa do case.

| Etapa | O que tem |
|---|---|
| 1. Diagnóstico | Tratamento da base, o motivo anômalo, o critério com a conta aberta, ranking com controles, visão por BU e entre abas, hipóteses de causa e como validar |
| 2. AS IS × TO BE | Jornada de Cópia de Contrato em BPMN, atritos do cliente e do atendente, onde a IA entra e o ganho ligado aos indicadores da base |
| 3. Desenho do assistente | Persona, limites, como a planilha vira conhecimento, o prompt de sistema, roteiros de conversa e 15 cenários de teste |
| 4. Integração com a API | Conversa ao vivo com o assistente, execução dos cenários e as decisões de segurança |
| 5. Entrega | Organização do projeto, hospedagem, plano de 90 dias, estimativa de ganho e Kanban |

## Decisões que tomei

### Critério de priorização

Ordenar por volume coloca no topo o que já funciona bem. Ordenar pela pior taxa coloca no topo motivos com um contato e 0% de resolução. O índice junta as duas coisas: quanto contato existe e quanto falta para chegar a uma meta possível.

A meta é o percentil 75 da própria aba porque é um nível que a mesma operação já entrega em outros motivos. Motivos com menos de 100 contatos não entram no cálculo da meta. Resolução e satisfação pesam metade cada uma, e o artefato deixa mudar esses pesos.

### Jornada escolhida

Cópia de Contrato é a primeira linha do índice e aparece em cinco abas, com 34.548 contatos e resolução entre 59% e 78%. É pedido de documento, então a melhoria não depende de mudar política nem regra de crédito.

A planilha mostra o resultado, mas não mostra o processo. Por isso o fluxo atual é uma hipótese, e isso está escrito no artefato. Antes de mudar qualquer coisa eu acompanharia o atendimento e ouviria contatos.

### Assistente de priorização

O case aceita um assistente que atende um motivo ou um que ajuda a priorizar. Fiquei com o segundo. A planilha tem volume, resolução e satisfação, mas não tem regra de produto nem procedimento. Um assistente de atendimento teria que inventar essas regras. O de priorização usa só o que a base tem, e dá para conferir cada resposta contra a planilha.

### Como a base vira conhecimento

A base tratada vai inteira no prompt de sistema, com cache. Numa chamada real, o prompt com as funções ocupou 28.829 tokens. Para somar, ordenar, comparar e simular, o modelo chama duas funções (`consultar_base` e `simular_melhoria`) que rodam no navegador sobre os mesmos dados da página. Não usei busca por similaridade porque a base cabe no contexto, e busca exata erra menos do que busca aproximada.

### Onde fica a chave da API

A página é estática e não tem como guardar segredo. A chave fica em uma função pequena no Cloudflare Workers, cadastrada como variável secreta. Ela não está no repositório nem no HTML. Quem abre a página conversa com o assistente sem precisar de conta na Anthropic.

O navegador manda só a conversa. O prompt, as funções, o modelo e o tamanho da resposta são fixados no servidor, então o endereço só serve para falar com este assistente. A função também valida o formato da conversa e limita as perguntas a 30 por minuto por endereço e 120 no total. Ela confere a origem do pedido, mas isso só barra outros sites no navegador. Quem segura o custo são esses limites e o teto de gasto da conta na Anthropic. A origem `null` fica liberada para o arquivo aberto direto do disco também conversar com o assistente.

Quem preferir pode informar a própria chave no painel do chat. Nesse caso a chamada sai direto do navegador, e a chave fica só na memória da aba.

### Sem biblioteca de terceiros

A página e o servidor chamam a API por HTTP, sem SDK. Nenhum script, fonte ou imagem vem de fora. A política de segurança do arquivo (CSP) só deixa rodar o script do próprio arquivo e só permite conexão com o servidor do assistente e com a API da Anthropic.

## Como rodar

Para ver o artefato, abra o `index.html` no navegador.

Para montar e testar é preciso Node 20 ou mais novo. Não há dependências para instalar.

```bash
npm run build
npm test
```

O primeiro comando gera o `index.html` a partir de `src/`. O segundo roda os 38 testes.

As linhas da planilha já estão em `src/dados.js`. O arquivo original é material do case e não está no repositório. Para refazer os dados, coloque a planilha em `dados/` e rode, com Python 3 e só a biblioteca padrão:

```bash
mkdir saida
python scripts/ler_xlsx.py dados/Base_de_dados_SINTETICA.xlsx saida/bruto.json
python scripts/consolidar.py saida/bruto.json saida/linhas.json
python scripts/gerar_dados_js.py saida/linhas.json src/dados.js
python scripts/referencia.py saida/linhas.json testes/referencia.json
```

## Como publicar

A página pode ficar em qualquer hospedagem de arquivos estáticos. Aqui ela está no GitHub Pages, servida da raiz do ramo `main`.

O servidor do assistente é um Cloudflare Worker chamado `ponteiro`, descrito em `wrangler.jsonc`. A função usa só APIs padrão da web, e o runtime do Workers (workerd) é de código aberto. Para publicar:

1. No painel da Cloudflare, em Workers & Pages, crie uma aplicação a partir deste repositório do GitHub. O nome precisa ser `ponteiro`.
2. Em Settings, Variables and Secrets, adicione um segredo chamado `ANTHROPIC_API_KEY` com a chave da API.
3. Copie o endereço do Worker para o campo `servidor` do `config.json` e rode `npm run build`.

A variável `ORIGENS` do `wrangler.jsonc` lista as páginas que podem usar o assistente. A variável `MODELO` define o modelo.

## Testes

| Arquivo | O que confere |
|---|---|
| `testes/analise.test.js` | A análise em JavaScript, usada no artefato, contra uma segunda implementação em Python (totais, metas, ranking, estabilidade e correlações), além das funções do assistente |
| `testes/api.test.js` | O cliente da API sem rede e sem chave: streaming, chamadas de função, histórico, erros, recusa e cancelamento |
| `testes/assistente.test.js` | O prompt, o esquema e a validação das funções, e se as verificações dos cenários separam resposta boa de ruim |
| `testes/servidor.test.js` | A função de servidor: origem permitida, chave ausente, limite por minuto, validação da conversa e repasse do streaming |

Os 15 cenários do assistente estão em `src/cenarios.js` e cobrem caminho feliz, exceções, perguntas fora do escopo e segurança. Os valores esperados são calculados da própria base.

A execução registrada no artefato foi feita em 29/11/2026, pela página publicada e pelo servidor, com o Claude Opus 5.5. Os 15 cenários passaram nas 35 verificações, em 24 chamadas à API. Também li as respostas uma a uma: duas têm imprecisões pequenas, que aparecem na coluna "Leitura humana" da etapa 4. As respostas completas estão na etapa 4 e em `src/resultados.js`.

Para registrar uma execução com a API de verdade:

1. Abra a etapa 4 e clique em "Rodar os cenários agora".
2. Clique em "Baixar resultados (JSON)".
3. Troque o objeto que vem depois de `var RESULTADOS =` em `src/resultados.js` pelo conteúdo baixado e rode `npm run build`.

Se esse arquivo estiver com `null`, o artefato avisa que não há execução registrada. Nenhum resultado é inventado.

## Estrutura

```
index.html            o artefato, gerado por build.mjs
build.mjs             junta tudo em um arquivo e calcula a política de segurança
config.json           autor, endereço do servidor e links da entrega
wrangler.jsonc        configuração do Cloudflare Worker
dados/                onde entra a planilha do case (o arquivo não é republicado)
scripts/              leitura da planilha e análise exploratória
servidor/             função que guarda a chave e repassa a conversa
src/
  dados.js            linhas da planilha (gerado)
  analise.js          tratamento, metas, índice, consultas e simulação
  conhecimento.js     prompt de sistema e funções do assistente
  cenarios.js         cenários de teste e verificações
  api.js              cliente da API (streaming e chamadas de função)
  chat.js             interface do assistente
  graficos.js         tabelas e gráficos em HTML e SVG
  bpmn.js, fluxos.js  desenho dos fluxos AS IS e TO BE
  markdown.js         exibição segura das respostas do modelo
  app.js              liga a análise à página
  secoes/             texto de cada etapa
testes/               testes automatizados
```

## Limites

- A base não informa período, tempo de atendimento nem custo. Os ganhos estão em contatos por período da base. Para chegar a reais é preciso uma premissa de custo, que fica à mostra e pode ser alterada no artefato.
- A resolução no primeiro contato é a que foi registrada na tabulação. Para medir a resolução real seria preciso acompanhar quem volta a ligar.
- A classificação dos motivos por tipo de demanda e o fluxo atual são hipóteses minhas.
- As verificações automáticas dos cenários procuram termos e valores na resposta. Servem de triagem, e a leitura de uma pessoa continua valendo.

## Como usei IA

Usei o Claude Code, da Anthropic, para ler a planilha, escrever os scripts de análise e os testes e montar o artefato. As escolhas são minhas: o critério de priorização, a leitura sobre "Solicitação de Empréstimo", a jornada e as premissas.

Tomei três cuidados. A análise tem duas implementações independentes, em Python e em JavaScript, comparadas por teste. O que é hipótese está marcado como hipótese. E os resultados dos testes do assistente só entram no artefato quando vêm de uma execução real com a API.
