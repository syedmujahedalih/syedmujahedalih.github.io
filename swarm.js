import {Scene,Group,Vector3,OrthographicCamera, Matrix4} from './three.core.min.js';

import { setupRoofline } from './roofline.js';
const $ = s => document.querySelector(s);
const figure = $('#swarm'), stage = $('#stage'), canvas = $('canvas'), ctx = canvas.getContext('2d');
const detail = $('#detail'), reduced = matchMedia('(prefers-reduced-motion: reduce)');
const {sin,abs,min,max} = Math;
const v=(...p)=>new Vector3(...p);
const clamp=(n,a,b)=>min(b,max(a,n));
const blend=(a,b,t)=>a+(b-a)*t;
const modes=[
 {
  titles:['Orchestrator','Plan','Build','Test','Review','Deploy','Monitor'],
  desc:['Split a change into tasks, dispatch workers and collect their results.','Turn the request into a plan with acceptance criteria.','Assign independent edits to coding agents in isolated workspaces.','Run focused checks in parallel. Send failing cases back for fixes.','Compare the patch with the plan and flag regressions.','Package an approved change and stage a rollout.','Watch for regressions and send failures back to the planner.'],
  // Local coordinates in the scene, Y up. The review path can return work to a previous stage.
  plan:[[0, 0], [-253, 0], [-122, -240], [116, -240], [253, 0], [123, 238], [-116, 238]],
  edges:[[0,1],[0,2],[0,3],[0,4],[0,5],[0,6],[1,2],[2,3],[3,4],[4,5],[5,6],[6,1],[3,2]],

 },
 {
  titles:['Synthesis','Query','Papers','Web','Code','Verify','Report'],
  desc:['Combine evidence from independent searches into one draft.','Break a question into search terms and constraints.','Find relevant papers and extract their claims.','Collect documentation and primary sources.','Check implementations against published methods.','Compare each claim with its sources and flag contradictions.','Return a summary with a citation for each finding.'],
  plan:[[57, 0], [-266, 0], [-117, -222], [-124, 0], [-117, 222], [202, -158], [218, 158]],
  edges:[[1,2],[1,3],[1,4],[2,0],[3,0],[4,0],[0,5],[5,6],[5,0],[0,6]],

 },
 {
  titles:['Scheduler','Queue','Prefill','Decode A','Decode B','Stream','Evaluate'],
  desc:['Batch waiting requests and reuse available capacity as each sequence finishes.','Hold incoming prompts until the scheduler can admit them.','Process prompt tokens and populate the attention cache.','Generate the next token for each active sequence in this batch.','Run a second decoding batch alongside the first.','Return generated tokens to clients as they become available.','Track latency and check completed responses against the task.'],
  plan:[[-40, 0], [-252, 60], [-174, -174], [88, -235], [128, 203], [245, -24], [-112, 233]],
  edges:[[1,0],[0,2],[2,3],[2,4],[0,3],[0,4],[3,5],[4,5],[5,6],[6,0],[3,0],[4,0]],

 }
];
let roof=false,W=0,H=0,cx,cy,unit,ratio,small,playing=!reduced.matches,visible=true,mode=0,selection=-1;
let time=4, yaw=0, pitch=0, targetYaw=0, targetPitch=0, start=null, pointerX=0,pointerY=0,raf=0,last=0;
let transition=1,from=[];
const scene=new Scene(), rig=new Group(), camera=new OrthographicCamera(-1,1,1,-1,1,4000);
scene.add(rig); camera.position.z=1050;camera.updateMatrixWorld();
const vp=new Matrix4(), local=new Matrix4(), tmp=v();
for(const m of modes)m.pos=m.plan.map(([x,z])=>[(x+z)*Math.SQRT1_2,0,(z-x)*Math.SQRT1_2]);
const nodes=modes[0].pos.map((p,i)=>{
 const obj=new Group(); obj.position.set(...p); rig.add(obj);
 const button=document.createElement('button');
 button.className='node';if(!i)button.dataset.core='';
 button.onclick=()=>select(i);
 $('#labels').append(button);
 return {obj,button,x:0,y:0,r:0};
});
// Each step contains edge indices traversed concurrently, followed by its explanation.
const runs=[
 {name:'Fix a failing date parser',steps:[
  [[0],'The planner gets a bug report about leap years.'],
  [[6],'A coding agent patches the date parser.'],
  [[7],'The test suite catches an invalid February 29.'],
  [[12],'The failing example goes back to the coding agent.'],
  [[7],'The revised patch passes the regression tests.'],
  [[8],'A reviewer checks the change against the bug report.'],
  [[9],'The approved patch rolls out to a test environment.'],
  [[10],'Monitoring checks for new parsing errors.']
 ]},
 {name:'Compare two retrieval methods',steps:[
  [[0,1,2],'Three agents search papers, documentation and code in parallel.'],
  [[3,4,5],'The synthesis agent combines their evidence into a draft.'],
  [[6],'A verifier compares the draft with the sources.'],
  [[7],'The report collects findings and citations.']
 ]},
 {name:'Serve a burst of prompts',steps:[
  [[0],'Incoming requests enter the scheduler.'],
  [[1],'Prefill builds the attention cache for the prompts.'],
  [[2,3],'Two batches start generating tokens in parallel.'],
  [[10,11],'Finished sequences free space in both batches.'],
  [[4,5],'The scheduler assigns new work to the open slots.'],
  [[6,7],'Both batches stream tokens back to clients.'],
  [[8],'Evaluation checks latency and response quality.']
 ]}
];
let tracing=false,step=0,elapsed=0,lookX=0,lookY=0;
const traceButton=$('#trace'),title=$('#taskName'),message=$('#progress');
function describeStep(){
 const run=runs[mode];title.textContent=run.name+' · '+(step+1)+'/'+run.steps.length;
 message.textContent=run.steps[step][1];
}
function endTrace(done=false){
 tracing=false;step=0;elapsed=0;
 title.textContent=done?runs[mode].name+' · Complete':'Workflow simulation';
 message.textContent=done?runs[mode].steps.at(-1)[1]:'Drag to orbit or select a node to inspect it.';
 traceButton.textContent=done?'Replay task':'Trace a task';
}
traceButton.onclick=()=>{
 if(tracing){endTrace();schedule();return}
 select(-1);targetYaw=targetPitch=0;playing=true;syncPlay();
 tracing=true;step=0;elapsed=0;describeStep();traceButton.textContent='Stop trace';
};
function advance(dt){
 elapsed+=dt;
 if(elapsed<2.65)return;
 elapsed=0;
 if(++step===runs[mode].steps.length)endTrace(true);else describeStep();
}
// The orthographic scene is projected into CSS pixels so circuit traces and
// typography stay crisp on high DPI screens. Y is the height above the PCB.
const mint='#6affce', ice='#9fcaff', ink='#101c23';
const symbols={
 Orchestrator:'M-20 -9L0 -19 20 -9 0 1Z M-20 0L0 10 20 0 M-20 9L0 19 20 9',
 Plan:'M-12 -14H11V14H-12Z M-6 -7H6 M-6 0H6 M-6 7H1',
 Build:'M-8 -9L-18 0 -8 9M8 -9L18 0 8 9M4 -15L-4 15',
 Test:'M-14 0L-4 10 15 -11',
 Review:'M-18 0Q0 -26 18 0Q0 26 -18 0 M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
 Deploy:'M0 9V-16 M-10 -6L0 -16 10 -6 M-15 6V14H15V6',
 Monitor:'M-18 0H-10L-5 -13 4 13 9 0H18',
 Queue:'M-15 -10H15M-15 0H15M-15 10H15',
 Prefill:'M-14 -14H14V14H-14Z M-5 -14V14 M5 -14V14 M-14 0H14',
 'Decode A':'M-14 12L0 -14 14 12 M-9 4H9',
 'Decode B':'M-11 -14H3Q18 -12 7 0 Q20 12 3 14H-11Z M-11 0H7',
 Stream:'M-15 -10L-5 0 -15 10M-3 -10L7 0 -3 10M9 -10L19 0 9 10',
 Evaluate:'M-14 13V-1M0 13V-14M14 13V-7',
 Papers:'M-14 -9V14H8M-7 -15H14V8H-7Z M-1 -8H8 M-1 -1H8',
 Web:'M-16 0A16 16 0 1 0 16 0A16 16 0 1 0 -16 0M-16 0H16M0 -16Q-14 0 0 16Q14 0 0 -16',
 Query:'M-15 -4A11 11 0 1 0 7 -4A11 11 0 1 0 -15 -4M5 5L15 15',
 Report:'M-14 -14H14V14H-14Z M-7 7V0M0 7V-7M7 7V-3'
};
symbols.Scheduler=symbols.Synthesis=symbols.Orchestrator;
symbols.Code=symbols.Build;symbols.Verify=symbols.Test;
for(const key in symbols)symbols[key]=new Path2D(symbols[key]);
function point(x,y,z){
 tmp.set(x,y,z).applyMatrix4(local);
 return [cx*(tmp.x+1),cy*(1-tmp.y),tmp.z];
}
function stroke(a,b,color,width=1){
 ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function poly(points,fill,edge,width=1){
 ctx.beginPath();
 for(const p of points)ctx.lineTo(p[0],p[1]);
 ctx.closePath();
 if(fill){ctx.fillStyle=fill;ctx.fill()}
 if(edge){ctx.strokeStyle=edge;ctx.lineWidth=width;ctx.stroke()}
}
function base(){
 // Fade the construction grid into the page.
 const grad=ctx.createRadialGradient(cx,cy,0,cx,cy,unit*367);
 grad.addColorStop(0,'#364f5b93');grad.addColorStop(.7,'#28445361');grad.addColorStop(1,'#24384300');
 ctx.save();
 for(let k=-12;k<=12;k++){
  stroke(point(-410,0,k*32),point(410,0,k*32),grad,.7);
  stroke(point(k*32,0,-410),point(k*32,0,410),grad,.7);
 }
 ctx.restore();
 for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
  const [x,y]=point(i*48,0,j*48),a=1-Math.hypot((x-cx)/unit,(y-cy)/unit*1.36)/348;
  if(a<0)continue;
  ctx.fillStyle='rgba(156,212,223,'+a*.75+')';
  ctx.fillRect(x-1,y-1,2,2)
 }
}
// Parallel signal lanes share two bends and carry packets between modules.
function link([a,b],id){
 const A=nodes[a].obj.position,B=nodes[b].obj.position;
 const active=tracing?runs[mode].steps[step][0].includes(id):selection===a||selection===b;
 const focused=tracing||selection>=0, main=a===0||b===0;
 const color=active||main?mint:ice;
 const dx=B.x-A.x,dz=B.z-A.z, dist=Math.hypot(dx,dz)||1;
 const count=main?7:4;
 ctx.globalAlpha=transition*(focused&&!active?.16:1);
 for(let l=0;l<count;l++){
  const off=(l-(count-1)/2)*4.9,px=-off*dz/dist,pz=off*dx/dist;
  const x=A.x+px,z=A.z+pz;
  const bend=[];
  if(abs(dx)>abs(dz)){bend[0]=.5*(dx-Math.sign(dx)*abs(dz));bend[1]=0;bend[2]=dx-bend[0];bend[3]=dz}
  else{bend[0]=0;bend[1]=.5*(dz-Math.sign(dz)*abs(dx));bend[2]=dx;bend[3]=dz-bend[1]}
  const route=[point(x,0,z),point(x+bend[0],0,z+bend[1]),point(x+bend[2],0,z+bend[3]),point(x+dx,0,z+dz)];
  ctx.beginPath();for(const p of route)ctx.lineTo(p[0],p[1]);
  ctx.strokeStyle=color+(active?'b0':main?'65':'50');ctx.lineWidth=max(.7,unit*1.1);ctx.stroke();
  const d=route.map((p,i)=>i?Math.hypot(p[0]-route[i-1][0],p[1]-route[i-1][1]):0),total=d[1]+d[2]+d[3];
  function sample(t){
   let s=clamp(t,0,1)*total;
   for(let j=1;j<=3;j++){
    if(s<=d[j]&&d[j]>.0001)return [blend(route[j-1][0],route[j][0],s/d[j]),blend(route[j-1][1],route[j][1],s/d[j])];
    s-=d[j]
   }
   return route[3]
  }
  const t=tracing&&active?clamp(elapsed/2.36-l*.017,0,1):(time*(.24+(l%3)*.042)+l*.343+id*.165)%1;
  const head=sample(t),tail=sample(t-.063);
  ctx.shadowColor=color;ctx.shadowBlur=active?8:4;
  stroke(tail,head,color,max(1.35,unit*1.95));
  ctx.shadowBlur=0;
  stroke(sample(t-.012),head,'#eefffb',max(1.6,unit*2.2));
 }
 ctx.globalAlpha=1;
}
function drawNode(n,i){
 const core=i===0, selected=selection===i||(tracing&&runs[mode].steps[step][0].some(id=>modes[mode].edges[id].includes(i)));
 const lit=selected||core,accent=lit?mint:ice;
 const r=core?63:36;
 const p=n.obj.position;
 const at=(x,y,z)=>point(p.x+x,y,p.z+z);
 const ring=(r,h,c=5)=>[[-r+c,-r],[r-c,-r],[r,-r+c],[r,r-c],[r-c,r],[-r+c,r],[-r,r-c],[-r,-r+c]].map(([x,z])=>at(x,h,z));
 const layer=(s,h,thick,top,rim,left,right)=>{
  const a=ring(s,h),b=ring(s,h-thick);
  for(let j=0;j<8;j++){
   const k=(j+1)%8;
   if(a[k][0]>a[j][0])continue;
   poly([a[j],a[k],b[k],b[j]],j%4===0?right:j%2===0?left:rim,null)
  }
  poly(a,top,rim,max(.65,unit*.95))
 };
 const normal=at(0,0,0);
 ctx.save();ctx.shadowColor=lit?'#38f8c87d':'#609cd84d';ctx.shadowBlur=unit*(lit?26:15);
 poly(ring(r+7,0),ink,accent+'65');ctx.restore();
 // Pads, edge contacts and vent slots.
 for(let k=-r+9;k<r-5;k+=5)for(const sign of [-1,1]){
  stroke(at(k,1,sign*(r+2)),at(k,1,sign*(r+10)),accent+'98',1.4*unit);
  stroke(at(sign*(r+2),1,k),at(sign*(r+10),1,k),accent+'98',1.4*unit)
 }
 layer(r+3,8,7,'#293640','#72919e','#20303b','#0e171e');
 layer(r,13,4,'#233341',accent+'a0','#1b252e','#101920');
 const plates=core?4:2, spacing=core?16:10;
 const h=14+plates*spacing+(core?3*sin(time*1.35):1.8*sin(time*1.7+i))+(selected?9:0);
 for(let j=1;j<=plates;j++){
  const y=14+(h-14)*j/plates;
  layer(r-8,y-6,spacing-4,lit?'#116358':'#263f59',lit?'#7affe8':'#8fc3ed',lit?'#1fba9b':'#40617e',lit?'#147061':'#28445d');
  const cap=j===plates;
  const g=ctx.createLinearGradient(normal[0]-r*unit,normal[1]-h*unit,normal[0]+r*unit,normal[1]);
  g.addColorStop(0,lit?(cap?'#a2ffe2':'#245a57'):(cap?'#536d83':'#202f3d'));
  g.addColorStop(1,lit?(cap?'#32c3a4':'#133c36'):'#162a3e');
  layer(r-1,y,6,g,lit?'#9bffe6':'#95b2c9',lit?'#285c58':'#394b61',lit?'#183c38':'#142738');
  if(!cap)continue;
  poly(ring(r-6,y+.2),null,lit?'#1266558a':'#abcfe766',.8);
  for(const dx of [-1,1])for(const dz of [-1,1]){
   let [x,z]=at(dx*(r-10),y+.3,dz*(r-10));ctx.fillStyle=lit?'#217966':'#b2cad9';ctx.fillRect(x-unit,z-unit,2*unit,2*unit)
  }
 }
 const o=at(0,h+.5,0),X=at(1,h+.5,0),Z=at(0,h+.5,1),s=core?1.68:1;
 ctx.save();
 ctx.transform((X[0]-o[0])*s,(X[1]-o[1])*s,(Z[0]-o[0])*s,(Z[1]-o[1])*s,o[0],o[1]);
 ctx.rotate(-Math.PI/4);ctx.lineWidth=3.1;ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle=lit?'#075044':'#e3f5ff';
 ctx.stroke(symbols[modes[mode].titles[i]]);ctx.restore();
 n.x=o[0];n.y=(o[1]+normal[1])/2;n.r=unit*r*.80+(normal[1]-o[1])*.48;
}

