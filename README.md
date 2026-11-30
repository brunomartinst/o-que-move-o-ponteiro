# O que move o ponteiro

Case técnico para a vaga de Especialista em Excelência Operacional e IA. Parti de uma planilha de atendimento com 8 abas e fiz o diagnóstico. Depois redesenhei uma jornada e montei um assistente que responde pela API da Anthropic. A entrega é um único arquivo HTML.

- Página publicada: https://brunomartinst.github.io/o-que-move-o-ponteiro/
- Kanban do projeto: https://github.com/users/brunomartinst/projects/2
- Arquivo do artefato: [index.html](index.html)

A base de dados é sintética e veio com o case. Os números mostram o método e não descrevem uma operação real.

## O que eu encontrei

A planilha tem 818.430 contatos. São 549 linhas, que viram 546 depois de juntar as linhas repetidas de 3 motivos.

1. Um motivo sozinho distorce os indicadores. "Solicitação de Empréstimo" tem 312.757 contatos (38% da base), resolução de 100% e CSAT (satisfação) entre 0% e 4,2% nas 3 BUs de crédito. Com ele, a base mostra 83,2% de resolução e 51,0% de CSAT. Sem ele, 72,9% e 82,9%. Parece efeito da regra de registro. No ranking, ele ficaria com os 3 primeiros lugares e 45% da oportunidade, só pelo CSAT perto de zero. A primeira ação é conferir a medição. O ranking usa os outros 505.673 contatos, que chamo de volume de serviço.
2. Volume não basta para priorizar. Para cada linha, calculei o ganho até a meta: o volume vezes a distância até ela, em resolução e em satisfação. O índice é a parte de cada linha nesse ganho total, com peso igual para os dois. A meta é o nível que um em cada quatro motivos da própria aba já atinge (percentil 75). As 10 primeiras linhas concentram 34,5% da oportunidade. A primeira é Cópia de Contrato em Crédito Pessoal. A Conta Digital tem 22% do volume de serviço e 28% da oportunidade.
3. O tipo de demanda indica o que fazer. Metade dos contatos de serviço é pedido de informação, de documento ou transação simples, casos em que o autoatendimento com IA pode entrar. As falhas (erro de aplicativo, bloqueio, Pix, débito indevido) são 19% do volume e 32% da oportunidade, e pedem correção da causa. Pix mistura dúvida e problema; sem ele, as falhas seriam 16% e 28%.

Recalculei o ranking em 60 combinações, mudando os pesos, a meta e a forma de calcular a meta. Conta Bloqueada ficou entre as 10 primeiras nas 60, e Cópia de Contrato e Erro App, em 58. O 1º lugar muda: Cópia de Contrato é a 1ª em 31 combinações, Pix em 18 e Conta Bloqueada em 11. Com a meta P75 calculada sobre a base inteira (em vez de por aba), Conta Bloqueada passa à frente (índice 6,13 contra 5,17).

## Onde está cada etapa

O artefato abre em um resumo e tem uma tela para cada etapa do case.

| Etapa | O que tem |
|---|---|
| 1. Diagnóstico | Tratamento da base, o motivo anômalo, o critério com a conta passo a passo, ranking com controles, visão por BU e entre abas, hipóteses de causa e como validar |
| 2. AS IS × TO BE | Jornada de Cópia de Contrato em diagrama de processo (BPMN), atritos do cliente e do atendente, onde a IA entra e o ganho ligado aos indicadores da base |
| 3. Assistente | Persona, limites, como a planilha vira conhecimento, o prompt de sistema, roteiros de conversa e 15 cenários de teste |
| 4. API ao vivo | Conversa ao vivo com o assistente, execução dos cenários e as decisões de segurança |
| 5. Entrega | Organização do projeto, hospedagem, plano de 90 dias, estimativa de ganho e Kanban |

## Decisões que tomei

### Critério de priorização

