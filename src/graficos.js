/* graficos.js: peças de visualização em HTML/SVG puro (sem biblioteca).
   Regras seguidas: uma cor por papel (azul = resolução/destaque, laranja = satisfação, cinza = contexto),
   marcas finas, grade discreta, valores sempre legíveis em texto (toda figura é ou tem uma tabela),
   dica no hover E no foco do teclado, e nomes da base sempre inseridos como texto (nunca como HTML). */
(function (root) {
  'use strict';
  var el = root.Dom.el, svg = root.Dom.svg, limpar = root.Dom.limpar, F = root.Fmt;

  // ------------------------------------------------------------------ dica (tooltip)
  var dicaEl = null;
  function dica() {
    if (!dicaEl) { dicaEl = el('div', { class: 'dica', role: 'tooltip' }); document.body.appendChild(dicaEl); }
    return dicaEl;
  }
  function mostrarDica(conteudo, x, y) {
    var d = limpar(dica());
    if (conteudo.titulo) d.appendChild(el('div', { class: 't', text: conteudo.titulo }));
    (conteudo.linhas || []).forEach(function (l) { d.appendChild(el('div', { class: 'l' }, [el('span', { text: l[0] }), el('span', { text: l[1] })])); });
    d.classList.add('visivel');
    var r = d.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    var px = Math.min(Math.max(8, x + 14), vw - r.width - 8), py = y + 16;
    if (py + r.height > vh - 8) py = Math.max(8, y - r.height - 12);
    d.style.left = px + 'px'; d.style.top = py + 'px';
  }
  function esconderDica() { if (dicaEl) dicaEl.classList.remove('visivel'); }
  /** Liga a dica a um elemento: mouse/toque e também foco do teclado. */
  function ligarDica(alvo, fnConteudo) {
    alvo.addEventListener('pointermove', function (e) { mostrarDica(fnConteudo(), e.clientX, e.clientY); });
    alvo.addEventListener('pointerleave', esconderDica);
    alvo.addEventListener('focus', function () { var r = alvo.getBoundingClientRect(); mostrarDica(fnConteudo(), r.left + Math.min(r.width, 240) / 2, r.top + r.height - 6); });
    alvo.addEventListener('blur', esconderDica);
    return alvo;
  }

  // ------------------------------------------------------------------ peças
  function legenda(itens) {
    return el('div', { class: 'viz-legenda' }, itens.map(function (i) {
      return el('span', { class: 'item' }, [el('span', { class: 'chave ' + (i.classe || '') }), i.rotulo]);
    }));
  }
  /** Trilha horizontal com pontos/elos/marcas posicionados em % do domínio [min, max]. */
  function trilha(o) {
    var min = o.min, max = o.max, pos = function (v) { return Math.max(0, Math.min(100, 100 * (v - min) / (max - min))); };
    var t = el('div', { class: 'trilha', css: { '--passo': (100 / (o.divisoes || 4)) + '%' } });
    (o.elos || []).forEach(function (e) {
      var a = pos(Math.min(e[0], e[1])), b = pos(Math.max(e[0], e[1]));
      t.appendChild(el('span', { class: 'elo', css: { left: a + '%', width: (b - a) + '%' } }));
    });
    (o.metas || []).forEach(function (m) { t.appendChild(el('span', { class: 'meta', css: { left: pos(m) + '%' }, title: 'meta' })); });
    (o.pontos || []).forEach(function (p) {
      if (p.v === null || p.v === undefined) return;
      t.appendChild(el('span', { class: 'pt ' + (p.classe || ''), css: { left: pos(p.v) + '%' } }));
    });
    return t;
  }
  function eixo(min, max, divisoes, fmt, cadaQuantos) {
    var e = el('div', { class: 'eixo', 'aria-hidden': 'true' }), passo = cadaQuantos || 1;
    for (var i = 0; i <= divisoes; i += passo) e.appendChild(el('span', { css: { left: (100 * i / divisoes) + '%' }, text: fmt(min + (max - min) * i / divisoes) }));
    return e;
  }
  /** Barra empilhada fina: partes [{v, classe}] em relação a `max`. Vão de 2px entre segmentos; ponta arredondada só no fim. */
  function barra(partes, max) {
    var b = el('div', { class: 'barra' });
    var visiveis = partes.filter(function (p) { return p.v > 0; });
    visiveis.forEach(function (p, i) {
      b.appendChild(el('span', { class: 'seg ' + (p.classe || '') + (i === visiveis.length - 1 ? ' fim' : ''), css: { width: (100 * p.v / max) + '%' } }));
    });
    return b;
  }
  function medidor(v, max, texto) {
    return el('span', { class: 'medidor' }, [
      el('span', { class: 'fundo', 'aria-hidden': 'true' }, el('span', { class: 'nivel', css: { width: (100 * v / max) + '%' } })),
      el('span', { class: 'num', text: texto })
    ]);
  }
  function kpis(container, itens) {
    limpar(container);
    itens.forEach(function (k) {
      container.appendChild(el('div', { class: 'kpi' }, [
        el('div', { class: 'rotulo', text: k.rotulo }), el('div', { class: 'valor', text: k.valor }), k.apoio ? el('div', { class: 'apoio', text: k.apoio }) : null
      ]));
    });
  }

  /** Tabela genérica. colunas: [{titulo, dir, classe, celula(linha) -> nó|texto, ordenar(linha) -> valor}] */
  function tabela(colunas, linhas, o) {
    o = o || {};
    var estado = { col: o.ordemInicial === undefined ? -1 : o.ordemInicial, desc: o.desc !== false };
    var t = el('table', { class: 'dados ' + (o.classe || '') });
    if (o.legenda) t.appendChild(el('caption', { class: 'so-leitor', text: o.legenda }));
    var thead = el('thead'), trh = el('tr'), tbody = el('tbody');
    colunas.forEach(function (c, i) {
      var th = el('th', { class: c.dir ? 'dir' : null, scope: 'col' });
      if (c.ordenar && o.ordenavel) {
        th.appendChild(el('button', { type: 'button', text: c.titulo, on: { click: function () { if (estado.col === i) estado.desc = !estado.desc; else { estado.col = i; estado.desc = true; } desenhar(); } } }));
      } else if (c.no) th.appendChild(c.no()); else th.textContent = c.titulo;
      trh.appendChild(th);
    });
    thead.appendChild(trh); t.appendChild(thead); t.appendChild(tbody);
    function desenhar() {
      var dados = linhas.slice();
      if (estado.col >= 0 && colunas[estado.col].ordenar) {
        var f = colunas[estado.col].ordenar, s = estado.desc ? -1 : 1;
        dados.sort(function (a, b) {
          var x = f(a), y = f(b);
          if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1;
          return typeof x === 'string' ? s * x.localeCompare(y, 'pt-BR') : s * (x - y);
        });
      }
      if (o.limite) dados = dados.slice(0, o.limite);
      limpar(tbody);
      [].forEach.call(trh.children, function (th, i) { if (i === estado.col) th.setAttribute('aria-sort', estado.desc ? 'descending' : 'ascending'); else th.removeAttribute('aria-sort'); });
      dados.forEach(function (l, idx) {
        var tr = el('tr');
        if (o.dica) { tr.className = 'foco'; tr.tabIndex = 0; ligarDica(tr, function () { return o.dica(l); }); }
        colunas.forEach(function (c) {
          var td = el('td', { class: [c.dir ? 'dir num' : '', c.classe || ''].join(' ').trim() || null });
          var v = c.celula(l, idx);
          root.Dom.anexar(td, v);
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      if (!dados.length) tbody.appendChild(el('tr', null, el('td', { colspan: colunas.length, class: 'mudo', text: o.vazio || 'Nada encontrado.' })));
    }
    desenhar();
    t.redesenhar = function (novas) { if (novas) linhas = novas; desenhar(); };
    return t;
  }

  // ------------------------------------------------------------------ dispersão (SVG)
  /** Dispersão FCR x CSAT. pontos: [{x, y, v, destaque, titulo, sub, rotulo}] com x, y em fração (0-1). */
  function dispersao(container, pontos, o) {
    o = o || {};
    function desenhar() {
      limpar(container);
      var W = Math.max(300, container.clientWidth || 640), H = Math.round(Math.min(520, Math.max(300, W * 0.56)));
      // folga interna: bolhas grandes nos cantos (100% / 0%) não podem sair da área nem cobrir os rótulos do eixo
      var m = { e: 44, d: 12, t: 10, b: 40 }, folga = W < 520 ? 20 : 30, iw = W - m.e - m.d - folga, ih = H - m.t - m.b - folga - 8;
      var X = function (v) { return m.e + iw * v; }, Y = function (v) { return m.t + 8 + ih * (1 - v); };
      var base = m.t + 8 + ih + folga, direita = m.e + iw + folga;
      var maxV = Math.max.apply(null, pontos.map(function (p) { return p.v; }));
      var R = function (v) { return 3.5 + (W < 520 ? 16 : 24) * Math.sqrt(v / maxV); };
      var s = svg('svg', { class: 'disp', viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': o.descricao || 'Gráfico de dispersão' });
      [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
        s.appendChild(svg('line', { class: 'grade-linha', x1: X(0), x2: direita, y1: Y(t), y2: Y(t) }));
        s.appendChild(svg('line', { class: 'grade-linha', x1: X(t), x2: X(t), y1: base, y2: m.t }));
        s.appendChild(svg('text', { x: X(0) - 8, y: Y(t) + 4, 'text-anchor': 'end', text: F.pct(t, 0) }));
        s.appendChild(svg('text', { x: X(t), y: base + 16, 'text-anchor': t === 0 ? 'start' : 'middle', text: F.pct(t, 0) }));
      });
      s.appendChild(svg('line', { class: 'eixo-linha', x1: X(0), x2: direita, y1: base, y2: base }));
      s.appendChild(svg('line', { class: 'eixo-linha', x1: X(0), x2: X(0), y1: base, y2: m.t }));
      s.appendChild(svg('text', { class: 'titulo-eixo', x: X(0.5), y: H - 4, 'text-anchor': 'middle', text: o.eixoX || 'Resolução no 1º contato' }));
      s.appendChild(svg('text', { class: 'titulo-eixo', x: 12, y: Y(0.5), 'text-anchor': 'middle', transform: 'rotate(-90 12 ' + Y(0.5) + ')', text: o.eixoY || 'CSAT' }));
      if (o.tendencia) {
        var t = o.tendencia, x0 = t.x0, x1 = t.x1;
        s.appendChild(svg('line', { class: 'tend', x1: X(x0), y1: Y(t.a + t.b * x0), x2: X(x1), y2: Y(t.a + t.b * x1) }));
        if (t.rotulo && W >= 520) s.appendChild(svg('text', { class: 'rot sub', x: X(x0) + 4, y: Y(t.a + t.b * x0) + 16, text: t.rotulo }));
      }
      // maiores atrás, menores na frente (para o hover alcançar todos)
      var ordenados = pontos.slice().sort(function (a, b) { return b.v - a.v; });
      var circulos = ordenados.map(function (p) {
        var c = svg('circle', { class: 'pt' + (p.destaque ? ' dest' : ''), cx: X(p.x), cy: Y(p.y), r: R(p.v) });
        s.appendChild(c); return c;
      });
      ordenados.forEach(function (p) {
        if (!p.rotulo) return;
        var r = R(p.v), lado = p.ladoRotulo || 'e';
        var tx = lado === 'e' ? X(p.x) - r - 6 : X(p.x) + r + 6, ty = Y(p.y) + (p.dyRotulo || 4);
        if (W < 520 && !p.destaque) return; // em tela estreita, só o destaque é rotulado; o resto fica na dica e na tabela
        s.appendChild(svg('text', { class: 'rot', x: tx, y: ty, 'text-anchor': lado === 'e' ? 'end' : 'start', text: p.rotulo }));
      });
      (o.anotacoes || []).forEach(function (an) {
        var linhasAn = W < 520 && an.curto ? an.curto : an.linhas;
        linhasAn.forEach(function (tx, i) { s.appendChild(svg('text', { class: 'rot' + (i ? ' sub' : ''), x: X(an.x) + (an.dx || 0), y: Y(an.y) + (an.dy || 0) + i * 14, 'text-anchor': an.ancora || 'end', text: tx })); });
      });
      // camada de hover: o ponto MAIS PRÓXIMO responde (não é preciso acertar o círculo)
      var ativo = -1;
      function maisProximo(ev) {
        var b = s.getBoundingClientRect(), px = (ev.clientX - b.left) * (W / b.width), py = (ev.clientY - b.top) * (H / b.height), melhor = -1, dist = 1e9;
        ordenados.forEach(function (p, i) {
          var d = Math.hypot(X(p.x) - px, Y(p.y) - py) - R(p.v);
          if (d < dist) { dist = d; melhor = i; }
        });
        return dist <= 26 ? melhor : -1;
      }
      function marcar(i) {
        if (ativo >= 0) circulos[ativo].classList.remove('ativo');
        ativo = i;
        if (ativo >= 0) circulos[ativo].classList.add('ativo');
      }
      s.addEventListener('pointermove', function (ev) {
        var i = maisProximo(ev); marcar(i);
        if (i < 0) { esconderDica(); return; }
        var p = ordenados[i];
        mostrarDica({ titulo: p.titulo, linhas: p.linhas }, ev.clientX, ev.clientY);
      });
      s.addEventListener('pointerleave', function () { marcar(-1); esconderDica(); });
      container.appendChild(s);
    }
    desenhar();
    return desenhar;
  }

  // redesenho ao redimensionar (só os gráficos que dependem da largura real)
  var redesenhos = [], timer = null;
  function aoRedimensionar(fn) { redesenhos.push(fn); }
  root.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { redesenhos.forEach(function (f) { f(); }); }, 150); });
  root.addEventListener('scroll', esconderDica, { passive: true });

  function redesenhar() { redesenhos.forEach(function (f) { f(); }); }
  root.Graficos = { redesenhar: redesenhar, ligarDica: ligarDica, mostrarDica: mostrarDica, esconderDica: esconderDica, legenda: legenda, trilha: trilha, eixo: eixo, barra: barra, medidor: medidor, kpis: kpis, tabela: tabela, dispersao: dispersao, aoRedimensionar: aoRedimensionar };
})(typeof self !== 'undefined' ? self : this);
