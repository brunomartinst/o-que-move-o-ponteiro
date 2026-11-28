/* markdown.js: renderizador mínimo e SEGURO de Markdown para as respostas do modelo.
   A saída do modelo é dado não confiável: o texto é convertido em uma árvore (paraArvore) e a árvore vira DOM
   só com createElement/textContent. Nunca há innerHTML, então HTML ou script vindo do modelo aparece como texto.
   Links só viram <a> se começarem com https://. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Markdown = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- inline: `código`, **negrito**, *itálico*, [texto](https://...)
  var PADROES = [
    { t: 'code', re: /`([^`\n]+)`/ },
    { t: 'b', re: /\*\*([^\n]+?)\*\*/ },
    { t: 'a', re: /\[([^\]\n]+)\]\(([^)\s]+)\)/ },
    { t: 'i', re: /(^|[\s(])\*([^*\n]+?)\*(?=[\s.,;:!?)]|$)/ }
  ];
  function inline(texto) {
    var saida = [], resto = String(texto);
    while (resto) {
      var melhor = null;
      for (var i = 0; i < PADROES.length; i++) {
        var m = PADROES[i].re.exec(resto);
        if (m && (!melhor || m.index < melhor.m.index)) melhor = { p: PADROES[i], m: m };
      }
      if (!melhor) { saida.push({ t: 'text', v: resto }); break; }
      var m2 = melhor.m, tipo = melhor.p.t;
      if (tipo === 'i') {
        var antes = resto.slice(0, m2.index) + m2[1];
        if (antes) saida.push({ t: 'text', v: antes });
        saida.push({ t: 'i', c: inline(m2[2]) });
      } else {
        if (m2.index > 0) saida.push({ t: 'text', v: resto.slice(0, m2.index) });
        if (tipo === 'code') saida.push({ t: 'code', v: m2[1] });
        else if (tipo === 'b') saida.push({ t: 'b', c: inline(m2[1]) });
        else if (/^https:\/\//i.test(m2[2])) saida.push({ t: 'a', href: m2[2], c: inline(m2[1]) });
        else saida.push({ t: 'text', v: m2[1] + ' (' + m2[2] + ')' });
      }
      resto = resto.slice(m2.index + m2[0].length);
    }
    return saida;
  }

  function celulas(linha) {
    var s = linha.trim().replace(/^\|/, '').replace(/\|$/, '');
    return s.split('|').map(function (c) { return c.trim(); });
  }
  function ehSeparador(linha) { return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(linha) && linha.indexOf('-') >= 0; }

  // ---- blocos
  function paraArvore(texto) {
    var linhas = String(texto || '').replace(/\r\n/g, '\n').split('\n'), blocos = [], i = 0, paragrafo = [];
    function fechaParagrafo() { if (paragrafo.length) { blocos.push({ t: 'p', linhas: paragrafo.map(inline) }); paragrafo = []; } }
    while (i < linhas.length) {
      var l = linhas[i];
      if (/^\s*```/.test(l)) {
        fechaParagrafo(); var cod = []; i++;
        while (i < linhas.length && !/^\s*```/.test(linhas[i])) { cod.push(linhas[i]); i++; }
        i++; blocos.push({ t: 'pre', v: cod.join('\n') }); continue;
      }
      if (!l.trim()) { fechaParagrafo(); i++; continue; }
      var h = /^(#{1,4})\s+(.*)$/.exec(l);
      if (h) { fechaParagrafo(); blocos.push({ t: 'h', n: h[1].length, c: inline(h[2].replace(/\s+#+\s*$/, '')) }); i++; continue; }
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { fechaParagrafo(); blocos.push({ t: 'hr' }); i++; continue; }
      if (l.indexOf('|') >= 0 && i + 1 < linhas.length && ehSeparador(linhas[i + 1])) {
        fechaParagrafo();
        var cab = celulas(l).map(inline), corpo = []; i += 2;
        while (i < linhas.length && linhas[i].indexOf('|') >= 0 && linhas[i].trim()) { corpo.push(celulas(linhas[i]).map(inline)); i++; }
        blocos.push({ t: 'table', cab: cab, corpo: corpo }); continue;
      }
      var ul = /^\s*[-*•]\s+(.*)$/.exec(l), ol = /^\s*(\d+)[.)]\s+(.*)$/.exec(l);
      if (ul || ol) {
        fechaParagrafo();
        var tipo = ul ? 'ul' : 'ol', itens = [], re = ul ? /^\s*[-*•]\s+(.*)$/ : /^\s*\d+[.)]\s+(.*)$/;
        while (i < linhas.length) {
          var m = re.exec(linhas[i]);
          if (m) { itens.push(m[1]); i++; }
          else if (linhas[i].trim() && /^\s{2,}\S/.test(linhas[i]) && itens.length) { itens[itens.length - 1] += ' ' + linhas[i].trim(); i++; }
          else break;
        }
        blocos.push({ t: tipo, itens: itens.map(inline) }); continue;
      }
      var q = /^\s*>\s?(.*)$/.exec(l);
      if (q) { fechaParagrafo(); var cit = []; while (i < linhas.length && /^\s*>/.test(linhas[i])) { cit.push(linhas[i].replace(/^\s*>\s?/, '')); i++; } blocos.push({ t: 'quote', linhas: cit.map(inline) }); continue; }
      paragrafo.push(l); i++;
    }
    fechaParagrafo();
    return blocos;
  }

  // ---- árvore -> DOM (só no navegador)
  function renderInline(nos, pai, doc) {
    nos.forEach(function (n) {
      if (n.t === 'text') pai.appendChild(doc.createTextNode(n.v));
      else if (n.t === 'code') { var c = doc.createElement('code'); c.textContent = n.v; pai.appendChild(c); }
      else if (n.t === 'b' || n.t === 'i') { var e = doc.createElement(n.t === 'b' ? 'strong' : 'em'); renderInline(n.c, e, doc); pai.appendChild(e); }
      else if (n.t === 'a') { var a = doc.createElement('a'); a.setAttribute('href', n.href); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); renderInline(n.c, a, doc); pai.appendChild(a); }
    });
  }
  function comQuebras(linhas, pai, doc) {
    linhas.forEach(function (l, i) { if (i) pai.appendChild(doc.createElement('br')); renderInline(l, pai, doc); });
  }
  function renderizar(texto, doc) {
    doc = doc || document;
    var raiz = doc.createElement('div');
    raiz.className = 'md';
    paraArvore(texto).forEach(function (b) {
      var e;
      if (b.t === 'p') { e = doc.createElement('p'); comQuebras(b.linhas, e, doc); }
      else if (b.t === 'h') { e = doc.createElement('h' + Math.min(4, b.n + 2)); renderInline(b.c, e, doc); }
      else if (b.t === 'hr') e = doc.createElement('hr');
      else if (b.t === 'pre') { e = doc.createElement('pre'); var c = doc.createElement('code'); c.textContent = b.v; e.appendChild(c); }
      else if (b.t === 'quote') { e = doc.createElement('blockquote'); comQuebras(b.linhas, e, doc); }
      else if (b.t === 'ul' || b.t === 'ol') { e = doc.createElement(b.t); b.itens.forEach(function (it) { var li = doc.createElement('li'); renderInline(it, li, doc); e.appendChild(li); }); }
      else if (b.t === 'table') {
        e = doc.createElement('table');
        var thead = doc.createElement('thead'), trh = doc.createElement('tr'), tbody = doc.createElement('tbody');
        b.cab.forEach(function (c2) { var th = doc.createElement('th'); renderInline(c2, th, doc); trh.appendChild(th); });
        thead.appendChild(trh); e.appendChild(thead);
        b.corpo.forEach(function (linha) { var tr = doc.createElement('tr'); linha.forEach(function (c3) { var td = doc.createElement('td'); renderInline(c3, td, doc); tr.appendChild(td); }); tbody.appendChild(tr); });
        e.appendChild(tbody);
      }
      if (e) raiz.appendChild(e);
    });
    return raiz;
  }

  return { paraArvore: paraArvore, inline: inline, renderizar: renderizar };
});