function updateLabels(){
 const rects=[];
 for(let i=0;i<nodes.length;i++){
  const n=nodes[i],btn=n.button;
  const width=n.labelWidth||70, height=26;
  let x=n.x,y=n.y+(n.r+17)*(n.y<cy-64*unit&&i?-1:1);
  if(!i)y=n.y+n.r+(small?10:16);
  x=clamp(x,width/2+3,W-width/2-3);y=clamp(y,15,H-15);
  const collides=()=>i!==0&&(nodes.some(o=>o!==n&&Math.hypot(max(abs(x-o.x)-width/2,0),max(abs(y-o.y)-12,0))<o.r+3)||rects.some(r=>abs(r.x-x)<(width+r.width)*.5&&abs(r.y-y)<height));
  if(collides()) y=clamp(2*n.y-y,15,H-15);
  if(collides()){
   x=clamp(n.x+(n.x<cx?-1:1)*(n.r+9+width/2),width/2+3,W-width/2-3);
   y=clamp(n.y,15,H-15);
  }
  const hide=i!==0&&collides()||transition<.52;
  btn.classList.toggle('minor',hide);btn.style.pointerEvents=hide?'none':'auto';
  if(!hide)rects.push({x,y,width});
  btn.style.left=x.toFixed(1)+'px';btn.style.top=y.toFixed(1)+'px';
  btn.setAttribute('aria-pressed',i===selection);
 }
}
function render(){
 if(!W||!H||roof)return;
 const ease=transition*transition*(3-2*transition);
 const tilt=.58+pitch+lookY*.045;
 rig.rotation.set(tilt,-Math.PI/4+yaw+lookX*.075,0,'XYZ');
 rig.position.y=-19;
 const fit=min(1,(H*.5-12)/(unit*(310*sin(tilt)+40)));
 rig.scale.setScalar(fit);
 nodes.forEach((n,i)=>{
  const pos=modes[mode].pos[i];
  if(transition<1)n.obj.position.copy(from[i]).lerp(tmp.set(...pos),ease);
  else n.obj.position.set(...pos);
 });
 scene.updateMatrixWorld(true);
 vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 local.multiplyMatrices(vp,rig.matrixWorld);
 ctx.setTransform(ratio,0,0,ratio,0,0);
 ctx.clearRect(0,0,W,H);
 ctx.lineJoin='round';
 base();
 modes[mode].edges.forEach(link);
 const order=nodes.map((n,i)=>i).sort((a,b)=>nodes[a].obj.matrixWorld.elements[14]-nodes[b].obj.matrixWorld.elements[14]);
 for(const i of order)drawNode(nodes[i],i);
 updateLabels();
}
function resize(){
 if(roof)return;
 W=$('#space').clientWidth;H=$('#space').clientHeight;cx=W/2;cy=H/2;
 small=W<520;unit=min(W/(small?681:700),H/477);
 if(!unit)return;
 ratio=min(window.devicePixelRatio||1,2,2250/W);
 canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
 Object.assign(camera,{left:-cx/unit,right:cx/unit,top:cy/unit,bottom:-cy/unit});camera.updateProjectionMatrix();
 nodes.forEach(n=>n.labelWidth=n.button.offsetWidth);render();
}

