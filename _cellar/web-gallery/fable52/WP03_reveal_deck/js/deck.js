/* Kalman filter deck: reveal.js setup, covariance ellipse figures, d3 tracking simulation */
(function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Deck geometry: landscape by default, portrait on narrow viewports
  // ---------------------------------------------------------------------
  const NARROW_MAX = 700;
  const isNarrow = () => window.innerWidth < NARROW_MAX;
  const deckDims = (narrow) => narrow
    ? { width: 420, height: 900, margin: 0.02 }
    : { width: 1280, height: 720, margin: 0.04 };

  let narrow = isNarrow();
  document.documentElement.classList.toggle('narrow', narrow);

  // ---------------------------------------------------------------------
  // Covariance ellipse figures (auto-animate pair)
  // ---------------------------------------------------------------------
  // Worked example: state [position, velocity], position-only measurement
  const ELL = (function () {
    const x0 = [5.0, 2.0];
    const P0 = [[4.0, 1.5], [1.5, 1.0]];
    const z = 6.5, R = 1.0;
    const S = P0[0][0] + R;
    const K = [P0[0][0] / S, P0[1][0] / S];
    const x1 = [x0[0] + K[0] * (z - x0[0]), x0[1] + K[1] * (z - x0[0])];
    const P1 = [
      [P0[0][0] - K[0] * P0[0][0], P0[0][1] - K[0] * P0[0][1]],
      [P0[1][0] - K[1] * P0[0][0], P0[1][1] - K[1] * P0[0][1]]
    ];
    return { x0, P0, x1, P1, z, R };
  })();

  // 2-sigma ellipse in pixel space: center, full axis lengths, rotation (deg, CSS sense)
  function ellipsePx(mean, P, sx, sy) {
    const a = P[0][0] * sx(1) * sx(1);
    const b = -P[0][1] * sx(1) * sy(1);
    const d = P[1][1] * sy(1) * sy(1);
    const tr = a + d;
    const disc = Math.sqrt((a - d) * (a - d) / 4 + b * b);
    const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
    const theta = 0.5 * Math.atan2(2 * b, a - d);
    return {
      cx: sx.pos(mean[0]), cy: sy.pos(mean[1]),
      w: 4 * Math.sqrt(l1), h: 4 * Math.sqrt(l2),
      deg: theta * 180 / Math.PI
    };
  }

  function buildEllipsePlots() {
    const W = narrow ? 380 : 540, H = narrow ? 270 : 430;
    const m = { l: 46, r: 10, t: 10, b: 40 };
    const xs = d3.scaleLinear().domain([0, 10]).range([m.l, W - m.r]);
    const ys = d3.scaleLinear().domain([-0.5, 4.5]).range([H - m.b, m.t]);
    const sx = (v) => v * (xs(1) - xs(0)); sx.pos = xs;
    const sy = (v) => v * (ys(0) - ys(1)); sy.pos = ys;
    const prior = ellipsePx(ELL.x0, ELL.P0, sx, sy);
    const post = ellipsePx(ELL.x1, ELL.P1, sx, sy);

    document.querySelectorAll('.ellplot').forEach((el) => {
      const stage = el.dataset.stage;
      const e = stage === 'prior' ? prior : post;
      el.innerHTML = '';
      el.style.width = W + 'px';
      el.style.height = H + 'px';

      const svg = d3.select(el).append('svg').attr('width', W).attr('height', H)
        .attr('role', 'img')
        .attr('aria-label', stage === 'prior'
          ? 'Prior 2-sigma covariance ellipse in the position-velocity plane'
          : 'Posterior 2-sigma covariance ellipse, smaller than the prior, next to the measurement strip');
      svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`)
        .call(d3.axisBottom(xs).ticks(5).tickSize(-(H - m.b - m.t)).tickFormat(''))
        .call((g) => g.select('.domain').remove());
      svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`)
        .call(d3.axisLeft(ys).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(''))
        .call((g) => g.select('.domain').remove());
      svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`)
        .call(d3.axisBottom(xs).ticks(5));
      svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`)
        .call(d3.axisLeft(ys).ticks(5));
      svg.append('text').attr('class', 'axis-label').attr('x', (m.l + W - m.r) / 2).attr('y', H - 6)
        .attr('text-anchor', 'middle').text('position (m)');
      svg.append('text').attr('class', 'axis-label')
        .attr('transform', `translate(13,${(m.t + H - m.b) / 2}) rotate(-90)`)
        .attr('text-anchor', 'middle').text('velocity (m/s)');

      if (stage === 'post') {
        // Measurement strip z +/- 2 sqrt(R) and prior outline
        const half = 2 * Math.sqrt(ELL.R);
        svg.append('rect').attr('class', 'strip')
          .attr('x', xs(ELL.z - half)).attr('y', m.t)
          .attr('width', xs(ELL.z + half) - xs(ELL.z - half)).attr('height', H - m.b - m.t);
        svg.append('line').attr('class', 'strip-line')
          .attr('x1', xs(ELL.z)).attr('x2', xs(ELL.z)).attr('y1', m.t).attr('y2', H - m.b);
        svg.append('ellipse').attr('class', 'ghost')
          .attr('cx', prior.cx).attr('cy', prior.cy).attr('rx', prior.w / 2).attr('ry', prior.h / 2)
          .attr('transform', `rotate(${prior.deg},${prior.cx},${prior.cy})`);
      }

      // Matched elements for auto-animate: unrotated box, rotation on the child
      const box = document.createElement('div');
      box.className = 'ell-box';
      box.dataset.id = 'cov-ellipse';
      box.style.cssText = `left:${e.cx - e.w / 2}px;top:${e.cy - e.h / 2}px;width:${e.w}px;height:${e.h}px;`;
      const rot = document.createElement('div');
      rot.className = 'ell-rot';
      rot.dataset.deg = e.deg;
      rot.dataset.degPrior = prior.deg;
      rot.dataset.degPost = post.deg;
      rot.style.transform = `rotate(${e.deg}deg)`;
      box.appendChild(rot);
      el.appendChild(box);

      const mean = document.createElement('div');
      mean.className = 'ell-mean';
      mean.dataset.id = 'cov-mean';
      mean.style.cssText = `left:${e.cx - 6}px;top:${e.cy - 6}px;`;
      el.appendChild(mean);

      const tag = document.createElement('div');
      tag.className = 'ell-tag';
      tag.textContent = stage === 'prior' ? 'prior (2σ)' : 'posterior (2σ)';
      tag.style.cssText = stage === 'prior'
        ? `left:${prior.cx - 44}px;top:${prior.cy - 2 * Math.sqrt(ELL.P0[1][1]) * sy(1) - 30}px;`
        : `left:${post.cx - 56}px;top:${post.cy - 2 * Math.sqrt(ELL.P1[1][1]) * sy(1) - 30}px;`;
      el.appendChild(tag);
      if (stage === 'post') {
        const ztag = document.createElement('div');
        ztag.className = 'ell-tag';
        ztag.textContent = 'measurement z';
        ztag.style.cssText = `left:${xs(ELL.z) + 6}px;top:${H - m.b - 26}px;`;
        el.appendChild(ztag);
      }
    });
  }

  // Tilt is not covered by auto-animate (it only translates and scales the box),
  // so rotate the child over the same duration
  function animateEllipseTilt(fromSlide, toSlide) {
    if (!fromSlide || !toSlide) return;
    const from = fromSlide.querySelector('.ell-rot');
    const to = toSlide.querySelector('.ell-rot');
    if (!from || !to) return;
    to.style.transition = 'none';
    to.style.transform = `rotate(${from.dataset.deg}deg)`;
    void to.offsetWidth;
    to.style.transition = 'transform 1s ease';
    to.style.transform = `rotate(${to.dataset.deg}deg)`;
  }

  // ---------------------------------------------------------------------
  // 1D constant-velocity tracking simulation
  // ---------------------------------------------------------------------
  const SIM = { N: 120, dt: 0.25, v0: 1.2, seed: 7, qWorld: null, rWorld: null, data: null };
  const el = (id) => document.getElementById(id);

  // Seeded standard-normal draws (mulberry32 + Box-Muller)
  function gaussians(seed, n) {
    let s = seed >>> 0;
    const u = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
    }
    return out;
  }

  let noiseA = gaussians(SIM.seed, SIM.N);
  let noiseZ = gaussians(SIM.seed + 1000, SIM.N);

  // Simulate truth and measurements with (qW, rW); run the filter with (qF, rF)
  function simulate(qW, rW, qF, rF) {
    const { N, dt } = SIM;
    const rows = [];
    let p = 0, v = SIM.v0;
    let xp = 0, xv = 0, P00 = 25, P01 = 0, P11 = 4;
    let K0 = 0;
    for (let k = 0; k < N; k++) {
      if (k > 0) {
        // Truth: piecewise-constant random acceleration
        const a = Math.sqrt(qW) * noiseA[k];
        p += v * dt + 0.5 * a * dt * dt;
        v += a * dt;
        // Predict
        xp += xv * dt;
        const n00 = P00 + 2 * dt * P01 + dt * dt * P11 + qF * dt ** 4 / 4;
        const n01 = P01 + dt * P11 + qF * dt ** 3 / 2;
        P11 += qF * dt * dt;
        P00 = n00; P01 = n01;
      }
      const z = p + Math.sqrt(rW) * noiseZ[k];
      // Update
      const S = P00 + rF;
      K0 = P00 / S;
      const K1 = P01 / S;
      const y = z - xp;
      xp += K0 * y;
      xv += K1 * y;
      P11 -= K1 * P01;
      P01 *= (1 - K0);
      P00 *= (1 - K0);
      rows.push({ t: k * dt, p, z, est: xp, sd: Math.sqrt(P00), K: K0 });
    }
    return rows;
  }

  const fmt = (v) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
  let chart = null;

  function buildSimChart() {
    const host = el('sim-chart');
    host.innerHTML = '';
    const W = narrow ? 392 : 860, H = narrow ? 300 : 500;
    const m = narrow ? { l: 40, r: 8, t: 8, b: 36 } : { l: 52, r: 12, t: 10, b: 42 };
    const svg = d3.select(host).append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img')
      .attr('aria-label', 'Position versus time: true path, noisy measurements, and Kalman estimate with a 2-sigma band');
    const x = d3.scaleLinear().domain([0, (SIM.N - 1) * SIM.dt]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().range([H - m.b, m.t]);
    const gGrid = svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(narrow ? 6 : 10));
    const gY = svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`);
    svg.append('text').attr('class', 'axis-label').attr('x', (m.l + W - m.r) / 2).attr('y', H - 5)
      .attr('text-anchor', 'middle').text('time (s)');
    svg.append('text').attr('class', 'axis-label')
      .attr('transform', `translate(12,${(m.t + H - m.b) / 2}) rotate(-90)`)
      .attr('text-anchor', 'middle').text('position (m)');
    const band = svg.append('path').attr('class', 'band');
    const truth = svg.append('path').attr('class', 'truth');
    const gMeas = svg.append('g');
    const est = svg.append('path').attr('class', 'est');
    const cursor = svg.append('line').attr('class', 'cursor').attr('y1', m.t).attr('y2', H - m.b)
      .style('display', 'none');
    const overlay = svg.append('rect').attr('x', m.l).attr('y', m.t)
      .attr('width', W - m.l - m.r).attr('height', H - m.b - m.t)
      .attr('fill', 'transparent');

    const show = (event) => {
      if (!SIM.data) return;
      const [px] = d3.pointer(event, svg.node());
      const i = Math.max(0, Math.min(SIM.N - 1, Math.round(x.invert(px) / SIM.dt)));
      const d = SIM.data[i];
      cursor.style('display', null).attr('x1', x(d.t)).attr('x2', x(d.t));
      el('sim-hover').textContent =
        `t = ${d.t.toFixed(2)} s · true ${d.p.toFixed(2)} m · measured ${d.z.toFixed(2)} m · ` +
        `estimate ${d.est.toFixed(2)} ± ${(2 * d.sd).toFixed(2)} m`;
    };
    overlay.on('pointermove', show).on('pointerdown', show)
      .on('pointerleave', () => {
        cursor.style('display', 'none');
        el('sim-hover').textContent = 'Hover or tap the chart to read values.';
      });

    chart = { x, y, gGrid, gY, band, truth, gMeas, est, W, m, r: narrow ? 2.6 : 3.4 };
  }

  function updateSim() {
    const q = Math.pow(10, +el('sim-q').value);
    const r = Math.pow(10, +el('sim-r').value);
    const frozen = el('sim-freeze').checked;
    if (!frozen || SIM.qWorld === null) { SIM.qWorld = q; SIM.rWorld = r; }

    const data = simulate(SIM.qWorld, SIM.rWorld, q, r);
    SIM.data = data;

    el('sim-q-out').textContent = `${fmt(q)} m²/s⁴`;
    el('sim-r-out').textContent = `${fmt(r)} m²`;
    el('sim-world').textContent = frozen
      ? `World fixed at Q = ${fmt(SIM.qWorld)}, R = ${fmt(SIM.rWorld)}. Filter assumes the slider values.`
      : 'World and filter share the slider values.';
    const rms = (f) => Math.sqrt(d3.mean(data, f));
    el('sim-k').textContent = data[data.length - 1].K.toFixed(3);
    el('sim-rms-z').textContent = `${rms((d) => (d.z - d.p) ** 2).toFixed(2)} m`;
    el('sim-rms-x').textContent = `${rms((d) => (d.est - d.p) ** 2).toFixed(2)} m`;
    el('sim-cover').textContent =
      `${Math.round(100 * d3.mean(data, (d) => (Math.abs(d.est - d.p) <= 2 * d.sd ? 1 : 0)))}%`;

    if (!chart) return;
    const { x, y } = chart;
    const lo = d3.min(data, (d) => Math.min(d.p, d.z, d.est - 2 * d.sd));
    const hi = d3.max(data, (d) => Math.max(d.p, d.z, d.est + 2 * d.sd));
    y.domain([lo, hi]).nice();
    chart.gY.call(d3.axisLeft(y).ticks(6));
    chart.gGrid.call(d3.axisLeft(y).ticks(6).tickSize(-(chart.W - chart.m.l - chart.m.r)).tickFormat(''));
    chart.band.attr('d', d3.area().x((d) => x(d.t)).y0((d) => y(d.est - 2 * d.sd)).y1((d) => y(d.est + 2 * d.sd))(data));
    chart.truth.attr('d', d3.line().x((d) => x(d.t)).y((d) => y(d.p))(data));
    chart.est.attr('d', d3.line().x((d) => x(d.t)).y((d) => y(d.est))(data));
    chart.gMeas.selectAll('circle').data(data).join('circle')
      .attr('class', 'meas').attr('r', chart.r)
      .attr('cx', (d) => x(d.t)).attr('cy', (d) => y(d.z));
  }

  function initSimControls() {
    ['sim-q', 'sim-r'].forEach((id) => {
      el(id).addEventListener('input', updateSim);
      el(id).addEventListener('change', updateSim);
    });
    el('sim-freeze').addEventListener('change', updateSim);
    el('sim-reseed').addEventListener('click', () => {
      SIM.seed += 1;
      noiseA = gaussians(SIM.seed, SIM.N);
      noiseZ = gaussians(SIM.seed + 1000, SIM.N);
      updateSim();
    });
    // Keep arrow keys on the controls from changing slides
    document.querySelector('.sim-controls').addEventListener('keydown', (e) => e.stopPropagation());
  }

  // ---------------------------------------------------------------------
  // Equation fragments: \fr{n}{...} renders as span.fragment.fN; map N to
  // data-fragment-index so terms and captions reveal together
  // ---------------------------------------------------------------------
  function indexMathFragments() {
    if (!document.querySelector('.reveal .katex .fragment')) return false;
    // Captions carry the same fN class; reveal renumbers indices on each sort
    document.querySelectorAll('.reveal .fragment').forEach((s) => {
      const hit = /(?:^|\s)f(\d+)(?:\s|$)/.exec(s.className);
      if (hit) s.setAttribute('data-fragment-index', hit[1]);
    });
    Reveal.getSlides().forEach((slide) => {
      if (slide.querySelector('.katex .fragment')) Reveal.syncFragments(slide);
    });
    Reveal.layout();
    return true;
  }

  // ---------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------
  buildEllipsePlots();
  buildSimChart();
  initSimControls();
  updateSim();

  Reveal.initialize(Object.assign({
    hash: true,
    center: false,
    controls: true,
    progress: true,
    slideNumber: 'c/t',
    transition: 'slide',
    autoAnimateDuration: 1.0,
    scrollActivationWidth: null,
    katex: {
      local: '../../_nm/katex@0.19.0',
      trust: (ctx) => ctx.command === '\\htmlClass',
      strict: false,
      throwOnError: false,
      macros: {
        '\\m': '\\mathbf{#1}',
        '\\T': '^{\\mathsf{T}}',
        '\\xm': '\\hat{\\mathbf{x}}_k^{-}',
        '\\xp': '\\hat{\\mathbf{x}}_k^{+}',
        '\\xpp': '\\hat{\\mathbf{x}}_{k-1}^{+}',
        '\\Pm': '\\mathbf{P}_k^{-}',
        '\\Pp': '\\mathbf{P}_k^{+}',
        '\\Ppp': '\\mathbf{P}_{k-1}^{+}',
        '\\fr': '\\htmlClass{fragment f#1}{#2}'
      }
    },
    plugins: [RevealMath.KaTeX, RevealNotes]
  }, deckDims(narrow))).then(() => {
    // KaTeX is rendered by the math plugin after its scripts load
    const timer = setInterval(() => { if (indexMathFragments()) clearInterval(timer); }, 50);
    setTimeout(() => clearInterval(timer), 15000);

    Reveal.on('slidechanged', (ev) => {
      if (ev.previousSlide && ev.previousSlide.hasAttribute('data-auto-animate') &&
          ev.currentSlide.hasAttribute('data-auto-animate')) {
        animateEllipseTilt(ev.previousSlide, ev.currentSlide);
      }
    });
  });

  // Rebuild size-dependent figures when crossing the narrow breakpoint
  window.addEventListener('resize', () => {
    const now = isNarrow();
    if (now === narrow) return;
    narrow = now;
    document.documentElement.classList.toggle('narrow', narrow);
    buildEllipsePlots();
    buildSimChart();
    updateSim();
    Reveal.configure(deckDims(narrow));
    Reveal.layout();
  });
})();