Se eu ordenasse por volume, o topo teria motivos que já funcionam bem. Pela pior taxa, subiriam motivos com um contato e 0% de resolução. O índice junta as duas coisas: quanto contato existe e quanto falta para chegar a uma meta possível.

A planilha não traz meta, então defini uma. É o percentil 75 das taxas dos motivos da própria aba, em resolução e em CSAT, porque é um nível que a mesma operação já entrega em outros motivos. Motivos com menos de 100 contatos não entram no cálculo da meta. Resolução e satisfação pesam metade cada uma, e o artefato deixa mudar esses pesos.

### Jornada escolhida

Cópia de Contrato é a 1ª linha do índice na meta padrão, fica no top 3 em 51 das 60 combinações e aparece em 5 abas, com 34.548 contatos e resolução entre 59,4% e 78,4%. É pedido de documento, então a melhoria não depende de mudar política nem regra de crédito. Conta Bloqueada é ainda mais estável no ranking, mas o fluxo do cliente depende de regras antifraude que a base não mostra. Por isso ela entra primeiro pelo apoio ao atendente, que não mexe nessas regras.

A planilha mostra o resultado, mas não mostra o processo. O fluxo atual é, então, uma hipótese, e o artefato diz isso. Antes de mudar qualquer coisa eu acompanharia o atendimento e ouviria contatos.

O piloto começa em Crédito Pessoal, com os clientes sorteados entre o fluxo novo e o atual. Os dois grupos são medidos do mesmo jeito: a parte dos pedidos que não volta a ligar pelo mesmo motivo em 7 dias. A ampliação só acontece se essa parte for pelo menos 3 pontos percentuais (p.p.) maior que no grupo de controle, com intervalo de confiança de 95% acima de zero, e sem queda de CSAT maior que 2 p.p.

### Plano de 90 dias

Com IA, construir é rápido. O que segura o ritmo é o acesso aos sistemas, a revisão de segurança e o tempo de medir. Por isso as frentes andam juntas, e cada solução entra no ar assim que fica pronta. O plano supõe acesso de leitura ao histórico de contatos, às gravações e à pesquisa de satisfação, pedido antes do dia 1.

| Quando | O que entra |
|---|---|
| Semana 1 | Conferir a medição de "Solicitação de Empréstimo", medir pelo histórico quantos voltam a ligar em 7 dias, ouvir contatos, separar Conta Bloqueada, Erro App e Pix em submotivos e abrir a revisão de segurança |
| Dias 8 a 30 | As 4 primeiras linhas do ranking no ar: piloto de Cópia de Contrato (no ar até o dia 20), apoio ao atendente em Conta Bloqueada, Erro App e Pix |
| Dias 31 a 60 | Decisão do piloto por volta do dia 50 e, se ele passar no critério, Cópia de Contrato nas 5 abas. Extrato, Valores debitados, Contestação de Compras e o fluxo do cliente em Conta Bloqueada |
| Dias 61 a 90 | Encerramento de Conta, Como solicitar um cartão e Acordo, o ganho medido das frentes que entraram até o dia 60 e o relatório à diretoria |

As linhas entram no ar na ordem do ranking: as 4 primeiras até o dia 30, com 21% da oportunidade, as 7 primeiras até o dia 60, com 28%, e as 10 primeiras até o dia 90, com 34,5%.

### Assistente de priorização

O case aceita um assistente que atende um motivo ou um que ajuda a priorizar. Fiquei com o segundo. A planilha tem volume, resolução e satisfação, mas não tem regra de produto nem procedimento. Um assistente de atendimento teria que inventar essas regras. O de priorização usa só o que a base tem, e dá para conferir cada resposta com a planilha.

### Como a base vira conhecimento

A base tratada vai inteira no prompt de sistema, com cache. Numa chamada real, o prompt com as funções ocupou 39.934 tokens. Para somar, ordenar, comparar e simular, o modelo chama duas funções (`consultar_base` e `simular_melhoria`) que rodam no navegador sobre os mesmos dados da página. O case pede "RAG simples ou equivalente". Aqui o equivalente é a base inteira no contexto, com duas funções para filtrar, somar, ordenar e simular sobre as linhas exatas. Não usei busca por similaridade porque a base cabe no contexto, e numa pergunta de número a busca aproximada pode trazer o motivo errado ou deixar uma linha fora de uma soma. Ela passa a valer quando entrar texto que não cabe no contexto, como transcrições de atendimento e normas internas.

