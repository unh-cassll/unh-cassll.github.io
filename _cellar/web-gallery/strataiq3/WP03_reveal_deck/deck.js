/* WP03 — Kalman filter reveal.js deck.
 * Everything is local: reveal.js + its KaTeX math plugin (KaTeX loaded from
 * node_modules via `katex.local`), the notes plugin, and a d3 simulation.
 * No CDN, no external URLs. */

(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Deck                                                               */
  /* ------------------------------------------------------------------ */
  Reveal.initialize({
    hash: true,
    controls: true,
    progress: true,
    center: true,
    transition: 'slide',
    width: 960,
    height: 700,
    margin: 0.06,
    minScale: 0.2,
    maxScale: 1.6,
    plugins: [RevealMath.KaTeX, RevealNotes],
    // KaTeX from node_modules — the plugin appends /dist/katex.min.css,
    // /dist/katex.min.js and /dist/contrib/auto-render.min.js to this URL.
    katex: {
      local: '../../_nm/katex@0.19.0'
    }
  });

  /* ------------------------------------------------------------------ */
  /* Live 1D constant-velocity Kalman simulation                          */
  /* ------------------------------------------------------------------ */

  var N = 140;            // time steps
  var DT = 0.1;           // seconds per step

  // Deterministic standard-normal streams (seeded PRNG + Box-Muller), so the
  // "world" is identical on every slider change and only the noise scaling moves.
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rand = mulberry32(20250117);
  var NORMS = [];
  while (NORMS.length < 2 * N) {
    var u1 = Math.max(rand(), 1e-12), u2 = rand();
    var r = Math.sqrt(-2 * Math.log(u1));
    NORMS.push(r * Math.cos(2 * Math.PI * u2), r * Math.sin(2 * Math.PI * u2));
  }
  var PROC = NORMS.slice(0, N);      // process-noise draws
  var MEAS = NORMS.slice(N, 2 * N);  // measurement-noise draws

  // True world: gentle maneuvering constant-velocity motion + process noise.
  function simulateTruth(q) {
    var out = [], p = -2;
    for (var k = 0; k < N; k++) {
      var t = k * DT;
      var v = 1.3 + 0.6 * Math.sin(2 * Math.PI * t / 9);
      p += v * DT + Math.sqrt(q) * DT * PROC[k];
      out.push(p);
    }
    return out;
  }

  function mul2(a, b) {
    return [
      [a[0][0] * b[0][0] + a[0][1] * b[1][0], a[0][0] * b[0][1] + a[0][1] * b[1][1]],
      [a[1][0] * b[0][0] + a[1][1] * b[1][0], a[1][0] * b[0][1] + a[1][1] * b[1][1]]
    ];
  }

  // Kalman filter for x = [p, v], H = [1 0]. Joseph form for the covariance.
  function runFilter(truePos, q, r) {
    var xh = [-8, 0];             // deliberately poor initial guess
    var P = [[16, 0], [0, 4]];
    var rows = [], kLast = 0;
    for (var k = 0; k < N; k++) {
      // predict: x' = F x,  P' = F P F^T + Qmat
      var pPred = [xh[0] + DT * xh[1], xh[1]];
      var F = [[1, DT], [0, 1]];
      var FT = [[1, 0], [DT, 1]];
      var Qmat = [[q * DT * DT * DT / 3, q * DT * DT / 2], [q * DT * DT / 2, q * DT]];
      var PP = mul2(mul2(F, P), FT);
      PP[0][0] += Qmat[0][0]; PP[0][1] += Qmat[0][1];
      PP[1][0] += Qmat[1][0]; PP[1][1] += Qmat[1][1];
      // update
      var z = truePos[k] + Math.sqrt(r) * MEAS[k];
      var S = PP[0][0] + r;
      var K = [PP[0][0] / S, PP[1][0] / S];
      var y = z - pPred[0];
      xh = [pPred[0] + K[0] * y, pPred[1] + K[1] * y];
      var A = [[1 - K[0], 0], [-K[1], 1]];
      var AP = [
        [A[0][0] * PP[0][0] + A[0][1] * PP[1][0], A[0][0] * PP[0][1] + A[0][1] * PP[1][1]],
        [A[1][0] * PP[0][0] + A[1][1] * PP[1][0], A[1][0] * PP[0][1] + A[1][1] * PP[1][1]]
      ];
      P = [
        [AP[0][0] * A[0][0] + AP[0][1] * A[0][1] + K[0] * K[0] * r,
         AP[0][0] * A[1][0] + AP[0][1] * A[1][1] + K[0] * K[1] * r],
        [AP[1][0] * A[0][0] + AP[1][1] * A[0][1] + K[1] * K[0] * r,
         AP[1][0] * A[1][0] + AP[1][1] * A[1][1] + K[1] * K[1] * r]
      ];
      kLast = K[0];
      rows.push({ t: (k + 1) * DT, est: xh[0], sigma: Math.sqrt(P[0][0]), z: z });
    }
    return { rows: rows, gain: kLast };
  }

  /* ---- plotting ---- */
  var W = 860, H = 360;
  var M = { top: 26, right: 18, bottom: 38, left: 58 };
  var X0 = 0, X1 = (N - 1) * DT;
  var Y0 = -12, Y1 = 32;

  var qSlider = document.getElementById('q-slider');
  var rSlider = document.getElementById('r-slider');
  var qVal = document.getElementById('q-val');
  var rVal = document.getElementById('r-val');
  var readout = document.getElementById('sim-readout');
  var host = document.getElementById('sim');

  var xScale = d3.scaleLinear().domain([X0, X1]).range([M.left, W - M.right]);
  var yScale = d3.scaleLinear().domain([Y0, Y1]).range([H - M.bottom, M.top]);

  var svg = d3.select(host).append('svg')
    .attr('viewBox', '0 0 ' + W + ' ' + H)
    .attr('width', W).attr('height', H);

  svg.append('g')
    .attr('transform', 'translate(0,' + (H - M.bottom) + ')')
    .call(d3.axisBottom(xScale).ticks(7));
  svg.append('g')
    .attr('transform', 'translate(' + M.left + ',0)')
    .call(d3.axisLeft(yScale).ticks(8));
  svg.append('text').attr('x', W - M.right).attr('y', H - 6)
    .attr('text-anchor', 'end').attr('font-size', 13).attr('fill', '#555')
    .text('time (s)');
  svg.append('text').attr('transform', 'translate(14,' + M.top + ') rotate(-90)')
    .attr('font-size', 13).attr('fill', '#555').text('position (m)');

  var band = svg.append('path').attr('fill', 'rgba(29,78,216,0.16)').attr('stroke', 'none');
  var truePath = svg.append('path').attr('fill', 'none').attr('stroke', '#9aa1ab').attr('stroke-width', 2.5);
  var estPath = svg.append('path').attr('fill', 'none').attr('stroke', '#1d4ed8').attr('stroke-width', 2.5);
  var measG = svg.append('g');

  var legend = svg.append('g').attr('transform', 'translate(' + (W - 232) + ',' + (M.top - 8) + ')');
  [['#9aa1ab', 'true path'], ['#c8102e', 'measurements'], ['#1d4ed8', 'estimate ±2σ']].forEach(function (row, i) {
    var g = legend.append('g').attr('transform', 'translate(' + i * 84 + ',0)');
    if (i === 1) g.append('circle').attr('r', 3.5).attr('fill', row[0]);
    else g.append('rect').attr('x', -6).attr('y', -2).attr('width', 12).attr('height', i === 2 ? 8 : 3).attr('fill', row[0]);
    g.append('text').attr('x', 10).attr('y', 4).attr('class', 'legend-item').text(row[1]);
  });

  var areaGen = d3.area()
    .x(function (d) { return xScale(d.t); })
    .y0(function (d) { return yScale(Math.max(Y0, d.est - 2 * d.sigma)); })
    .y1(function (d) { return yScale(Math.min(Y1, d.est + 2 * d.sigma)); });
  var lineGen = d3.line()
    .x(function (d) { return xScale(d.t); })
    .y(function (d) { return yScale(Math.min(Y1, Math.max(Y0, d.y))); });

  function render() {
    var q = +qSlider.value / 1000;   // 0.001 … 0.4 m²/s²
    var r = +rSlider.value / 100;    // 0.1 … 6 m²

    var truth = simulateTruth(q);
    var filter = runFilter(truth, q, r);
    var rows = filter.rows;

    qVal.textContent = 'Q = ' + q.toFixed(3) + ' m²/s²';
    rVal.textContent = 'R = ' + r.toFixed(2) + ' m²';

    var measErr = 0, filtErr = 0;
    var truthRows = rows.map(function (d, i) {
      measErr += Math.pow(d.z - truth[i], 2);
      filtErr += Math.pow(d.est - truth[i], 2);
      return { t: d.t, y: truth[i] };
    });

    band.datum(rows).attr('d', areaGen);
    truePath.datum(truthRows).attr('d', lineGen);
    estPath.datum(rows.map(function (d) { return { t: d.t, y: d.est }; })).attr('d', lineGen);

    measG.selectAll('circle')
      .data(rows)
      .join('circle')
      .attr('cx', function (d) { return xScale(d.t); })
      .attr('cy', function (d) { return yScale(Math.min(Y1, Math.max(Y0, d.z))); })
      .attr('r', 2.6)
      .attr('fill', '#c8102e')
      .attr('opacity', 0.55);

    readout.textContent =
      'Noisy measurements RMSE ' + Math.sqrt(measErr / N).toFixed(2) + ' m → Kalman estimate RMSE ' +
      Math.sqrt(filtErr / N).toFixed(2) + ' m · steady-state gain K ≈ ' + filter.gain.toFixed(2);
  }

  qSlider.addEventListener('input', render);
  rSlider.addEventListener('input', render);
  qSlider.addEventListener('change', render);
  rSlider.addEventListener('change', render);

  render();
})();
