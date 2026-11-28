/* resultados.js: resultados REAIS dos cenários de teste, gravados a partir de uma execução com a API.
   Como preencher: na etapa 4, clique em "Rodar os cenários agora" e depois em "Baixar resultados (JSON)".
   Cole o conteúdo do arquivo no lugar de `null` abaixo e rode `node build.mjs`.
   Enquanto estiver `null`, o artefato mostra que os cenários ainda não foram executados nesta versão.
   Nenhum resultado é inventado. */
(function (root) {
  'use strict';
  var RESULTADOS = null;
  if (typeof module !== 'undefined' && module.exports) module.exports = RESULTADOS; else root.RESULTADOS = RESULTADOS;
})(typeof self !== 'undefined' ? self : this);
