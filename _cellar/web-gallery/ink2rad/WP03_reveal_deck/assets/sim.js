/* Live 1D constant-velocity Kalman filter simulation.
   True path: x(k) = -6 + 0.22*k. Measurements: x(k) + noise (fixed seed).
   Sliders Q and R recompute the filter instantly. */
(function () {
  'use strict';

  var N = 80;
  var DT = 1;
  var X0 = -6, V = 0.22;

  // --- deterministic noise so the measurements are stable across slider changes ---
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randn(rng) {
    var u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  var rng = mulberry32(42);
  var xTrue = [], meas = [];
  for (var k = 0; k < N; k++) {
    var x = X0 + V * k;
    xTrue.push(x);
    meas.push(x + randn(rng) * Math.sqrt(0.5)); // measurement noise std ~ sqrt(0.5)
  }

  // --- Kalman filter ---
  function runKalman(q, r) {
    var x = [xTrue[0], 0];
    var P = [[4, 0], [0, 2]];
    var F = [[1, DT], [0, 1]];
    var Q = [[q * DT * DT * DT / 3, q * DT * DT / 2], [q * DT * DT / 2, q * DT]];
    var est = [], band = [];
    for (var k = 0; k < N; k++) {
      // predict
      var xP = [x[0] + x[1] * DT, x[1]];
      var P00 = P[0][0] + 2 * DT * P[0][1] + DT * DT * P[1][1] + Q[0][0];
      var P01 = P[0][1] + DT * P[1][1] + Q[0][1];
      var P11 = P[1][1] + Q[1][1];
      var P = [[P00, P01], [P01, P11]];
      // update
      var S = P[0][0] + r;
      var K0 = P[0][0] / S;
      var K1 = P[1][0] / S;
      var innov = meas[k] - xP[0];
      x = [xP[0] + K0 * innov, xP[1] + K1 * innov];
      // P = (I - K H) P, then symmetrize
      var P00b = (1 - K0) * P[0][0];
      var P01b = (1 - K0) * P[0][1];
      var P11b = P[1][1] - K1 * P[0][0];
      P = [[P00b, P01b], [P01b, P11b]];
      P[0][0] = Math.max(P[0][0], 1e-6);
      P[1][1] = Math.max(P[1][1], 1e-6);
      est.push(x[0]);
      band.push(2 * Math.sqrt(P[0][0]));
    }
    return { est: est, band: band };
  }

  // --- drawing ---
  var W = 920, H = 360;
  var M = { top: 14, right: 18, bottom: 30, left: 48 };

  function draw(q, r) {
    var result = runKalman(q, r);
    var est = result.est, band = result.band;

    var yMin = Infinity, yMax = -Infinity;
    for (var k = 0; k < N; k++) {
      yMin = Math.min(yMin, xTrue[k], est[k] - band[k], meas[k]);
      yMax = Math.max(yMax, xTrue[k], est[k] + band[k], meas[k]);
    }
    var pad = (yMax - yMin) * 0.08;
    yMin -= pad; yMax += pad;

    var svg = d3.select('#sim-chart');
    svg.selectAll('*').remove();

    var x = d3.scaleLinear().domain([0, N - 1]).range([M.left, W - M.right]);
    var y = d3.scaleLinear().domain([yMin, yMax]).range([H - M.bottom, M.top]);

    // grid
    svg.append('g')
      .attr('class', 'grid')
      .attr('transform', 'translate(0,0)')
      .selectAll('line')
      .data(y.ticks(6))
      .join('line')
      .attr('x1', M.left).attr('x2', W - M.right)
      .attr('y1', y).attr('y2', y)
      .attr('stroke', 'rgba(255,255,255,0.08)')
      .attr('stroke-dasharray', '2,4');

    // axes
    svg.append('g')
      .attr('transform', 'translate(0,' + (H - M.bottom) + ')')
      .call(d3.axisBottom(x).ticks(8).tickSize(4).tickPadding(5))
      .attr('color', '#9a937f')
      .selectAll('text').attr('fill', '#b7b0a0').attr('font-size', '11px');
    svg.append('g')
      .attr('transform', 'translate(' + M.left + ',0)')
      .call(d3.axisLeft(y).ticks(6).tickSize(4).tickPadding(5))
      .attr('color', '#9a937f')
      .selectAll('text').attr('fill', '#b7b0a0').attr('font-size', '11px');

    // 2-sigma band
    var bandArea = d3.area()
      .x(function (d, i) { return x(i); })
      .y0(function (d, i) { return y(est[i] - band[i]); })
      .y1(function (d, i) { return y(est[i] + band[i]); })
      .curve(d3.curveMonotoneX);
    svg.append('path')
      .datum(est)
      .attr('d', bandArea)
      .attr('fill', 'rgba(77, 208, 225, 0.18)')
      .attr('stroke', 'none');

    // true path
    var line = d3.line().x(function (d, i) { return x(i); }).y(function (d) { return y(d); }).curve(d3.curveMonotoneX);
    svg.append('path')
      .datum(xTrue)
      .attr('d', line)
      .attr('fill', 'none')
      .attr('stroke', '#9a937f')
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '6,5');

    // estimate
    svg.append('path')
      .datum(est)
      .attr('d', line)
      .attr('fill', 'none')
      .attr('stroke', '#ff7a45')
      .attr('stroke-width', 3)
      .attr('stroke-linejoin', 'round');

    // measurements
    svg.append('g')
      .selectAll('circle')
      .data(meas)
      .join('circle')
      .attr('cx', function (d, i) { return x(i); })
      .attr('cy', function (d) { return y(d); })
      .attr('r', 3.4)
      .attr('fill', '#ffffff')
      .attr('stroke', '#333')
      .attr('stroke-width', 0.6)
      .attr('opacity', 0.85);

    // axis titles
    svg.append('text')
      .attr('x', W - M.right).attr('y', H - 6)
      .attr('text-anchor', 'end')
      .attr('fill', '#9a937f').attr('font-size', '11px')
      .text('time step k');
    svg.append('text')
      .attr('x', 6).attr('y', M.top + 4)
      .attr('fill', '#9a937f').attr('font-size', '11px')
      .text('position');
  }

  function readSliders() {
    return {
      q: parseFloat(document.getElementById('q-slider').value),
      r: parseFloat(document.getElementById('r-slider').value)
    };
  }

  function update() {
    var v = readSliders();
    document.getElementById('q-out').textContent = v.q.toFixed(3);
    document.getElementById('r-out').textContent = v.r.toFixed(2);
    draw(v.q, v.r);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var q = document.getElementById('q-slider');
    var r = document.getElementById('r-slider');
    q.addEventListener('input', update);
    r.addEventListener('input', update);
    r.addEventListener('change', update);
    q.addEventListener('change', update);
    update();
  });
})();
