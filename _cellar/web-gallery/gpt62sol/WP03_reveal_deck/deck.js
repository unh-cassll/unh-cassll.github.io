"use strict";

const compactLayout = window.matchMedia("(max-width: 640px)");
const processSlider = document.querySelector("#process");
const measurementSlider = document.querySelector("#measurement");
const processValue = document.querySelector("#process-value");
const measurementValue = document.querySelector("#measurement-value");

const dt = 0.4;
const normal = d3.randomNormal.source(d3.randomLcg(0.42))();
const samples = d3.range(61).map(index => {
  const time = index * dt;

  // The cart moves at three speeds. The filter uses one constant-velocity model.
  const position = 1.7 * Math.min(time, 8)
    + 0.25 * Math.max(0, Math.min(time - 8, 7))
    + 2.5 * Math.max(0, time - 15);

  return { time, position, noise: normal() };
});

function track(q, r) {
  // A single random acceleration per interval enters through G = [dt²/2, dt]ᵀ.
  const g0 = dt * dt / 2;
  const g1 = dt;
  const q00 = q * g0 * g0;
  const q01 = q * g0 * g1;
  const q11 = q * g1 * g1;
  let position = 0;
  let velocity = 0;
  let p00 = 64;
  let p01 = 0;
  let p11 = 16;

  return samples.map((sample, index) => {
    if (index > 0) {
      position += dt * velocity;
      p00 += 2 * dt * p01 + dt * dt * p11 + q00;
      p01 += dt * p11 + q01;
      p11 += q11;
    }

    const measurement = sample.position + Math.sqrt(r) * sample.noise;
    const innovation = measurement - position;
    const innovationVariance = p00 + r;
    const positionGain = p00 / innovationVariance;
    const velocityGain = p01 / innovationVariance;
    position += positionGain * innovation;
    velocity += velocityGain * innovation;

    // Joseph covariance update, expanded for H = [1, 0].
    const remaining = 1 - positionGain;
    const nextP00 = remaining ** 2 * p00 + positionGain ** 2 * r;
    const nextP01 = remaining * (p01 - velocityGain * p00) + positionGain * velocityGain * r;
    p11 = p11 - 2 * velocityGain * p01 + velocityGain ** 2 * (p00 + r);
    p00 = nextP00;
    p01 = nextP01;

    const radius = 2 * Math.sqrt(p00);
    return { ...sample, measurement, estimate: position, lower: position - radius, upper: position + radius };
  });
}

function drawChart(target, data, live) {
  const narrow = compactLayout.matches;
  const width = narrow ? 370 : live ? 1090 : 540;
  const height = narrow ? (live ? 285 : 250) : live ? 306 : 312;
  const margin = { top: 28, right: 15, bottom: 36, left: 37 };
  const bottom = height - margin.bottom;
  const right = width - margin.right;
  const x = d3.scaleLinear().domain(d3.extent(data, d => d.time)).range([margin.left, right]);
  const y = d3.scaleLinear().domain(live ? [-30, 65] : [-12, 24]).range([bottom, margin.top]);
  const svg = d3.select(target).selectAll("svg").data([null]).join("svg")
    .attr("class", "chart")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("role", "img")
    .attr("aria-label", live
      ? "Tracker plot showing true position, noisy measurements, the Kalman estimate, and its uncertainty band over time."
      : "Example comparison of the true position, noisy readings, and the Kalman estimate.");

  svg.selectAll("g.x-axis").data([null]).join("g")
    .attr("class", "axis x-axis")
    .attr("transform", `translate(0,${bottom})`)
    .call(d3.axisBottom(x).ticks(narrow ? 4 : 8).tickSize(-(bottom - margin.top)).tickPadding(7));
  svg.selectAll("g.y-axis").data([null]).join("g")
    .attr("class", "axis y-axis")
    .attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(right - margin.left)).tickPadding(6));
  svg.selectAll(".axis text").attr("font-size", narrow ? 12 : 13);

  svg.selectAll("text.axis-caption").data([
    { x: margin.left, y: 15, anchor: "start", label: "Position (m)" },
    { x: right, y: height - 3, anchor: "end", label: "Time (s)" }
  ]).join("text").attr("class", "axis-caption")
    .attr("x", d => d.x).attr("y", d => d.y).attr("text-anchor", d => d.anchor)
    .attr("font-size", narrow ? 13 : 14).text(d => d.label);

  const marks = svg.selectAll("g.marks").data([null]).join("g").attr("class", "marks");
  const area = d3.area().x(d => x(d.time)).y0(d => y(d.lower)).y1(d => y(d.upper));
  marks.selectAll("path.band-area").data(live ? [data] : []).join("path")
    .attr("class", "band-area").attr("d", area);

  const line = accessor => d3.line().x(d => x(d.time)).y(d => y(accessor(d)));
  marks.selectAll("path.true-line").data([data]).join("path")
    .attr("class", "true-line").attr("d", line(d => d.position));
  marks.selectAll("circle").data(data).join("circle")
    .attr("class", "measurement-dot").attr("r", 2.7)
    .attr("cx", d => x(d.time)).attr("cy", d => y(d.measurement));
  marks.selectAll("path.estimate-line").data([data]).join("path")
    .attr("class", "estimate-line").attr("d", line(d => d.estimate));
}

const coverData = track(0.35, 10).slice(0, 35);

function drawExperiment() {
  const q = processSlider.valueAsNumber;
  const r = measurementSlider.valueAsNumber;
  processValue.value = `${q.toFixed(2)} m²/s⁴`;
  measurementValue.value = `${r.toFixed(2)} m²`;
  drawChart("#live-chart", track(q, r), true);
}

function deckSize() {
  return compactLayout.matches ? { width: 430, height: 850 } : { width: 1280, height: 740 };
}

function drawSlides() {
  drawChart("#cover-chart", coverData, false);
  drawExperiment();
}

drawSlides();
processSlider.addEventListener("input", drawExperiment);
measurementSlider.addEventListener("input", drawExperiment);

Reveal.initialize({
  ...deckSize(),
  margin: 0.025,
  center: false,
  hash: true,
  controls: true,
  controlsLayout: "bottom-right",
  slideNumber: "c/t",
  transition: "slide",
  autoAnimateDuration: 0.8,
  autoAnimateUnmatched: false,
  autoAnimateMatcher: (from, to) => ["covariance-ellipse", "prior-outline"].map(id => ({
    from: from.querySelector(`[data-id="${id}"]`),
    to: to.querySelector(`[data-id="${id}"]`),
    options: { translate: false, scale: false, styles: ["width", "height", "transform", "opacity"] }
  })),
  keyboardCondition: event => !(event.target instanceof HTMLInputElement),
  katex: { local: "../../_nm/katex@0.19.0" },
  plugins: [RevealMath.KaTeX, RevealNotes]
}).then(() => {
  compactLayout.addEventListener("change", () => {
    drawSlides();
    Reveal.configure(deckSize());
    Reveal.layout();
  });
});
