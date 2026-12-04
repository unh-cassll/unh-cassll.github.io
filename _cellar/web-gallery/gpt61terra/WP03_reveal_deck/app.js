Reveal.initialize({width:1200,height:700,margin:0.03,hash:true,controls:true,progress:true,transition:'fade',katex:{local:'../../_nm/katex@0.19.0'},plugins:[RevealMath.KaTeX,RevealNotes]});

// Deterministic measurements keep comparisons between slider settings meaningful.
const samples = d3.range(61).map(i => {
  const t = i * 0.5;
  const truth = 1 + 0.75*t + (t > 12 ? 0.045*(t-12)*(t-12) : 0);
  const noise = 1.5*Math.sin(i*2.37) + 0.9*Math.cos(i*1.13) + 0.5*Math.sin(i*0.57);
  return {t, truth, measurement:truth+noise};
});
const svg=d3.select('#chart'), width=760, height=340, margin={top:15,right:20,bottom:35,left:42};
const x=d3.scaleLinear().domain(d3.extent(samples,d=>d.t)).range([margin.left,width-margin.right]);
const y=d3.scaleLinear().domain([-4,45]).range([height-margin.bottom,margin.top]);
const plot=svg.append('g');
plot.append('g').attr('class','grid').attr('transform',`translate(${margin.left},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(width-margin.left-margin.right)).tickFormat(''));
plot.append('g').attr('class','axis-labels').attr('transform',`translate(0,${height-margin.bottom})`).call(d3.axisBottom(x).ticks(6).tickSize(0).tickPadding(10));
plot.append('g').attr('class','axis-labels').attr('transform',`translate(${margin.left},0)`).call(d3.axisLeft(y).ticks(5).tickSize(0).tickPadding(8));
plot.selectAll('.grid line').attr('stroke','#cbd5c2'); plot.selectAll('.domain').remove(); plot.selectAll('.axis-labels text').attr('fill','#83927d').attr('font-size',11);
const band=plot.append('path').attr('fill','#b8d591').attr('opacity',0.55);
const truthLine=d3.line().x(d=>x(d.t)).y(d=>y(d.truth));
plot.append('path').datum(samples).attr('fill','none').attr('stroke','#17342f').attr('stroke-width',2.5).attr('d',truthLine);
plot.selectAll('.point').data(samples).join('circle').attr('cx',d=>x(d.t)).attr('cy',d=>y(d.measurement)).attr('r',3).attr('fill','#e88c5c').attr('opacity',0.8);
const estimate=plot.append('path').attr('fill','none').attr('stroke','#6e9d3e').attr('stroke-width',3);
const qInput=document.querySelector('#q'), rInput=document.querySelector('#r');
function update(){
 const q=+qInput.value,r=+rInput.value,dt=0.5;
 document.querySelector('#q-value').value=q.toFixed(3); document.querySelector('#r-value').value=r.toFixed(1);
 let pos=0,vel=0,p00=10,p01=0,p10=0,p11=4;
 const result=samples.map(d=>{
   pos+=dt*vel;
   const a=p00+dt*(p10+p01)+dt*dt*p11+q*dt**4/4, b=p01+dt*p11+q*dt**3/2, c=p10+dt*p11+q*dt**3/2, e=p11+q*dt**2;
   const k0=a/(a+r),k1=c/(a+r), innovation=d.measurement-pos;
   pos+=k0*innovation; vel+=k1*innovation;
   p00=(1-k0)*a;p01=(1-k0)*b;p10=c-k1*a;p11=e-k1*b;
   return {t:d.t,pos,sigma:Math.sqrt(Math.max(0,p00))};
 });
 band.datum(result).attr('d',d3.area().x(d=>x(d.t)).y0(d=>y(d.pos-2*d.sigma)).y1(d=>y(d.pos+2*d.sigma)));
 estimate.datum(result).attr('d',d3.line().x(d=>x(d.t)).y(d=>y(d.pos)));
}
qInput.addEventListener('input',update);rInput.addEventListener('input',update);update();
