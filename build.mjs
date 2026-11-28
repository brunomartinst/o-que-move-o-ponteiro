// build.mjs: monta o artefato único (index.html) a partir de src/. Não tem dependências, basta `node build.mjs`.
//
// O que ele faz:
//   1. junta as seções HTML, o CSS e os módulos JS em UM arquivo autocontido;
//   2. lê config.json (autor, endereço do servidor do assistente, links) e embute na página;
//   3. calcula o hash SHA-256 do <script> e do <style> e grava na Content-Security-Policy:
//      só o código deste arquivo executa, e a página só se conecta ao servidor do assistente e à API da Anthropic;
//   4. gera servidor/base.json (prompt e ferramentas) para a função de servidor usar a mesma base da página;
//   5. recusa a montagem se encontrar algo com cara de chave de API ou atributos inline proibidos pela CSP.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = dirname(fileURLToPath(import.meta.url));
const ler = (p) => readFileSync(join(raiz, p), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);

// a ordem importa: dados e análise primeiro, interface por último
const MODULOS_JS = [
  'src/dados.js', 'src/analise.js', 'src/formatos.js', 'src/graficos.js', 'src/bpmn.js', 'src/fluxos.js',
  'src/conhecimento.js', 'src/cenarios.js', 'src/resultados.js', 'src/api.js', 'src/markdown.js', 'src/chat.js', 'src/app.js'
];

// 1) configuração da entrega
const config = JSON.parse(ler('config.json'));
const servidor = String(config.servidor || '').trim();
if (servidor && !/^https:\/\/[a-z0-9.-]+(\/[\w./-]*)?$/i.test(servidor)) throw new Error('config.json: "servidor" precisa ser um endereço https, sem parâmetros.');
const configJs = '/* ===== config.json ===== */\n(function (root) { root.CONFIG = ' + JSON.stringify({ autor: config.autor || '', servidor, links: config.links || {} }) + '; })(typeof self !== \'undefined\' ? self : this);';

let html = ler('src/template.html');

// 2) seções
const secoes = readdirSync(join(raiz, 'src/secoes')).filter((f) => f.endsWith('.html')).sort();
html = html.replace(/[ \t]*<!--@secao ([\w-]+)-->/g, (_, nome) => {
  const arq = secoes.find((f) => f.replace(/\.html$/, '') === nome);
  if (!arq) throw new Error('Seção não encontrada: ' + nome);
  return ler('src/secoes/' + arq).trimEnd();
});

// 3) CSS e JS
const css = '\n' + ler('src/styles.css').trim() + '\n';
const js = '\n' + configJs + '\n\n' + MODULOS_JS.map((m) => '/* ===== ' + m + ' ===== */\n' + ler(m).trim()).join('\n\n') + '\n';
if (/<\/script/i.test(js)) throw new Error('O JS contém "</script", o que quebraria o arquivo único.');
if (/<\/style/i.test(css)) throw new Error('O CSS contém "</style".');

const sha = (texto) => "'sha256-" + createHash('sha256').update(texto, 'utf8').digest('base64') + "'";
const destinos = ['https://api.anthropic.com'].concat(servidor ? [new URL(servidor).origin] : []);
const csp = [
  "default-src 'none'",
  'script-src ' + sha(js),
  'style-src ' + sha(css),
  'img-src data:',
  'connect-src ' + destinos.join(' '),
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');

html = html.replace('/*@css*/', () => css).replace('/*@js*/', () => js).replace('@CSP@', () => csp);
html = html.replace('@DATA_BUILD@', () => new Date().toISOString().slice(0, 10).split('-').reverse().join('/'));

// 4) base de conhecimento para a função de servidor (a mesma que a página usa)
const conhecimento = require('./src/conhecimento.js').montar(require('./src/dados.js'));
writeFileSync(join(raiz, 'servidor/base.json'), JSON.stringify({ system: conhecimento.system, ferramentas: conhecimento.ferramentas }, null, 1) + '\n', 'utf8');

// 5) travas de segurança
const corpoSemScript = html.replace(/<script>[\s\S]*<\/script>/, '').replace(/<style>[\s\S]*<\/style>/, '');
const problemas = [];
if (/sk-ant-[A-Za-z0-9_-]{8,}/.test(html)) problemas.push('Encontrado texto com formato de chave da Anthropic (sk-ant-...). Remova antes de publicar.');
if (/\sstyle\s*=\s*["']/i.test(corpoSemScript)) problemas.push('Atributo style="" inline no HTML (bloqueado pela CSP). Use classes.');
if (/\son[a-z]+\s*=\s*["']/i.test(corpoSemScript)) problemas.push('Atributo de evento inline (onclick= etc.) no HTML (bloqueado pela CSP). Use addEventListener.');
if (/<!--@secao|@CSP@|\/\*@(css|js)\*\//.test(html)) problemas.push('Sobrou marcador de template sem substituir.');
if (problemas.length) { console.error('MONTAGEM RECUSADA:\n - ' + problemas.join('\n - ')); process.exit(1); }

writeFileSync(join(raiz, 'index.html'), html, 'utf8');
const kb = (t) => (Buffer.byteLength(t, 'utf8') / 1024).toFixed(0) + ' KB';
console.log('index.html gerado: ' + kb(html) + ' (JS ' + kb(js) + ', CSS ' + kb(css) + ', limite do envio: 4.096 KB)');
console.log('servidor/base.json gerado: ' + kb(conhecimento.system) + ' de prompt');
console.log('Servidor do assistente: ' + (servidor || '(não configurado em config.json)'));
console.log('CSP: ' + csp);