function tick(now){
 raf=0;if(!visible||document.hidden)return;
 if(now-last<1000/45-1){schedule();return}
 const dt=min((now-last)*.001,.065);last=now;
 if(playing){time+=dt;if(tracing)advance(dt)}
 lookX=blend(lookX,pointerX,.09);lookY=blend(lookY,pointerY,.09);
 const f=reduced.matches?1:1-Math.exp(-dt*11);
 yaw=blend(yaw,targetYaw,f);pitch=blend(pitch,targetPitch,f);
 transition=min(1,transition+dt*1.18);
 if(roof)chart.draw(time);else render();
 if(playing||transition<1||abs(targetYaw-yaw)+abs(targetPitch-pitch)>.001)schedule();
}
function schedule(){if(!raf&&visible&&!document.hidden)raf=requestAnimationFrame(tick)}
function select(i){
 endTrace();
 selection=selection===i?-1:i;
 detail.hidden=selection<0;stage.classList.toggle('inspect',selection>=0);
 if(selection>=0){
  detail.querySelector('strong').textContent=modes[mode].titles[i];
  detail.querySelector('p').textContent=modes[mode].desc[i];
  $('#inspectRoof').hidden=mode!==2||![2,3,4].includes(i);
 }
 schedule();
}
const chart=setupRoofline(schedule);
function switchMode(k,showChart=false){
 roof=k===2 && showChart;
 $('#showRoof').hidden=k!==2;
 const url=new URL(location.href);
 if(k===0)url.searchParams.delete('view');
 else url.searchParams.set('view',roof?'roofline':k===2?'inference':'research');
 if(url.href!==location.href)history.replaceState(null,'',url);
 figure.classList.toggle('roof',roof);
 $('#roof').hidden=!roof;$('#stage').hidden=roof;
 for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',Number(b.dataset.mode)===k);
 if(roof){endTrace();mode=k;chart.resize();schedule();return}
 $('#math').hidden=true;
 $('#modelInfo').setAttribute('aria-expanded',false);
 endTrace();stage.classList.remove('inspect');
 from=nodes.map(n=>n.obj.position.clone());
 mode=k;selection=-1;detail.hidden=true;
 targetYaw=targetPitch=pointerX=pointerY=0;
 transition=reduced.matches||from.every((pos,i)=>pos.distanceToSquared(tmp.set(...modes[k].pos[i]))<.01)?1:0;
 nodes.forEach((n,i)=>n.button.textContent=modes[mode].titles[i]);
 nodes.forEach(n=>n.labelWidth=n.button.offsetWidth);
 schedule();
}
$('#inspectRoof').onclick=()=>{chart.setTokens(selection===2?1024:16);switchMode(2,true);$('#tokens').focus({preventScroll:true})};
$('#showRoof').onclick=()=>{switchMode(2,true);$('#showPipeline').focus({preventScroll:true})};
$('#showPipeline').onclick=()=>{switchMode(2);$('#showRoof').focus({preventScroll:true})};
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>switchMode(+b.dataset.mode);
function icon(btn,path,label){
 btn.setAttribute('aria-label',label);btn.title=label;btn.querySelector('path').setAttribute('d',path);
}
function syncPlay(){
 icon($('#play'),playing?'M8 5v14M16 5v14':'M7 4l12 8-12 8z',playing?'Pause animation':'Play animation');
 schedule();
}
$('#play').onclick=()=>{playing=!playing;syncPlay()};
reduced.addEventListener('change',()=>{playing=!reduced.matches;pointerX=pointerY=0;syncPlay()});
$('.close').onclick=()=>{const prev=selection;select(-1);nodes[prev]?.button.focus({preventScroll:true})};
function expand(){
 endTrace();
 const big=figure.classList.toggle('expanded');
 for(const s of ['header','.intro','#work','#about','footer'])$(s).inert=big;
 figure.setAttribute('role',big?'dialog':'figure');
 icon($('#expand'),big?'M4 9h5V4m6 0v5h5M9 20v-5H4m11 5v-5h5':'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',big?'Exit expanded view':'Expand simulation');
 resize();chart.resize();schedule();
}
$('#expand').onclick=expand;
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
  if(!roof&&selection>=0)select(-1);else if(figure.classList.contains('expanded')){expand();$('#expand').focus({preventScroll:true})}
 }
});
canvas.onkeydown=e=>{
 if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home'].includes(e.key))return;
 e.preventDefault();
 if(e.key==='Home')targetYaw=targetPitch=0;
 else if(e.key==='ArrowLeft'||e.key==='ArrowRight')targetYaw+=e.key==='ArrowLeft'?-.18:.18;
 else targetPitch=clamp(targetPitch+(e.key==='ArrowUp'?-.14:.14),-.25,.70);
 schedule();
};
function nearest(x,y){
 return nodes.map((n,i)=>({i,d:Math.hypot(n.x-x,n.y-y)/max(n.r+6,19)})).sort((a,b)=>a.d-b.d).find(k=>k.d<=1)?.i??-1
}
canvas.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return;
 start={x:e.clientX,y:e.clientY,yaw:targetYaw,pitch:targetPitch,moved:false};
 canvas.setPointerCapture(e.pointerId)
};
canvas.onpointermove=e=>{
 if(!e.isPrimary)return;
 if(start){
  const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(Math.hypot(dx,dy)>5)start.moved=true;
  if(start.moved){targetYaw=start.yaw+dx/W*3.6;targetPitch=clamp(start.pitch+dy/H*1.25,-.25,.70);schedule()}
 }else if(e.pointerType!=='touch'){
  canvas.style.cursor=nearest(e.offsetX,e.offsetY)>=0?'pointer':'grab';
  if(!reduced.matches&&playing){pointerX=e.offsetX/cx-1;pointerY=e.offsetY/cy-1;schedule()}
 }
};
canvas.onpointerup=e=>{
 if(!e.isPrimary||!start)return;
 if(!start.moved)select(nearest(e.offsetX,e.offsetY));
 start=null;
};
canvas.onpointercancel=()=>start=null;
canvas.onpointerleave=()=>{if(!start&&playing){pointerX=pointerY=0;schedule()}};
canvas.ondblclick=()=>{targetYaw=targetPitch=0;select(-1)};
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()}).observe(figure);
document.addEventListener('visibilitychange',schedule);
new ResizeObserver(resize).observe($('#space'));
document.fonts.ready.then(resize);
const initial=new URLSearchParams(location.search).get('view');
switchMode(initial==='research'?1:['roofline','inference'].includes(initial)?2:0,initial==='roofline');
transition=1;syncPlay();resize();
