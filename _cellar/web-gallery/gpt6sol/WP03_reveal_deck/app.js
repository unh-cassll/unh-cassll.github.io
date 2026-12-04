/* Self-contained Kalman tracking example: fixed data make Q/R comparisons repeatable. */
(function () {
  'use strict';
  const mobile = window.innerWidth < 600;
  const deck = Reveal;
  deck.initialize({
    width: mobile ? 375 : 1280,
    height: mobile ? 812 : 720,
    margin: 0,
    minScale: 1,
    maxScale: 1,
    hash: true,
    controls: true,
    progress: true,
    slideNumber: 'c/t',
    transition: 'slide',
    backgroundTransition: 'fade',
    center: false,
    katex: { local: '../../_nm/katex@0.19.0' },
    plugins: [RevealMath.KaTeX, RevealNotes]
  });

  const n = 61;
  let seed = 84217;
  function random() { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }
  function normal() { return Math.sqrt(-2 * Math.log(Math.max(1e-10, random()))) * Math.cos(2 * Math.PI * random()); }
  const data = d3.range(n).map(t => {
    const truth = 0.42 * t + 0.006 * t * t + 2.1 * Math.sin(t / 7);
    return { t, truth, measure: truth + 2.25 * normal() };
  });

  const svg = d3.select('#tracking-chart');
  const W = 720, H = 405, m = { top: 20, right: 20, bottom: 45, left: 57 };
  svg.attr('viewBox', `0 0 ${W} ${H}`).attr('preserveAspectRatio', 'xMidYMid meet');
  const x = d3.scaleLinear().domain([0, 60]).range([m.left, W - m.right]);
  const y = d3.scaleLinear().domain([-6, 56]).range([H - m.bottom, m.top]);
  svg.append('g').attr('transform', `translate(0,${H - m.bottom})`).call(d3.axisBottom(x).ticks(7))
    .call(g => g.selectAll('text').attr('fill', '#586d81').style('font-size', '16px'))
    .call(g => g.selectAll('path,line').attr('stroke', '#b8c9d8'));
  svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(6))
    .call(g => g.selectAll('text').attr('fill', '#586d81').style('font-size', '16px'))
    .call(g => g.selectAll('path,line').attr('stroke', '#b8c9d8'));
  svg.append('text').attr('x', W / 2).attr('y', H - 5).attr('text-anchor', 'middle').attr('fill', '#52687d').style('font-size', '15px').text('time (s)');
  svg.append('text').attr('transform', `translate(16,${H / 2}) rotate(-90)`).attr('text-anchor', 'middle').attr('fill', '#52687d').style('font-size', '15px').text('position (m)');
  const plot = svg.append('g');
  const area = d3.area().x(d => x(d.t)).y0(d => y(d.est - 2 * d.sigma)).y1(d => y(d.est + 2 * d.sigma));
  const line = key => d3.line().x(d => x(d.t)).y(d => y(d[key]));
  const band = plot.append('path').attr('fill', '#b9def3').attr('fill-opacity', .6);
  plot.append('path').datum(data).attr('d', line('truth')).attr('fill', 'none').attr('stroke', '#233f59').attr('stroke-width', 3);
  plot.selectAll('circle.measure').data(data).enter().append('circle').attr('class', 'measure').attr('cx', d => x(d.t)).attr('cy', d => y(d.measure)).attr('r', 3.4).attr('fill', '#e76d50').attr('fill-opacity', .74);
  const estimate = plot.append('path').attr('fill', 'none').attr('stroke', '#1681bf').attr('stroke-width', 4);
  const qSlider = document.getElementById('q-slider');
  const rSlider = document.getElementById('r-slider');

  function filter(q, r) {
    let p = data[0].measure, v = 0;
    let a = 8, b = 0, c = 2; // symmetric P = [[a,b],[b,c]]
    return data.map((d, i) => {
      if (i > 0) {
        p += v;
        const oldA = a, oldB = b, oldC = c;
        a = oldA + 2 * oldB + oldC + q / 4;
        b = oldB + oldC + q / 2;
        c = oldC + q;
      }
      const innovation = d.measure - p;
      const s = a + r;
      const kp = a / s, kv = b / s;
      p += kp * innovation;
      v += kv * innovation;
      const oldA = a, oldB = b, oldC = c;
      a = (1 - kp) * oldA;
      b = (1 - kp) * oldB;
      c = oldC - kv * oldB;
      return { ...d, est: p, sigma: Math.sqrt(Math.max(0, a)) };
    });
  }

  function update() {
    const q = 0.004 * Math.pow(10, Number(qSlider.value) / 31);
    const r = 0.08 * Math.pow(10, Number(rSlider.value) / 34);
    const result = filter(q, r);
    band.datum(result).attr('d', area);
    estimate.datum(result).attr('d', line('est'));
    document.getElementById('q-value').textContent = q.toFixed(q < .1 ? 3 : 2);
    document.getElementById('r-value').textContent = r.toFixed(r < 1 ? 2 : 1);
    const rmse = Math.sqrt(d3.mean(result, d => (d.est - d.truth) ** 2));
    document.getElementById('rmse-value').textContent = `${rmse.toFixed(2)} m`;
  }
  qSlider.addEventListener('input', update);
  rSlider.addEventListener('input', update);
  update();
})();
