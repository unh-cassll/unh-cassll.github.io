// deck.js — live D3 Kalman-filter simulation for the reveal.js deck.
// 1-D constant-velocity tracking: true path, noisy measurements, Kalman estimate, and a 2-sigma band.
// Sliders for process noise Q and measurement noise R re-run the filter in real time. No network, small state.
// d3 is loaded as a classic script in index.html (its dist bundle is UMD); grab it from the global scope.
(function () {
  const wrap = document.getElementById('sim-wrap');
  const d3 = window.d3;
  if (!wrap || !d3 || typeof d3.select !== 'function') return;

  // ---- Model: state = [position, velocity]; measure position only ------------------------------------
  const dt = 1.0;
  const TOTAL = 200;          // length of the generated run (kept small on purpose)
  const WINDOW = 120;         // points visible in the scrolling plot

  const TRUE_V = 1.6;                    // constant true velocity (units/step)

  // A fixed seed makes "truth" + measurements reproducible, so a slider only changes the filter.
  let seed = 1234567;
  function randn() {           // Box-Muller with an LCG, seeded
    let u = 0, v = 0;
    while (u === 0) u = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    while (v === 0) v = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  const truth = new Array(TOTAL);   // true position each step
  const meas = new Array(TOTAL);    // noisy measurements
  function buildData(measSigma) {
    seed = 1234567;
    let x = 0;
    for (let t = 0; t < TOTAL; t++) {
      truth[t] = x;
      meas[t] = x + randn() * measSigma;
      x += TRUE_V + randn() * 0.02;  // tiny model jitter so R/Q interplay is visible
    }
  }

  // ---- 2x2 matrix helpers (flat [p00, p01, p10, p11]) ----------------------------------------------
  const T = (m) => [m[0], m[2], m[1], m[3]];                       // transpose
  function mulA(a, b) {                                            // 2x2 * 2x2
    return [a[0]*b[0]+a[1]*b[2], a[0]*b[1]+a[1]*b[3],
            a[2]*b[0]+a[3]*b[2], a[2]*b[1]+a[3]*b[3]];
  }
  const ADD = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2], a[3]+b[3]];

  function kalmanRun(q, r) {
    const F = [1, dt, 0, 1];
    const Q = [q * (dt*dt*dt/4), q * (dt*dt/2),
               q * (dt*dt/2),     q * dt + 1e-9];                 // process-noise covariance ~ q
    let xhat = [0, TRUE_V];                                       // initial estimate
    let P = [4, 0, 0, 4];                                         // initial covariance

    const est = new Array(TOTAL);
    const bandUp = new Array(TOTAL);
    const bandLo = new Array(TOTAL);
    for (let t = 0; t < TOTAL; t++) {
      // ---- Predict ----
      xhat = [F[0]*xhat[0] + F[1]*xhat[1], F[2]*xhat[0] + F[3]*xhat[1]];
      P = ADD(mulA(mulA(F, P), T(F)), Q);

      // ---- Update (measure position) ----
      const y = meas[t] - xhat[0];                  // innovation
      const S = P[0] + r;                           // innovation variance (H=[1,0])
      const k0 = P[0] / S, k1 = P[2] / S;           // Kalman gain K = P H^T / S
      xhat = [xhat[0] + k0 * y, xhat[1] + k1 * y];
      // P = (I - K H) P  with K=[k0,k1]^T, H=[1,0]  ->  I-KH = [[1-k0,0],[-k1,1]]
      const IKH = [1 - k0, 0, -k1, 1];
      P = mulA(IKH, P);

      est[t] = xhat[0];
      const w = 2 * Math.sqrt(Math.max(P[0], 0));  // +/- 2 standard deviations
      bandUp[t] = xhat[0] + w;
      bandLo[t] = xhat[0] - w;
    }
    return { est, bandUp, bandLo };
  }

  // ---- Chart setup -------------------------------------------------------------------------------
  const chartEl = document.getElementById('sim-chart');
  const m = { top: 18, right: 20, bottom: 34, left: 46 };
  const svg = d3.select(chartEl).append('svg')
      .attr('viewBox', '0 0 940 340')
      .attr('preserveAspectRatio', 'xMidYMid meet')
      .style('width', '100%').style('height', 'auto').style('display', 'block');

  const W = 940, Hh = 340;
  const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);
  const iw = W - m.left - m.right, ih = Hh - m.top - m.bottom;

  const xScale = d3.scaleLinear().domain([0, WINDOW - 1]).range([0, iw]);
  const yScale = d3.scaleLinear().range([ih, 0]);

  const gGridY = g.append('g');
  const axisX = g.append('g').attr('transform', `translate(0,${ih})`);
  const axisY = g.append('g');
  const bandPath = g.append('path').attr('fill', 'var(--band)').attr('stroke', 'none');
  const estPath = g.append('path').attr('fill', 'none').attr('stroke', 'var(--est)').attr('stroke-width', 2);
  const truePath = g.append('path').attr('fill', 'none').attr('stroke', 'var(--true)')
      .attr('stroke-width', 1.6).attr('stroke-dasharray', '5 3');
  const measG = g.append('g');

  // ---- State / animation loop --------------------------------------------------------------------
  let q = 0.020, r = 0.30;      // defaults (scaled below)
  let step = 0;
  let running = true;
  let timer = null;

  // Latest filter run — render() reads these module-level holders (not the local consts in kalmanRun).
  let curEst = new Array(TOTAL);
  let curBandUp = new Array(TOTAL);
  let curBandLo = new Array(TOTAL);

  const roStep = document.getElementById('ro-step');
  const roEst = document.getElementById('ro-est');
  const roBand = document.getElementById('ro-band');
  const qOut = document.getElementById('q-out');
  const rOut = document.getElementById('r-out');
  const playOut = document.getElementById('play-out');

  function render() {
    const n = Math.min(step, WINDOW);                 // visible window end
    const x0 = Math.max(0, step - WINDOW);
    const domain = [x0, Math.max(WINDOW - 1, step)];

    // position range from data in the visible window (with a little padding)
    let lo = Infinity, hi = -Infinity;
    for (let t = x0; t < step; t++) {
      lo = Math.min(lo, truth[t], curBandLo[t]);
      hi = Math.max(hi, truth[t], curBandUp[t]);
      if (t >= 0 && t < TOTAL) { lo = Math.min(lo, meas[t]); hi = Math.max(hi, meas[t]); }
    }
    const pad = (hi - lo || 1) * 0.12;
    yScale.domain([lo - pad, hi + pad]);

    axisX.transition().duration(60).call(d3.axisBottom(xScale).ticks(8).tickFormat(d3.format('d')));
    axisY.transition().duration(60).call(d3.axisLeft(yScale).ticks(6));

    const toX = (t) => xScale(t - x0);
    const slice = (arr) => { const a = []; for (let t = x0; t < step; t++) a.push([toX(t), arr[t]]); return a; };

    // 2-sigma band as an area of {x, y0, y1} points.
    const up = slice(curBandUp), loArr = slice(curBandLo);
    const areaData = []; for (let i = 0; i < up.length; i++) areaData.push({ x: up[i][0], y0: yScale(loArr[i][1]), y1: yScale(up[i][1]) });
    bandPath.attr('d', d3.area().x(d => d.x).y0(d => d.y0).y1(d => d.y1)(areaData));

    const lineGen = d3.line().x(d => d[0]).y(d => yScale(d[1]));
    estPath.attr('d', lineGen(slice(curEst)));
    truePath.attr('d', lineGen(slice(truth)));

    // measurements across the visible window, as small red dots
    const pts = [];
    for (let t = x0; t < step; t++) if (t >= 0 && t < TOTAL) pts.push([toX(t), meas[t]]);
    measG.selectAll('circle').data(pts).join('circle')
      .attr('cx', d => d[0]).attr('cy', d => yScale(d[1])).attr('r', 3)
      .attr('fill', 'var(--meas)').attr('fill-opacity', 0.7);

    if (roStep) roStep.textContent = String(step);
    if (roEst) roEst.textContent = step ? curEst[step - 1].toFixed(2) : '—';
    if (roBand) roBand.textContent = step ? (2 * Math.sqrt(Math.max(P_live, 0))).toFixed(3) : '—';
  }

  // Track current posterior variance for the live readout (mirror of the loop below).
  let P_live = 4;
  function recomputeLiveCov(qv, rv) {
    const F = [1, dt, 0, 1];
    const Q = [qv*(dt*dt*dt/4), qv*(dt*dt/2), qv*(dt*dt/2), qv*dt + 1e-9];
    let xhat = [0, TRUE_V], P = [4, 0, 0, 4];
    for (let t = 0; t < step && t < TOTAL; t++) {
      xhat = [F[0]*xhat[0] + F[1]*xhat[1], F[2]*xhat[0] + F[3]*xhat[1]];
      P = ADD(mulA(mulA(F, P), T(F)), Q);
      const y = meas[t] - xhat[0];
      const S = P[0] + rv;
      const k0 = P[0]/S, k1 = P[2]/S;
      xhat = [xhat[0]+k0*y, xhat[1]+k1*y];
      P = mulA([1-k0, 0, -k1, 1], P);
    }
    P_live = P[0];
  }

  function applyRun(res) { curEst = res.est; curBandUp = res.bandUp; curBandLo = res.bandLo; }

  function tick() {
    if (step >= TOTAL) { step = 0; }            // loop the demo
    buildData(Math.sqrt(r));                    // measurement std dev = sqrt(r)
    applyRun(kalmanRun(q, r));                  // precompute full estimate arrays
    recomputeLiveCov(q, r);
    render();
    step += 1;
  }

  function start() {
    stop();
    timer = setInterval(() => { tick(); }, 70); // ~14 steps/sec, light on CPU/mem
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  // ---- Controls ----------------------------------------------------------------------------------
  const qEl = document.getElementById('q');
  const rEl = document.getElementById('r');
  const playEl = document.getElementById('play');

  function readSliders() {
    // Map slider index -> physical noise scale.
    q = ( +qEl.value / 100) * 0.10;             // Q in [0, 0.10]
    r = ( +rEl.value / 100) * 1.0;              // R in [0.01, 1.0]
    r = Math.max(r, 0.01);
    if (qOut) qOut.textContent = q.toFixed(3);
    if (rOut) rOut.textContent = r.toFixed(2);
  }

  function onParamChange() {                    // Q/R change: restart the run cleanly
    readSliders();
    step = 0;
    buildData(Math.sqrt(r));
    applyRun(kalmanRun(q, r));
    recomputeLiveCov(q, r);
    render();
    step += 1;
  }

  qEl.addEventListener('input', onParamChange);
  rEl.addEventListener('input', onParamChange);
  playEl.addEventListener('input', () => {
    running = +playEl.value === 1;
    if (playOut) playOut.textContent = running ? 'running' : 'paused';
    running ? start() : stop();
  });

  readSliders();
  tick();        // draw the first frame immediately
  if (running) start();
})();
