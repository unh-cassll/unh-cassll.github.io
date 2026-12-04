// Constant-velocity Kalman filter demo for the reveal deck (uses the d3 global).
(function () {
  "use strict";

  var DT = 0.1;        // s, sample interval
  var N = 150;         // steps (15 s)
  var V0 = 1.5;        // m/s, true initial velocity
  var SIG_A = 0.3;     // m/s^2, true acceleration noise std per step
  var SEED = 20261120; // fixed seed so the noise pattern is stable while sliders move

  var W = 960, H = 440;
  var M = { l: 64, r: 20 };
  var PANEL_POS = { top: 14, bottom: 236 };
  var PANEL_VEL = { top: 268, bottom: 396 };
  var POS_DOMAIN = [-12, 30];
  var VEL_DOMAIN = [-2.5, 4.5];

  var svg = d3.select("#sim-svg");
  var qSlider = document.getElementById("sim-q");
  var rSlider = document.getElementById("sim-r");
  var qOut = document.getElementById("sim-q-out");
  var rOut = document.getElementById("sim-r-out");
  var readout = document.getElementById("sim-readout");
  if (!svg.node() || !qSlider || !rSlider) return;

  // Seeded PRNG (mulberry32) and Box-Muller normals
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var rng = mulberry32(SEED);
  function gauss() {
    var u = 0;
    while (u === 0) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  }
  var accNoise = d3.range(N).map(gauss);
  var measNoise = d3.range(N + 1).map(gauss);

  // True trajectory: constant velocity with random acceleration
  var truth = [{ t: 0, x: 0, v: V0 }];
  for (var k = 1; k <= N; k++) {
    var prev = truth[k - 1];
    var a = SIG_A * accNoise[k - 1];
    truth.push({
      t: k * DT,
      x: prev.x + prev.v * DT + 0.5 * a * DT * DT,
      v: prev.v + a * DT
    });
  }

  // Kalman filter for the state [position, velocity] with position-only measurements.
  // q: continuous white-acceleration spectral density (m^2/s^3); R: measurement variance (m^2).
  function runFilter(q, R) {
    var Q11 = q * DT * DT * DT / 3, Q12 = q * DT * DT / 2, Q22 = q * DT;
    var z = truth.map(function (s, i) { return s.x + Math.sqrt(R) * measNoise[i]; });

    // Initial state: first measurement, zero velocity; diagonal prior covariance
    var x0 = z[0], x1 = 0;
    var P00 = R, P01 = 0, P11 = 1;
    var est = [{ x: x0, v: x1, s0: Math.sqrt(P00), s1: Math.sqrt(P11) }];
    var gain0 = 0, gain1 = 0;

    for (var k = 1; k <= N; k++) {
      // Predict: x = F x, P = F P F^T + Q with F = [[1, DT], [0, 1]]
      var nx0 = x0 + DT * x1;
      var nx1 = x1;
      var nP00 = P00 + 2 * DT * P01 + DT * DT * P11 + Q11;
      var nP01 = P01 + DT * P11 + Q12;
      var nP11 = P11 + Q22;
      x0 = nx0; x1 = nx1; P00 = nP00; P01 = nP01; P11 = nP11;

      // Update: K = P H^T / (H P H^T + R), H = [1, 0]
      var S = P00 + R;
      var g0 = P00 / S, g1 = P01 / S;
      var innov = z[k] - x0;
      x0 += g0 * innov;
      x1 += g1 * innov;
      // P = (I - K H) P, using pre-update entries
      var uP00 = (1 - g0) * P00;
      var uP01 = (1 - g0) * P01;
      var uP11 = P11 - g1 * P01;
      P00 = uP00; P01 = uP01; P11 = uP11;
      gain0 = g0; gain1 = g1;

      est.push({ x: x0, v: x1, s0: Math.sqrt(P00), s1: Math.sqrt(P11) });
    }
    return { z: z, est: est, gain0: gain0, gain1: gain1 };
  }

  function rms(values) {
    return Math.sqrt(d3.mean(values, function (d) { return d * d; }));
  }

  function render() {
    var q = Math.pow(10, +qSlider.value);
    var R = Math.pow(10, +rSlider.value);
    qOut.textContent = q.toFixed(3) + " m²/s³";
    rOut.textContent = R.toFixed(2) + " m²";

    var run = runFilter(q, R);
    var est = run.est, z = run.z;

    var tMax = N * DT;
    var xT = d3.scaleLinear().domain([0, tMax]).range([M.l, W - M.r]);
    var yP = d3.scaleLinear().domain(POS_DOMAIN).range([PANEL_POS.bottom, PANEL_POS.top]);
    var yV = d3.scaleLinear().domain(VEL_DOMAIN).range([PANEL_VEL.bottom, PANEL_VEL.top]);

    svg.selectAll("*").remove();

    var defs = svg.append("defs");
    [["sim-clip-pos", PANEL_POS], ["sim-clip-vel", PANEL_VEL]].forEach(function (c) {
      defs.append("clipPath").attr("id", c[0]).append("rect")
        .attr("x", M.l).attr("y", c[1].top)
        .attr("width", W - M.l - M.r).attr("height", c[1].bottom - c[1].top);
    });

    // Position panel
    var gp = svg.append("g").attr("clip-path", "url(#sim-clip-pos)");
    gp.append("path")
      .attr("fill", "#bee3f8").attr("fill-opacity", 0.8).attr("stroke", "none")
      .attr("d", d3.area()
        .x(function (d) { return xT(d.t); })
        .y0(function (d, i) { return yP(est[i].x - 2 * est[i].s0); })
        .y1(function (d, i) { return yP(est[i].x + 2 * est[i].s0); })
        (truth));
    gp.selectAll("circle.meas").data(z).join("circle")
      .attr("class", "meas")
      .attr("cx", function (d, i) { return xT(i * DT); })
      .attr("cy", function (d) { return yP(d); })
      .attr("r", 2.5).attr("fill", "#718096").attr("fill-opacity", 0.7);
    gp.append("path")
      .attr("fill", "none").attr("stroke", "#1a365d").attr("stroke-width", 2.5)
      .attr("d", d3.line()
        .x(function (d) { return xT(d.t); })
        .y(function (d) { return yP(d.x); })
        (est.map(function (e, i) { return { t: i * DT, x: e.x }; })));
    gp.append("path")
      .attr("fill", "none").attr("stroke", "#2d3748").attr("stroke-width", 2)
      .attr("stroke-dasharray", "8 5")
      .attr("d", d3.line()
        .x(function (d) { return xT(d.t); })
        .y(function (d) { return yP(d.x); })(truth));

    svg.append("g").attr("transform", "translate(" + M.l + ",0)")
      .call(d3.axisLeft(yP).ticks(6))
      .call(function (g) { g.selectAll("text").style("font-size", "15px"); });
    svg.append("text").attr("x", 14).attr("y", (PANEL_POS.top + PANEL_POS.bottom) / 2)
      .attr("transform", "rotate(-90 14 " + (PANEL_POS.top + PANEL_POS.bottom) / 2 + ")")
      .attr("text-anchor", "middle").text("position (m)");

    // Velocity panel
    var gv = svg.append("g").attr("clip-path", "url(#sim-clip-vel)");
    gv.append("path")
      .attr("fill", "#bee3f8").attr("fill-opacity", 0.8).attr("stroke", "none")
      .attr("d", d3.area()
        .x(function (d) { return xT(d.t); })
        .y0(function (d, i) { return yV(est[i].v - 2 * est[i].s1); })
        .y1(function (d, i) { return yV(est[i].v + 2 * est[i].s1); })
        (truth));
    gv.append("path")
      .attr("fill", "none").attr("stroke", "#1a365d").attr("stroke-width", 2.5)
      .attr("d", d3.line()
        .x(function (d) { return xT(d.t); })
        .y(function (d) { return yV(d.v); })
        (est.map(function (e, i) { return { t: i * DT, v: e.v }; })));
    gv.append("path")
      .attr("fill", "none").attr("stroke", "#2d3748").attr("stroke-width", 2)
      .attr("stroke-dasharray", "8 5")
      .attr("d", d3.line()
        .x(function (d) { return xT(d.t); })
        .y(function (d) { return yV(d.v); })(truth));

    svg.append("g").attr("transform", "translate(0," + PANEL_VEL.bottom + ")")
      .call(d3.axisBottom(xT).ticks(10));
    svg.append("g").attr("transform", "translate(" + M.l + ",0)")
      .call(d3.axisLeft(yV).ticks(4));
    svg.append("text").attr("x", 14).attr("y", (PANEL_VEL.top + PANEL_VEL.bottom) / 2)
      .attr("transform", "rotate(-90 14 " + (PANEL_VEL.top + PANEL_VEL.bottom) / 2 + ")")
      .attr("text-anchor", "middle").text("velocity (m/s)");
    svg.append("text").attr("x", (M.l + W - M.r) / 2).attr("y", H - 4)
      .attr("text-anchor", "middle").text("time (s)");

    // Legend inside position panel
    var lg = svg.append("g").attr("transform", "translate(" + (M.l + 12) + "," + (PANEL_POS.top + 6) + ")");
    lg.append("line").attr("x1", 0).attr("x2", 26).attr("y1", 8).attr("y2", 8)
      .attr("stroke", "#2d3748").attr("stroke-dasharray", "8 5").attr("stroke-width", 2);
    lg.append("text").attr("x", 32).attr("y", 13).text("true path");
    lg.append("circle").attr("cx", 13).attr("cy", 28).attr("r", 2.5).attr("fill", "#718096");
    lg.append("text").attr("x", 32).attr("y", 33).text("measurement");
    lg.append("line").attr("x1", 0).attr("x2", 26).attr("y1", 52).attr("y2", 52)
      .attr("stroke", "#1a365d").attr("stroke-width", 2.5);
    lg.append("text").attr("x", 32).attr("y", 57).text("Kalman estimate");
    lg.append("rect").attr("x", 0).attr("y", 64).attr("width", 26).attr("height", 10).attr("fill", "#bee3f8");
    lg.append("text").attr("x", 32).attr("y", 74).text("±2σ band");

    // Readout
    var zErr = rms(z.map(function (zi, i) { return zi - truth[i].x; }));
    var fErr = rms(est.map(function (e, i) { return e.x - truth[i].x; }));
    readout.textContent =
      "RMS position error: measurements " + zErr.toFixed(2) + " m, Kalman estimate " + fErr.toFixed(2) +
      " m. Final position gain K = " + run.gain0.toFixed(3) + ", velocity gain K = " + run.gain1.toFixed(3) + ".";
  }

  qSlider.addEventListener("input", render);
  rSlider.addEventListener("input", render);
  render();
})();
