const mint = '#98ebc6';
const amber = '#f5ba76';
const portrait = matchMedia('(max-width:730px) and (orientation:portrait)');

// Unit sample period, constant-velocity transition and scalar position observation.
function track(samples, q, r) {
  let position = samples[0].measured;
  let velocity = 0;
  let p = r, cross = 0, v = 4;
  return samples.map((sample, index) => {
    if (index > 0) {
      const priorP = p + 2 * cross + v + q / 4;
      const priorCross = cross + v + q / 2;
      const priorV = v + q;
      const gain = priorP / (priorP + r);
      const velocityGain = priorCross / (priorP + r);
      const prediction = position + velocity;
      const residual = sample.measured - prediction;
      position = prediction + gain * residual;
      velocity += velocityGain * residual;
      p = (1 - gain) * priorP;
      cross = (1 - gain) * priorCross;
      v = priorV - velocityGain * priorCross;
    }
    return {...sample, position, halfWidth: 2 * Math.sqrt(p)};
  });
}

function drawChart(selector, data, cover) {
  const svg = d3.select(selector);
  svg.selectAll('*').remove();
  const width = 540, height = cover ? 342 : 260;
  const left = 47, right = 22, top = 46, bottom = 45;
  svg.attr('viewBox', [0, 0, width, height].join(' '));
  const x = d3.scaleLinear().domain([0, data.length - 1]).range([left,width-right]);
  const y = d3.scaleLinear().domain(cover ? [-4,28] : [-8,48]).range([height-bottom,top]);
  const label = (x, y, string, anchor='start', size=10) => svg.append('text')
    .attr('x', x).attr('y', y).attr('text-anchor', anchor).attr('font-family','monospace')
    .attr('font-size', size).attr('fill','#a6b8bb').text(string);
  const line = (x1,y1,x2,y2,color) => svg.append('line')
    .attr('x1',x1).attr('y1',y1).attr('x2',x2).attr('y2',y2).attr('stroke',color);
  x.ticks(8).forEach(t => {
    line(x(t),top,x(t),height-bottom,'#2b393e');
    label(x(t),height-bottom+17,t,'middle');
  });
  y.ticks(7).forEach(t => {
    line(left,y(t),width-right,y(t),'#2b393e');
    label(left-9,y(t)+3,t,'end');
  });
  label(left,top-18,'POSITION (m)');
  label(width-right,height-7,'TIME (s)','end');
  const area = d3.area().x(d=>x(d.t)).y0(d=>y(d.position-d.halfWidth)).y1(d=>y(d.position+d.halfWidth));
  svg.append('path').attr('d',area(data)).attr('fill',mint).attr('opacity',.17);
  const path = key => d3.line().x(d=>x(d.t)).y(d=>y(d[key]))(data);
  if (!cover) svg.append('path').attr('d',path('truth')).attr('fill','none')
    .attr('stroke','#e4e8de').attr('stroke-width',1.8).attr('stroke-dasharray','5 4');
  svg.selectAll('circle').data(data).join('circle').attr('cx',d=>x(d.t)).attr('cy',d=>y(d.measured))
    .attr('r',cover ? 2.8 : 2.3).attr('fill',amber);
  svg.append('path').attr('d',path('position')).attr('fill','none')
    .attr('stroke',mint).attr('stroke-width',cover ? 3 : 2.4).attr('stroke-linejoin','round');
}

const normal = d3.randomNormal.source(d3.randomLcg(.418))(0, 2);
const coverSamples = d3.range(51).map(t => ({
  t, measured: 1 + .38*t + 4.5*Math.sin(t/5-1.1) + normal()
}));
drawChart('#cover-chart',track(coverSamples,.08,5),true);
const samples = d3.range(61).map(t => {
  const truth = 2 + .65*t;
  return {t, truth, measured:truth+normal()};
});
function refreshTracker() {
  const q = +document.querySelector('#q').value;
  const r = +document.querySelector('#r').value;
  document.querySelector('#qval').value = q.toFixed(2);
  document.querySelector('#rval').value = r.toFixed(2);
  drawChart('#tracking',track(samples,q,r),false);
}
document.querySelectorAll('input[type=range]').forEach(input => {
  input.addEventListener('input',refreshTracker);
  input.addEventListener('keydown',event => event.stopPropagation());
});
refreshTracker();

const pages = Array.from(document.querySelectorAll('.slides section')).filter(s=>!s.querySelector('section'));
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const segments = pages.map(()=>document.querySelector('#progress').appendChild(document.createElement('i')));
function updateNavigation() {
  const index = pages.indexOf(Reveal.getCurrentSlide());
  document.querySelector('#number').textContent = String(index+1).padStart(2,'0');
  segments.forEach((segment,i)=>segment.classList.toggle('active',i<=index));
  previous.disabled = index===0;
  next.disabled = index===pages.length-1;
}
previous.onclick = ()=>Reveal.prev();
next.onclick = ()=>Reveal.next();
Reveal.on('ready',updateNavigation);
Reveal.on('slidechanged',updateNavigation);
function dimensions() {
  // Maintain room for the fixed navigation when short viewports need scaling.
  return {width:innerWidth, height:Math.max(innerHeight,portrait.matches ? 745 : 680)};
}
Reveal.initialize({
  ...dimensions(), margin:0, maxScale:1, minScale:.1, center:true, controls:false,
  progress:false, hash:true, transition:'fade', navigationMode:'linear', scrollActivationWidth:null,
  katex:{local:'../../_nm/katex@0.19.0'}, plugins:[RevealMath.KaTeX,RevealNotes]
});
window.addEventListener('resize',()=>Reveal.configure(dimensions()));
