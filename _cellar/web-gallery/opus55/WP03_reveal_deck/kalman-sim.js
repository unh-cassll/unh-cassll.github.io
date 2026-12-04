// 1D constant-velocity Kalman filter simulation drawn with d3.
// State x = [p, v]; F = [[1, dt], [0, 1]]; H = [1, 0];
// Q = q * [[dt^3/3, dt^2/2], [dt^2/2, dt]] (continuous white-noise acceleration); R scalar.
(function () {
  'use strict';

  const N = 120;         // number of steps
  const DT = 0.5;        // s
  const WORLD_Q = 0.03;  // fixed world noise when sliders tune the filter only
  const WORLD_R = 4.0;

  // Seeded RNG (mulberry32) and Box-Muller standard normals
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normals(seed, n) {
    const rnd = mulberry32(seed);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i += 2) {
      const u1 = Math.max(rnd(), 1e-12), u2 = rnd();
      const r = Math.sqrt(-2 * Math.log(u1));
      out[i] = r * Math.cos(2 * Math.PI * u2);
      if (i + 1 < n) out[i + 1] = r * Math.sin(2 * Math.PI * u2);
    }
    return out;
  }

  let seed = 7;
  let draws = null;
  function redraw() {
    const z = normals(seed, 3 * N);
    draws = { w1: z.subarray(0, N), w2: z.subarray(N, 2 * N), v: z.subarray(2 * N, 3 * N) };
  }
  redraw();

  // Q matrix for white-noise acceleration intensity q
  function Qmat(q) {
    return [[q * DT ** 3 / 3, q * DT ** 2 / 2], [q * DT ** 2 / 2, q * DT]];
  }

  // Simulate truth and measurements, then run the filter
  function simulate(qWorld, rWorld, qF, rF) {
    // Cholesky of Q for correlated process noise
    const Qw = Qmat(qWorld);
    const l11 = Math.sqrt(Qw[0][0]);
    const l21 = Qw[1][0] / l11;
    const l22 = Math.sqrt(Math.max(Qw[1][1] - l21 * l21, 0));
    const sr = Math.sqrt(rWorld);

    const t = new Array(N), p = new Array(N), z = new Array(N);
    let pos = 0, vel = 1.0;
    for (let k = 0; k < N; k++) {
      if (k > 0) {
        pos = pos + DT * vel + l11 * draws.w1[k];
        vel = vel + l21 * draws.w1[k] + l22 * draws.w2[k];
      }
      t[k] = k * DT; p[k] = pos; z[k] = pos + sr * draws.v[k];
    }

    // Kalman filter
    const Qf = Qmat(qF);
    let x0 = z[0], x1 = 0;
    let P00 = rF, P01 = 0, P11 = 4;
    const est = new Array(N), sig = new Array(N);
    let gain = 0;
    for (let k = 0; k < N; k++) {
      if (k > 0) {
        // Predict
        x0 = x0 + DT * x1;
        const a00 = P00 + DT * (P01 + P01) + DT * DT * P11 + Qf[0][0];
        const a01 = P01 + DT * P11 + Qf[0][1];
        const a11 = P11 + Qf[1][1];
        P00 = a00; P01 = a01; P11 = a11;
        // Update
        const S = P00 + rF;
        const K0 = P00 / S, K1 = P01 / S;
        const y = z[k] - x0;
        x0 += K0 * y; x1 += K1 * y;
        const n00 = (1 - K0) * P00, n01 = (1 - K0) * P01, n11 = P11 - K1 * P01;
        P00 = n00; P01 = n01; P11 = n11;
        gain = K0;
      }
      est[k] = x0; sig[k] = Math.sqrt(Math.max(P00, 0));
    }

    let se = 0, sm = 0, inside = 0;
    for (let k = 0; k < N; k++) {
      se += (est[k] - p[k]) ** 2;
      sm += (z[k] - p[k]) ** 2;
      if (Math.abs(est[k] - p[k]) <= 2 * sig[k]) inside++;
    }
    return { t, p, z, est, sig, gain,
      rmseEst: Math.sqrt(se / N), rmseMeas: Math.sqrt(sm / N), coverage: inside / N };
  }

  function init() {
    const svg = d3.select('#sim-svg');
    if (svg.empty()) return;
    const W = 1160, H = 400;
    const m = { l: 60, r: 20, t: 34, b: 40 };
    const x = d3.scaleLinear().domain([0, (N - 1) * DT]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().range([H - m.b, m.t]);

    const gBand = svg.append('path').attr('fill', 'rgba(192,57,43,0.18)').attr('stroke', 'none');
    const gTrue = svg.append('path').attr('fill', 'none').attr('stroke', '#111').attr('stroke-width', 2.5);
    const gMeas = svg.append('g');
    const gEst = svg.append('path').attr('fill', 'none').attr('stroke', '#c0392b').attr('stroke-width', 2.5);
    const gx = svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`);
    const gy = svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`);
    svg.append('text').attr('x', W - m.r).attr('y', H - 6).attr('text-anchor', 'end')
      .attr('class', 'legend-txt').text('time (s)');
    svg.append('text').attr('x', m.l + 6).attr('y', m.t - 18).attr('class', 'legend-txt').text('position (m)');

    // Legend
    const lg = svg.append('g').attr('transform', `translate(${W - 560},${m.t - 22})`);
    const items = [
      { label: 'true path', draw: (g) => g.append('line').attr('x2', 26).attr('stroke', '#111').attr('stroke-width', 2.5) },
      { label: 'measurements', draw: (g) => g.append('circle').attr('cx', 13).attr('r', 4).attr('fill', '#2a9d4b') },
      { label: 'KF estimate', draw: (g) => g.append('line').attr('x2', 26).attr('stroke', '#c0392b').attr('stroke-width', 2.5) },
      { label: '±2σ band', draw: (g) => g.append('rect').attr('y', -7).attr('width', 26).attr('height', 14).attr('fill', 'rgba(192,57,43,0.25)') },
    ];
    items.forEach((it, i) => {
      const g = lg.append('g').attr('transform', `translate(${i * 140},0)`);
      it.draw(g);
      g.append('text').attr('x', 32).attr('y', 5).attr('class', 'legend-txt').text(it.label);
    });

    const qS = document.getElementById('q-slider');
    const rS = document.getElementById('r-slider');
    const qO = document.getElementById('q-out');
    const rO = document.getElementById('r-out');
    const tie = document.getElementById('tie-world');
    const stats = document.getElementById('sim-stats');

    const fmt = (v) => (v >= 10 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toExponential(1));

    function update() {
      const qF = Math.pow(10, +qS.value);
      const rF = Math.pow(10, +rS.value);
      qO.value = fmt(qF);
      rO.value = fmt(rF);
      const qW = tie.checked ? qF : WORLD_Q;
      const rW = tie.checked ? rF : WORLD_R;
      const s = simulate(qW, rW, qF, rF);

      const lo = d3.min(s.z.concat(s.est.map((e, k) => e - 2 * s.sig[k])));
      const hi = d3.max(s.z.concat(s.est.map((e, k) => e + 2 * s.sig[k])));
      const pad = 0.05 * (hi - lo || 1);
      y.domain([lo - pad, hi + pad]);

      const idx = d3.range(N);
      gBand.attr('d', d3.area().x((k) => x(s.t[k]))
        .y0((k) => y(s.est[k] - 2 * s.sig[k])).y1((k) => y(s.est[k] + 2 * s.sig[k]))(idx));
      gTrue.attr('d', d3.line().x((k) => x(s.t[k])).y((k) => y(s.p[k]))(idx));
      gEst.attr('d', d3.line().x((k) => x(s.t[k])).y((k) => y(s.est[k]))(idx));
      gMeas.selectAll('circle').data(idx).join('circle')
        .attr('cx', (k) => x(s.t[k])).attr('cy', (k) => y(s.z[k]))
        .attr('r', 3.2).attr('fill', '#2a9d4b').attr('opacity', 0.75);
      gx.call(d3.axisBottom(x).ticks(12));
      gy.call(d3.axisLeft(y).ticks(6));

      stats.textContent =
        `RMSE: measurements ${s.rmseMeas.toFixed(2)} m, estimate ${s.rmseEst.toFixed(2)} m | ` +
        `truth inside 2σ band: ${(100 * s.coverage).toFixed(0)}% | final position gain K = ${s.gain.toFixed(3)}` +
        (tie.checked ? '' : ` | world fixed: q = ${WORLD_Q}, R = ${WORLD_R}`);
    }

    qS.addEventListener('input', update);
    rS.addEventListener('input', update);
    tie.addEventListener('change', update);
    document.getElementById('reseed').addEventListener('click', () => { seed += 1; redraw(); update(); });
    update();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
