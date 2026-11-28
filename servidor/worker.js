// worker.js: ponto de entrada no Cloudflare Workers.
// base.json é gerado por build.mjs a partir da mesma análise do artefato (prompt de sistema e ferramentas).
import BASE from './base.json';
import { criarTratador } from './handler.mjs';

const tratar = criarTratador(BASE);

export default {
  fetch(request, env) {
    return tratar(request, env);
  }
};