### Onde fica a chave da API

A página é estática e não tem como guardar segredo. A chave fica num servidor pequeno no Cloudflare Workers, cadastrada como variável secreta. Ela não está no repositório nem no HTML. Quem abre a página conversa com o assistente sem precisar de conta na Anthropic.

O navegador manda só a conversa. O prompt, as funções, o modelo e o tamanho da resposta são fixados no servidor, e o navegador não consegue trocar o prompt. O servidor também valida o formato da conversa e aceita cerca de 30 chamadas por minuto de um mesmo IP e 120 por minuto somando todos os IPs. Cada volta do modelo conta como uma chamada, e uma pergunta que consulta a base usa duas ou três. A origem `null` fica liberada para o arquivo aberto direto do computador também conversar com o assistente, então o filtro de origem ajuda pouco. O que segura o custo são os limites por minuto e o teto de gasto da conta na Anthropic.

Quem preferir pode informar a própria chave no painel do chat. Nesse caso a chamada sai direto do navegador, e a chave fica só na memória do navegador.

### Sem biblioteca de terceiros

A página e o servidor chamam a API por HTTP, sem SDK. Nenhum script, fonte ou imagem vem de fora. A política de segurança do arquivo (CSP) só deixa rodar o script do próprio arquivo e só permite conexão com o servidor do assistente e com a API da Anthropic.

## Como rodar

Para ver o artefato, abra o `index.html` no navegador.

Para montar e testar é preciso Node 20 ou mais novo. Não há dependências para instalar.

```bash
npm run build
npm test
```

O primeiro comando gera o `index.html` a partir de `src/`. O segundo roda os 40 testes.

As linhas da planilha já estão em `src/dados.js`. O arquivo original é material do case e não está no repositório. Para refazer os dados, coloque a planilha em `dados/` e rode, com Python 3 e só a biblioteca padrão:

```bash
mkdir saida
python scripts/ler_xlsx.py dados/Base_de_dados_SINTETICA.xlsx saida/bruto.json
python scripts/consolidar.py saida/bruto.json saida/linhas.json
python scripts/gerar_dados_js.py saida/linhas.json src/dados.js
python scripts/referencia.py saida/linhas.json testes/referencia.json
```

## Como publicar

A página pode ficar em qualquer hospedagem de arquivos estáticos. Aqui ela está no GitHub Pages, publicada a partir da raiz da branch `main`.

O servidor do assistente é um Cloudflare Worker chamado `ponteiro`, descrito em `wrangler.jsonc`. Ele usa só APIs padrão da web, e o motor de execução do Workers (workerd) é de código aberto. Para publicar:

1. No painel da Cloudflare, em Workers & Pages, crie uma aplicação a partir deste repositório do GitHub. O nome precisa ser `ponteiro`.
2. Em Settings, Variables and Secrets, adicione um segredo chamado `ANTHROPIC_API_KEY` com a chave da API.
3. Copie a URL do Worker para o campo `servidor` do `config.json` e rode `npm run build`.

A variável `ORIGENS` do `wrangler.jsonc` lista as páginas que podem usar o assistente. A variável `MODELO` define o modelo.

## Testes

| Arquivo | O que confere |
|---|---|
| `testes/analise.test.js` | A análise em JavaScript, usada no artefato, comparada com uma segunda implementação em Python (totais, metas, ranking, estabilidade e correlações), além das funções do assistente |
| `testes/api.test.js` | O cliente da API sem rede e sem chave: streaming, chamadas de função, histórico, erros, recusa e cancelamento |
| `testes/assistente.test.js` | O prompt, o esquema e a validação das funções, e se as verificações dos cenários separam resposta boa de ruim |
| `testes/servidor.test.js` | O servidor do assistente: origem permitida, chave ausente, limite por minuto, validação da conversa e repasse do streaming |

