/* formatos.js: formatação de números no padrão brasileiro e utilidades de DOM. */
(function (root) {
  'use strict';
  var A = (typeof module !== 'undefined' && module.exports) ? require('./analise.js') : root.Analise;
  var nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  function nf(d) { return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  var cache = {};
  // arredonda SEMPRE pela mesma função (Analise.arredondar) antes de formatar: página e assistente mostram o mesmo número
  function dec(x, d) { d = d === undefined ? 1 : d; return (cache[d] || (cache[d] = nf(d))).format(A.arredondar(x, d)).replace('-', '−'); }

  var F = {
    int: function (x) { return (x === null || x === undefined) ? 'n/d' : nf0.format(A.arredondar(x, 0)); },
    dec: function (x, d) { return (x === null || x === undefined) ? 'n/d' : dec(x, d); },
    /** fração (0-1) -> "71,5%" */
    pct: function (x, d) { return (x === null || x === undefined) ? 'n/d' : dec(100 * x, d === undefined ? 1 : d) + '%'; },
    /** diferença em fração -> "+2,1 p.p." */
    pp: function (x, d) { if (x === null || x === undefined) return 'n/d'; var v = 100 * x; return (v > 0 ? '+' : (v < 0 ? '−' : '')) + dec(Math.abs(v), d === undefined ? 1 : d) + ' p.p.'; },
    sinal: function (x) { if (x === null || x === undefined) return 'n/d'; return (x > 0 ? '+' : (x < 0 ? '−' : '')) + nf0.format(Math.abs(A.arredondar(x, 0))); },
    compacto: function (x) {
      if (x === null || x === undefined) return 'n/d';
      var a = Math.abs(x);
      if (a >= 1e6) return dec(x / 1e6, 1) + ' mi';
      if (a >= 1e4) return dec(x / 1e3, 0) + ' mil';
      if (a >= 1e3) return dec(x / 1e3, 1) + ' mil';
      return nf0.format(A.arredondar(x, 0));
    },
    abaCurta: function (aba) { return String(aba).replace(/^BU /, '').replace(/^APP /, 'App '); }
  };

  /** Cria elemento HTML. Texto sempre via textContent (nunca innerHTML com dados). */
  function el(tag, attrs, filhos) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { e.addEventListener(ev, v[ev]); });
      else if (k === 'css') Object.keys(v).forEach(function (p) { e.style.setProperty(p, v[p]); });
      else e.setAttribute(k, v === true ? '' : v);
    });
    anexar(e, filhos);
    return e;
  }
  function anexar(pai, filhos) {
    if (filhos === null || filhos === undefined || filhos === false) return;
    if (Array.isArray(filhos)) { filhos.forEach(function (f) { anexar(pai, f); }); return; }
    pai.appendChild(typeof filhos === 'string' || typeof filhos === 'number' ? document.createTextNode(String(filhos)) : filhos);
  }
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, filhos) {
    var e = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { e.addEventListener(ev, v[ev]); });
      else e.setAttribute(k, v);
    });
    anexar(e, filhos);
    return e;
  }
  function limpar(no) { while (no.firstChild) no.removeChild(no.firstChild); return no; }

  if (typeof module !== 'undefined' && module.exports) module.exports = { Fmt: F };
  else { root.Fmt = F; root.Dom = { el: el, svg: svg, limpar: limpar, anexar: anexar }; }
})(typeof self !== 'undefined' ? self : this);
