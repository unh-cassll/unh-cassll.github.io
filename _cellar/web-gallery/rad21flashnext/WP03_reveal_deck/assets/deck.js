/* The Kalman filter lecture — deck boot + live 1-D tracking simulation.
   All libraries are loaded from the local node_modules (see index.html).
   No network requests are made from this file. */

(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 1. reveal.js, with KaTeX served from ../../_nm/katex@0.19.0
   * ------------------------------------------------------------------ */
  Reveal.initialize({
    hash: true,
    width: 1280,
    height: 720,
    margin: 0.06,
    minScale: 0.2,
    maxScale: 2.0,
    // Keep real slide navigation on phones. reveal.js 6 flips to its scrolling
    // reader view below 435px of presentation width by default; that mode turns
    // every fragment into a page of scroll (our two equation slides carry 8 and
    // 15 fragments) and folds the auto-animate pair together, so the deck stops
    // reading like the talk. 0 opts out and keeps one scaled slide at a time.
    scrollActivationWidth: 0,
    transition: 'slide',
    backgroundTransition: 'fade',
    controls: true,
    progress: true,
    slideNumber: 'c/t',
    overview: true,
    plugins: [RevealMath.KaTeX, RevealNotes],
    // `local` makes the math plugin load
    //   ../../_nm/katex@0.19.0/dist/katex.min.css
    //   ../../_nm/katex@0.19.0/dist/katex.min.js
    //   ../../_nm/katex@0.19.0/dist/contrib/auto-render.min.js
    // instead of the jsDelivr CDN default.
    katex: {
      local: '../../_nm/katex@0.19.0',
      version: '0.19.0',
      throwOnError: false,
      errorColor: '#ff5d47',
      strict: 'ignore',
      maxSize: 24,
      strictColor: '#ff5d47'
    }
  });

  /* ------------------------------------------------------------------ *
   * 2. Simulation: 1-D constant-velocity tracking
   *    state x = [position, velocity], F = [[1,dt],[0,1]], H = [1, 0]
   * ------------------------------------------------------------------ */

  var DT = 0.1;          // s per step
  var STEPS = 120;       // 12 s of tracking
  var TRUE_V0 = 1.0;     // m/s

  // Deterministic PRNG (mulberry32) + Box-Muller, so a given seed always
  // reproduces the same noise draw. Makes live demos repeatable.
  function makeRng(seed) {
    var s = seed >>> 0;
    function u() {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    var spare = null;
    return function gauss() {
      if (spare !== null) { var g = spare; spare = null; return g; }
      var x = 0, y = 0, r = 0;
      do {
        x = u() * 2 - 1;
        y = u() * 2 - 1;
        r = x * x + y * y;
      } while (r === 0 || r >= 1);
      var f = Math.sqrt(-2 * Math.log(r) / r);
      spare = y * f;
      return x * f;
    };
  }

  // One Kalman cycle, written out for the 2x2 case (predict -> update).
  // `q` is the continuous process-noise intensity (acceleration PSD),
  // `r` the measurement variance. Q uses the standard piecewise-constant
  // discretisation; the truth is driven by matched random accelerations.
  function runFilter(q, r, seed) {
    var rng = makeRng(seed);
    var Q00 = q * DT * DT * DT / 3,
        Q01 = q * DT * DT / 2,
        Q11 = q * DT;
    var aStd = Math.sqrt(q / DT);   // per-step acceleration std

    var p = 0, v = TRUE_V0;         // ground truth
    var xp = 0, xv = 0;             // filter estimate
    var p00 = 4, p01 = 0, p11 = 4;  // estimate covariance

    var t = [], trueP = [], meas = [], est = [], band = [], gain = [];

    for (var k = 0; k < STEPS; k++) {
      if (k > 0) {                                   // truth propagates
        var a = rng() * aStd;
        v += a * DT;
        p += v * DT;
      }
      var z = p + rng() * Math.sqrt(r);              // measurement

      if (k > 0) {                                   // PREDICT
        var xp0 = xp + xv * DT;
        var p00p = p00 + 2 * p01 * DT + p11 * DT * DT + Q00;
        var p01p = p01 + p11 * DT + Q01;
        var p11p = p11 + Q11;
        xp = xp0; p00 = p00p; p01 = p01p; p11 = p11p;
      }

      var S = p00 + r;                               // innovation variance
      var K0 = p00 / S, K1 = p01 / S;                // Kalman gain
      var y = z - xp;                                // innovation
      xp += K0 * y;                                  // state update
      xv += K1 * y;

      // Covariance update, Joseph form:  A = I - K H,
      //   P = A P A' + K R K'   (keeps P symmetric / positive semi-definite).
      var a00 = 1 - K0, a11 = 1, a10 = -K1;          // A = [[a00,0],[a10,a11]]
      var c00 = a00 * p00;                           // C = A P
      var c01 = a00 * p01;
      var c10 = a10 * p00 + a11 * p01;
      var c11 = a10 * p01 + a11 * p11;
      // A' = [[a00, a10], [0, a11]]
      var j00 = c00 * a00 + K0 * r * K0;
      var j01 = c00 * a10 + c01 * a11 + K0 * r * K1;
      var j10 = c10 * a00 + c11 * 0 + K1 * r * K0;
      var j11 = c10 * a10 + c11 * a11 + K1 * r * K1;
      p00 = j00;
      p01 = 0.5 * (j01 + j10);                       // re-symmetrise
      p11 = j11;

      t.push(k * DT);
      trueP.push(p);
      meas.push({ x: k * DT, y: z });
      est.push(xp);
      band.push(2 * Math.sqrt(Math.max(p00, 0)));    // 2-sigma on position
      gain.push(K0);
    }

    var seEst = 0, seZ = 0;
    for (var i = 0; i < STEPS; i++) {
      seEst += (est[i] - trueP[i]) * (est[i] - trueP[i]);
      seZ += (meas[i].y - trueP[i]) * (meas[i].y - trueP[i]);
    }

    return {
      t: t, trueP: trueP, meas: meas, est: est, band: band,
      rmseEst: Math.sqrt(seEst / STEPS),
      rmseZ: Math.sqrt(seZ / STEPS),
      band2: band[STEPS - 1],
      kGain: gain[STEPS - 1]
    };
  }

  /* ------------------------------------------------------------------ *
   * 3. d3 rendering
   * ------------------------------------------------------------------ */
  var W = 1020, H = 400;
  var M = { top: 14, right: 22, bottom: 40, left: 70 };

  var svg = d3.select('#sim');
  svg.append('g').attr('class', 'grid');
  svg.append('g').attr('class', 'layer-band');
  svg.append('g').attr('class', 'layer-true');
  svg.append('g').attr('class', 'layer-meas');
  svg.append('g').attr('class', 'layer-est');
  svg.append('g').attr('class', 'axis axis-x');
  svg.append('g').attr('class', 'axis axis-y');
  svg.append('text').attr('class', 'axlabel')
    .attr('x', M.left).attr('y', H - 6).text('time (s) \u2192');
  svg.append('text').attr('class', 'axlabel')
    .attr('transform', 'rotate(-90)')
    .attr('x', -(H - M.bottom)).attr('y', 16).text('\u2190 position (m)');

  var x = d3.scaleLinear().domain([0, (STEPS - 1) * DT]).range([M.left, W - M.right]);
  var y = d3.scaleLinear().range([H - M.bottom, M.top]);

  var area = d3.area()
    .x(function (d, i) { return x(d.t); })
    .y0(function (d) { return y(d.lo); })
    .y1(function (d) { return y(d.hi); })
    .curve(d3.curveMonotoneX);

  var lineTrue = d3.line()
    .x(function (d, i) { return x(d.t); })
    .y(function (d) { return y(d.p); })
    .curve(d3.curveMonotoneX);

  var lineEst = d3.line()
    .x(function (d, i) { return x(d.t); })
    .y(function (d) { return y(d.p); })
    .curve(d3.curveMonotoneX);

  function fmt(v) { return isFinite(v) ? v.toExponential(1) : '—'; }
  function fix2(v) { return isFinite(v) ? v.toFixed(2) : '—'; }

  var state = { seed: 20261118, logQ: -3, logR: 0 };

  // Small console hook so the filter can be poked at during a talk
  // (e.g. Kalman.runFilter(1e-3, 1, 1).rmseEst) and so the physics of the
  // demo can be asserted from a test harness.
  window.Kalman = { runFilter: runFilter, state: state, render: render };

  function render() {
    var q = Math.pow(10, state.logQ);
    var r = Math.pow(10, state.logR);
    var res = runFilter(q, r, state.seed);

    // y domain: everything, band included, with a little air
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < STEPS; i++) {
      lo = Math.min(lo, res.trueP[i], res.est[i] - res.band[i], res.meas[i].y);
      hi = Math.max(hi, res.trueP[i], res.est[i] + res.band[i], res.meas[i].y);
    }
    if (!isFinite(lo) || !isFinite(hi) || hi - lo < 1e-6) { lo -= 1; hi += 1; }
    var pad = (hi - lo) * 0.08;
    y.domain([lo - pad, hi + pad]);

    var pts = res.t.map(function (tt, i) { return { t: tt, p: res.trueP[i] }; });
    var ptsE = res.t.map(function (tt, i) { return { t: tt, p: res.est[i] }; });
    var bands = res.t.map(function (tt, i) {
      return { t: tt, lo: res.est[i] - res.band[i], hi: res.est[i] + res.band[i] };
    });

    // grid
    var ticksY = y.ticks(6);
    var grid = svg.select('.grid').selectAll('line').data(ticksY);
    grid.enter().append('line').merge(grid)
      .attr('x1', M.left).attr('x2', W - M.right)
      .attr('y1', function (d) { return y(d); })
      .attr('y2', function (d) { return y(d); });
    grid.exit().remove();

    svg.select('.layer-band').selectAll('path').data([bands]).join('path')
      .attr('class', 'band').attr('d', area);

    svg.select('.layer-true').selectAll('path').data([pts]).join('path')
      .attr('class', 'true-line').attr('d', lineTrue);

    svg.select('.layer-est').selectAll('path').data([ptsE]).join('path')
      .attr('class', 'est-line').attr('d', lineEst);

    svg.select('.layer-meas').selectAll('circle').data(res.meas).join('circle')
      .attr('class', 'meas-dot')
      .attr('cx', function (d) { return x(d.x); })
      .attr('cy', function (d) { return y(d.y); })
      .attr('r', 3.2);

    svg.select('.axis-x')
      .attr('transform', 'translate(0,' + (H - M.bottom) + ')')
      .call(d3.axisBottom(x).ticks(8).tickSizeOuter(0));
    svg.select('.axis-y')
      .attr('transform', 'translate(' + M.left + ',0)')
      .call(d3.axisLeft(y).ticks(6).tickSizeOuter(0));

    document.getElementById('q-val').textContent = fmt(q);
    document.getElementById('r-val').textContent = fmt(r);
    document.getElementById('rmse-est').textContent = fix2(res.rmseEst) + ' m';
    document.getElementById('rmse-z').textContent = fix2(res.rmseZ) + ' m';
    document.getElementById('band').textContent = fix2(res.band2) + ' m';
    document.getElementById('kgain').textContent = fix2(res.kGain);
  }

  var qEl = document.getElementById('q');
  var rEl = document.getElementById('r');
  var seedEl = document.getElementById('reseed');

  // Slider changes recompute and redraw immediately (real-time tuning).
  function onSlide() {
    state.logQ = parseFloat(qEl.value);
    state.logR = parseFloat(rEl.value);
    render();
  }
  qEl.addEventListener('input', onSlide);
  rEl.addEventListener('input', onSlide);
  qEl.addEventListener('change', onSlide);
  rEl.addEventListener('change', onSlide);

  seedEl.addEventListener('click', function () {
    state.seed = (state.seed * 1103515245 + 12345) >>> 0 || 1;
    render();
  });

  render();

  // Keep the chart crisp after reveal recomputes its scale (fonts, math).
  Reveal.on('ready', function () { render(); });
  Reveal.on('resize', function () { render(); });
})();