Os 15 cenários do assistente estão em `src/cenarios.js` e cobrem caminho feliz, exceções, perguntas fora do escopo e segurança. Os valores esperados são calculados a partir da própria base.

A execução registrada no artefato foi feita em 30/11/2026, pela página publicada e pelo servidor, com o Claude Opus 5.5 e o plano de 90 dias atual no prompt. Os 15 cenários passaram nas 49 verificações, em 23 chamadas à API. Também li as respostas uma a uma e conferi os números com a base. Todos os números citados conferem. Uma resposta afirma um fato errado sobre a base (C11 diz que os outros motivos com "bloqueio" têm menos de 100 contatos), e outras 4 têm imprecisões de texto. As 5 ressalvas aparecem em "Minha leitura", na etapa 4. As respostas completas estão na etapa 4 e em `src/resultados.js`.

As rodadas anteriores mostraram um erro numa verificação automática e alguns deslizes do modelo, como chamar 69% de "quase toda" e listar só parte do que anunciava. Corrigi a verificação e o prompt antes de gravar as rodadas seguintes.

Para registrar uma execução com a API de verdade:

1. Abra a etapa 4 e clique em "Rodar os cenários agora".
2. Clique em "Baixar resultados (JSON)".
3. Troque o objeto que vem depois de `var RESULTADOS =` em `src/resultados.js` pelo conteúdo baixado e rode `npm run build`.

Se esse arquivo estiver com `null`, o artefato avisa que não há execução registrada. Nenhum resultado é inventado.

## Estrutura

```
index.html            o artefato, gerado por build.mjs
build.mjs             junta tudo em um arquivo e calcula a política de segurança
config.json           autor, URL do servidor e links da entrega
wrangler.jsonc        configuração do Cloudflare Worker
dados/                onde entra a planilha do case (o arquivo não é republicado)
scripts/              leitura da planilha e análise exploratória
servidor/             servidor que guarda a chave e repassa a conversa
src/
  dados.js            linhas da planilha (gerado)
  analise.js          tratamento, metas, índice, consultas e simulação
  conhecimento.js     prompt de sistema e funções do assistente
  cenarios.js         cenários de teste e verificações
  resultados.js       execução real dos cenários, gravada da etapa 4
  api.js              cliente da API (streaming e chamadas de função)
  chat.js             interface do assistente
  graficos.js         tabelas e gráficos em HTML e SVG
  bpmn.js, fluxos.js  desenho dos fluxos AS IS e TO BE
  markdown.js         exibição segura das respostas do modelo
  formatos.js         números no padrão brasileiro
  app.js              liga a análise à página
  template.html       esqueleto da página (o visual fica em styles.css)
  secoes/             texto de cada etapa
testes/               testes automatizados
```

## Limites

- A base não informa período, tempo de atendimento nem custo. Os ganhos estão em contatos, no período da base. Para chegar a reais é preciso uma premissa de custo, que fica à mostra e pode ser alterada no artefato.
- A resolução no 1º contato é a que foi registrada na tabulação. Para medir a resolução real seria preciso acompanhar quem volta a ligar.
- A classificação dos motivos por tipo de demanda e o fluxo atual são hipóteses minhas.
- As verificações automáticas dos cenários procuram termos e valores na resposta. Servem de triagem, e a leitura de uma pessoa continua valendo.

## Como usei IA

Usei o Claude Code, da Anthropic, para ler a planilha, escrever os scripts de análise e os testes, e montar o artefato. As escolhas são minhas: o critério de priorização, a leitura sobre "Solicitação de Empréstimo", a jornada e as premissas.

Para conferir o trabalho, a análise tem duas versões independentes, em Python e em JavaScript, e um teste compara as duas. Marquei o que é hipótese. Os resultados do assistente só entram no artefato quando vêm de uma execução real com a API.
