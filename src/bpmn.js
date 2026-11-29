/* bpmn.js: desenha um diagrama BPMN simplificado (raias, eventos, tarefas, gateways exclusivos, fluxos) em SVG.
   Os fluxos são DADOS (ver fluxos.js): raias + nós em uma grade (raia, coluna) + ligações com lado de saída/entrada.
   Notação usada: círculo fino = início · círculo grosso = fim · retângulo = tarefa · losango com X = decisão exclusiva. */
(function (root) {
  'use strict';
  var svg = root.Dom.svg, limpar = root.Dom.limpar;
  var G = { faixa: 34, col: 124, raia: 100, tw: 112, th: 60, ev: 15, gw: 21, topo: 1 };
  var seq = 0;

  function quebrar(texto, maxCar) {
    var palavras = String(texto).split(/\s+/), linhas = [], atual = '';
    palavras.forEach(function (p) {
      if (!atual) atual = p;
      else if ((atual + ' ' + p).length <= maxCar) atual += ' ' + p;
      else { linhas.push(atual); atual = p; }
    });
    if (atual) linhas.push(atual);
    return linhas;
  }
  function textoMultilinha(linhas, x, yCentro, classe, alturaLinha) {
    var t = svg('text', { class: classe, x: x });
    var y0 = yCentro - ((linhas.length - 1) * alturaLinha) / 2 + 3.5;
    linhas.forEach(function (l, i) { t.appendChild(svg('tspan', { x: x, y: y0 + i * alturaLinha, text: l })); });
    return t;
  }

  function render(container, def) {
    limpar(container);
    var id = 'bp' + (++seq);
    var alturas = def.raias.map(function (r) { return (r.linhas || 1) * G.raia; });
    var topos = []; alturas.reduce(function (acc, h, i) { topos[i] = acc; return acc + h; }, G.topo);
    var H = G.topo + alturas.reduce(function (a, b) { return a + b; }, 0) + 1;
    var W = G.faixa + def.colunas * G.col + 1;
    var s = svg('svg', { class: 'bpmn', viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': def.descricao });
    var defs = svg('defs');
    defs.appendChild(svg('marker', { id: id + '-seta', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { class: 'bp-seta', d: 'M0,1 L10,5 L0,9 z' })));
    s.appendChild(defs);

    // piscina e raias
    s.appendChild(svg('rect', { class: 'bp-pool', x: 0.5, y: G.topo - 0.5, width: W - 1, height: H - G.topo }));
    def.raias.forEach(function (r, i) {
      if (i % 2 === 1) s.appendChild(svg('rect', { class: 'bp-raia-alt', x: G.faixa, y: topos[i], width: W - G.faixa - 1, height: alturas[i] }));
      if (i > 0) s.appendChild(svg('line', { class: 'bp-sep', x1: 0.5, x2: W - 0.5, y1: topos[i], y2: topos[i] }));
    });
    s.appendChild(svg('rect', { class: 'bp-faixa', x: 0.5, y: G.topo - 0.5, width: G.faixa, height: H - G.topo }));
    def.raias.forEach(function (r, i) {
      if (i > 0) s.appendChild(svg('line', { class: 'bp-sep', x1: 0.5, x2: G.faixa, y1: topos[i], y2: topos[i] }));
      var cy = topos[i] + alturas[i] / 2;
      var nomes = quebrar(r.nome, 14);
      var t = svg('text', { class: 'bp-raia-nome', transform: 'rotate(-90 ' + (G.faixa / 2) + ' ' + cy + ')' });
      nomes.forEach(function (l, k) { t.appendChild(svg('tspan', { x: G.faixa / 2, y: cy + 4 + (k - (nomes.length - 1) / 2) * 13, text: l })); });
      s.appendChild(t);
    });

    // geometria dos nós
    var nos = {};
    def.nos.forEach(function (n) {
      var cx = G.faixa + n.col * G.col + G.col / 2;
      var cy = topos[n.raia] + ((n.linha || 0) + 0.5) * G.raia;
      var g = { cx: cx, cy: cy, n: n };
      if (n.tipo === 'inicio' || n.tipo === 'fim') { g.cy = cy - 18; g.rx = G.ev; g.ry = G.ev; }
      else if (n.tipo === 'gw') { g.rx = G.gw; g.ry = G.gw; }
      else { g.rx = G.tw / 2; g.ry = G.th / 2; }
      nos[n.id] = g;
    });
    function ancora(g, lado) {
      if (lado === 'd') return [g.cx + g.rx, g.cy];
      if (lado === 'e') return [g.cx - g.rx, g.cy];
      if (lado === 'c') return [g.cx, g.cy - g.ry];
      return [g.cx, g.cy + g.ry]; // 'b'
    }
    var horizontal = function (l) { return l === 'd' || l === 'e'; };

    // fluxos (desenhados antes dos nós para as pontas ficarem por baixo das bordas)
    var camadaFluxos = svg('g'), camadaRotulos = svg('g');
    def.fluxos.forEach(function (f) {
      var a = nos[f.de], b = nos[f.para], sai = f.sai || 'd', entra = f.entra || 'e';
      var p1 = ancora(a, sai), p2 = ancora(b, entra), pts = [p1];
      if (horizontal(sai) && horizontal(entra)) {
        if (Math.abs(p1[1] - p2[1]) > 0.5) {
          var xm = f.meio !== undefined ? G.faixa + f.meio * G.col : (p1[0] + p2[0]) / 2;
          pts.push([xm, p1[1]], [xm, p2[1]]);
        }
      } else if (!horizontal(sai) && horizontal(entra)) pts.push([p1[0], p2[1]]);
      else if (horizontal(sai) && !horizontal(entra)) pts.push([p2[0], p1[1]]);
      else if (Math.abs(p1[0] - p2[0]) > 0.5) { var ym = (p1[1] + p2[1]) / 2; pts.push([p1[0], ym], [p2[0], ym]); }
      pts.push(p2);
      camadaFluxos.appendChild(svg('polyline', { class: 'bp-fluxo', points: pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' '), 'marker-end': 'url(#' + id + '-seta)' }));
      if (f.rotulo) {
        var dx = sai === 'd' ? 7 : (sai === 'e' ? -7 : 7), dy = sai === 'b' ? 15 : (sai === 'c' ? -8 : -7);
        camadaRotulos.appendChild(svg('text', { class: 'bp-rot', x: p1[0] + dx, y: p1[1] + dy, 'text-anchor': sai === 'e' ? 'end' : 'start', text: f.rotulo }));
      }
    });
    s.appendChild(camadaFluxos);

    // nós
    def.nos.forEach(function (n) {
      var g = nos[n.id];
      if (n.tipo === 'inicio' || n.tipo === 'fim') {
        s.appendChild(svg('circle', { class: 'bp-evento' + (n.tipo === 'fim' ? ' fim' : ''), cx: g.cx, cy: g.cy, r: G.ev - (n.tipo === 'fim' ? 1.5 : 0) }));
        var le = quebrar(n.rotulo, 16);
        var te = svg('text', { class: 'bp-txt fora' });
        le.forEach(function (l, i) { te.appendChild(svg('tspan', { x: g.cx, y: g.cy + G.ev + 14 + i * 12.5, text: l })); });
        s.appendChild(te);
      } else if (n.tipo === 'gw') {
        var d = G.gw;
        s.appendChild(svg('path', { class: 'bp-gw', d: 'M' + g.cx + ',' + (g.cy - d) + ' L' + (g.cx + d) + ',' + g.cy + ' L' + g.cx + ',' + (g.cy + d) + ' L' + (g.cx - d) + ',' + g.cy + ' z' }));
        s.appendChild(svg('path', { class: 'bp-gw-x', d: 'M' + (g.cx - 6) + ',' + (g.cy - 6) + ' L' + (g.cx + 6) + ',' + (g.cy + 6) + ' M' + (g.cx + 6) + ',' + (g.cy - 6) + ' L' + (g.cx - 6) + ',' + (g.cy + 6) }));
        var lg = quebrar(n.rotulo, 19);
        var tg = svg('text', { class: 'bp-txt fora' });
        lg.forEach(function (l, i) { tg.appendChild(svg('tspan', { x: g.cx, y: g.cy - d - 8 - (lg.length - 1 - i) * 12.5, text: l })); });
        s.appendChild(tg);
        if (n.ia) {
          // selo à esquerda do losango, entre o rótulo (acima) e a seta que chega pela esquerda
          s.appendChild(svg('rect', { class: 'bp-ia-selo', x: g.cx - d - 24, y: g.cy - d - 1, width: 22, height: 14, rx: 4 }));
          s.appendChild(svg('text', { class: 'bp-ia-txt', x: g.cx - d - 13, y: g.cy - d + 9.2, text: 'IA' }));
        }
      } else {
        s.appendChild(svg('rect', { class: 'bp-tarefa' + (n.ia ? ' ia' : ''), x: g.cx - G.tw / 2, y: g.cy - G.th / 2, width: G.tw, height: G.th, rx: 8 }));
        s.appendChild(textoMultilinha(quebrar(n.rotulo, 18), g.cx, g.cy + (n.ia ? 4 : 0), 'bp-txt', 12.5));
        if (n.ia) {
          s.appendChild(svg('rect', { class: 'bp-ia-selo', x: g.cx - G.tw / 2 + 6, y: g.cy - G.th / 2 - 7, width: 22, height: 14, rx: 4 }));
          s.appendChild(svg('text', { class: 'bp-ia-txt', x: g.cx - G.tw / 2 + 17, y: g.cy - G.th / 2 + 3.2, text: 'IA' }));
        }
      }
      if (n.atrito) {
        var ax = g.cx + g.rx - (n.tipo === 'tarefa' || !n.tipo ? 4 : -8), ay = g.cy - g.ry + (n.tipo === 'tarefa' || !n.tipo ? 2 : 0);
        s.appendChild(svg('circle', { class: 'bp-atrito', cx: ax, cy: ay, r: 9.5 }));
        s.appendChild(svg('text', { class: 'bp-atrito-n', x: ax, y: ay + 3.5, text: String(n.atrito) }));
      }
    });
    s.appendChild(camadaRotulos);
    container.appendChild(s);
    return s;
  }

  root.Bpmn = { render: render, G: G };
})(typeof self !== 'undefined' ? self : this);
