import {Vector3,Matrix4} from './three.core.min.js';

// One BF16 [M,K] @ [K,N] projection. Decimal TFLOP/s and TB/s.
// Cold inputs, no duplicate transfers, one output store, no bias or residual.
const K=4096,N=4096,bandwidth=2,peak=256,knee=peak/bandwidth;
export function estimate(m){
 const ops=2*m*K*N,bytes=2*(m*K+K*N+m*N);
 const intensity=ops/bytes;
 return {intensity,ceiling:Math.min(peak,intensity*bandwidth),memory:intensity<knee};
}
export function setupRoofline(schedule){
 const $=s=>document.querySelector(s),el=$('#plot'),g=el.getContext('2d'),slider=$('#tokens');
 const mint='#74edc9',blue='#9bbeff',white='#edf8f9';
 const {log2,round,min,max}=Math;
 let W,H,dpr,left,right,top,bottom,depth,rows=32,small;
 const project=new Matrix4(),vector=new Vector3();
 const xLog0=-1,xLog1=11,yLog1=9;
 const fmt=x=>Number(x.toFixed(x<2?2:1)).toLocaleString('en-US');
 function setTokens(n){
  rows=min(4096,max(1,round(n)));slider.value=log2(rows);
  const {intensity,ceiling,memory}=estimate(rows);
  $('#rows').textContent=rows.toLocaleString('en-US');
  slider.setAttribute('aria-valuetext',rows+' token rows');
  $('#limit').textContent=memory?'Memory-bound':'Compute-bound';
  $('#limit').style.color=memory?mint:blue;
  $('#intensity').textContent=fmt(intensity)+' FLOP/B';
  $('#performance').textContent=fmt(ceiling)+' TFLOP/s';
  for(const b of document.querySelectorAll('[data-tokens]'))b.setAttribute('aria-pressed',+b.dataset.tokens===rows);
  schedule();
 }
 // Oblique projection. The front face retains undistorted log2 axes.
 // Depth is decorative and never used to encode another measurement.
 function pt(x,y,z=0){
  vector.set(x,y,z).applyMatrix4(project);
  return [vector.x,vector.y]
 }
 function resize(){
  W=el.clientWidth;H=el.clientHeight;
  if(!W||!H)return;
  small=W<450;
  dpr=min(devicePixelRatio||1,2.5);
  el.width=round(W*dpr);el.height=round(H*dpr);
  left=small?32:41;right=W-(small?32:51);top=small?24:32;bottom=H-(small?41:49);
  depth=min(37,W*.066,(bottom-top)*.23);
  const dx=(right-left)/(xLog1-xLog0),dy=(bottom-top)/yLog1;
  project.set(dx,0,-depth*.61,left-xLog0*dx,0,-dy,-depth*.52,bottom,0,0,1,0,0,0,0,1);
  schedule();
 }
 function path(points,color,width=1,fill=false){
  g.beginPath();for(const p of points)g.lineTo(...p);
  if(fill){g.closePath();g.fillStyle=color;g.fill()}
  else{g.lineWidth=width;g.strokeStyle=color;g.stroke()}
 }
 function text(str,x,y,color='#b8c5cf',align='center'){
  g.fillStyle=color;g.textAlign=align;g.fillText(str,x,y)
 }
 const roofY=x=>min(log2(peak),log2(bandwidth)+x);
 const roofPoint=(x,z=0)=>pt(x,roofY(x),z);
 function draw(time){
  if(!W||!H)return;
  g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  g.font=(small?'11':'12')+'px Plex,monospace';g.lineJoin='round';g.textBaseline='middle';
  const ridge=log2(knee);
  for(let y=0;y<=8;y+=2){
   path([pt(-1,y),pt(11,y)],'#29404b');
   text(2**y,left-7,pt(0,y)[1],undefined,'right')
  }
  for(const x of [-1,0,2,4,6,7,8,10,11]){
   path([pt(x,0),pt(x,9)],'#273a43');
   if([0,4,7,10].includes(x))text(2**x,pt(x,0)[0],bottom+14,x===7?white:undefined)
  }
  const wash=g.createLinearGradient(0,top,0,bottom);
  wash.addColorStop(0,'#63ddcb27');wash.addColorStop(1,'#69ffdc02');
  path([pt(-1,0),roofPoint(ridge),roofPoint(11),pt(11,0)],wash,1,true);
  for(const [start,end,c] of [[-1,ridge,mint],[ridge,11,blue]]){
   path([roofPoint(start),roofPoint(end),roofPoint(end,1),roofPoint(start,1)],c+'28',1,true);
   for(let l=0;l<=7;l++){
    const z=l/7;
    path([roofPoint(start,z),roofPoint(end,z)],c+(l===0?'ff':'70'),l===0?2.6:.8);
    const t=(time*.18+l*.447)%1,x=start+t*(end-start);
    path([roofPoint(max(start,x-.26),z),roofPoint(x,z)],'#ecffffbe',1.5);
   }
   for(let x=start;x<=end;x+=.25)path([roofPoint(x),roofPoint(x,1)],c+'55',.65)
  }
  g.setLineDash([4,4]);path([pt(ridge,0),roofPoint(ridge)],'#deebf58a');
  const {intensity,ceiling,memory}=estimate(rows);
  const x=log2(intensity),y=log2(ceiling),marker=pt(x,y);
  path([pt(-1,y),marker,pt(x,0)],white,1.1);g.setLineDash([]);
  const color=memory?mint:blue;
  path([marker,roofPoint(x,1)],white,2);
  g.fillStyle=color+'3b';g.beginPath();g.arc(...marker,9+1.5*Math.sin(3*time),0,Math.PI*2);g.fill();
  g.fillStyle='#101a24';g.beginPath();g.arc(...marker,5.4,0,Math.PI*2);g.fill();
  g.lineWidth=2.7;g.strokeStyle=white;g.stroke();
  text('Ceiling · TFLOP/s',left,9,white,'left');
  text('Arithmetic intensity · FLOP/B',(left+right)/2,H-8,white);
  g.strokeStyle='#0b141a';g.lineWidth=4;g.lineJoin='round';g.textAlign='center';
  for(const [name,color,u,v] of [['Memory',mint,1.4,6.55],['Compute',blue,9.35,5.35]]){
   const location=pt(u,v);
   g.strokeText(name,...location);text(name,...location,color)
  }
 }
 function scrub(e){
  const coord=e.clientX-el.getBoundingClientRect().left;
  const x=xLog0+(xLog1-xLog0)*(coord-left)/(right-left),I=2**x;
  setTokens(I>=estimate(4096).intensity?4096:I/(1-2*I/K))
 }
 el.onpointerdown=e=>{if(e.button===0){el.setPointerCapture(e.pointerId);scrub(e)}};
 el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))scrub(e)};
 slider.oninput=()=>{const value=slider.value;setTokens(2**Number(value));slider.value=value};
 slider.onkeydown=e=>{
  if(!['ArrowRight','ArrowUp','ArrowLeft','ArrowDown'].includes(e.key))return;
  e.preventDefault();setTokens(rows+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1))
 };
 for(const b of document.querySelectorAll('[data-tokens]'))b.onclick=()=>setTokens(+b.dataset.tokens);
 const info=$('#modelInfo'),math=$('#math');
 function toggle(){
  math.hidden=!math.hidden;info.setAttribute('aria-expanded',!math.hidden);
  if(math.hidden)info.focus({preventScroll:true});else $('#closeInfo').focus({preventScroll:true})
 }
 info.onclick=$('#closeInfo').onclick=toggle;
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!math.hidden&&!$('#roof').hidden){e.stopImmediatePropagation();toggle()}
 });
 new ResizeObserver(resize).observe(el);
 setTokens(32);resize();
 return {draw,resize,setTokens};
}
