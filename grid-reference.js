window.mountGridReference=function(host,opts){host.innerHTML="<div id=\"gr2\"><style>\n#gr2{font:14px system-ui,sans-serif;background:#182d29;color:#eef5ed;padding:12px;border-radius:14px;max-width:1000px;margin:auto;box-sizing:border-box}#gr2 *{box-sizing:border-box}#gr2 h2{font-size:23px;margin:0}#gr2 .muted{font-size:12px;color:#b7cbbf}#gr2 .row{display:flex;gap:7px;align-items:center;margin:9px 0}#gr2 .row>*{flex:1;min-width:0}#gr2 select,#gr2 button{font:inherit;color:#eef5ed;background:#30463e;border:1px solid #587267;border-radius:8px;min-height:40px;padding:8px;cursor:pointer}#gr2 button:disabled{opacity:.4;cursor:default}#gr2 button.active{background:#4c6b4c;border-color:#c4e5a6}#gr2 button.primary{background:#c4e5a6;color:#223b29;font-weight:800}#gr2 .top{display:flex;justify-content:space-between;align-items:center;gap:9px}#gr2 .pips{display:flex;gap:4px}#gr2 .pip{width:25px;height:25px;display:grid;place-items:center;border:1px solid #658073;border-radius:5px;color:#bbcec0}#gr2 .pip.ok{background:#c4e5a6;color:#263f2c;font-weight:bold}#gr2 .pip.part{background:#e8d58a;color:#3b3420;font-weight:bold}#gr2 .pip.miss{background:#5a4141;color:#f0d2cc;font-weight:bold}#gr2 .lookbar{display:flex;gap:5px;margin-top:7px}#gr2 .lookbar button{flex:1;min-height:32px;padding:4px;font-size:12px}#gr2 canvas{display:block;width:100%;height:auto;border-radius:8px}#gr2 .panels{display:grid;gap:12px;margin:12px 0}#gr2 .panel{min-width:0}#gr2 .label{display:flex;justify-content:space-between;margin-bottom:6px;font-size:12px;font-weight:750}#gr2 #g2-map{cursor:crosshair;touch-action:manipulation}#gr2 .dirs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0}#gr2 .message{font-size:13px;line-height:1.45;min-height:38px;margin-top:8px}#gr2 .legend{font-size:11px;color:#bfcec4;line-height:1.5;margin-top:6px}#gr2 [hidden]{display:none!important}#gr2 details{font-size:12px;color:#b7cbbf;line-height:1.5;margin-top:10px}#gr2 summary{cursor:pointer;font-weight:700} @media(min-width:760px){#gr2 .panels{grid-template-columns:1.25fr 1fr;align-items:start}} \n#gr2 #g2-legend{display:flex;flex-wrap:wrap;gap:4px 11px;align-items:center;margin-top:7px}#gr2 #g2-legend span{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}#gr2 #g2-legend canvas{width:25px;height:18px;border-radius:0;flex:none}\n#gr2 .g2-stylebar{margin-top:7px}#gr2 .g2-stylebar>div:first-child{display:flex;gap:5px}#gr2 .g2-stylebar button{flex:1;min-height:32px;padding:4px;font-size:12px}#gr2 #g2-render-status{min-height:16px;margin-top:4px}</style><div class=\"top\"><div><div class=\"muted\">Three correct in a row</div></div><div class=\"pips\" id=\"g2-pips\"></div></div>\n<div id=\"g2-meta\" class=\"muted\"></div>\n<div class=\"panels\"><div class=\"panel\"><div class=\"label\"><span>GROUND-LEVEL VIEW</span><span id=\"g2-view\"></span></div><canvas id=\"g2-scene\" width=\"720\" height=\"420\"></canvas><div class=\"g2-stylebar\"><div role=\"group\" aria-label=\"View style\"><button id=\"g2-classic\" aria-pressed=\"false\">Classic</button><button id=\"g2-realistic\" aria-pressed=\"false\">Realistic</button><button id=\"g2-photographic\" aria-pressed=\"true\">Photographic</button></div><div id=\"g2-render-status\" class=\"muted\" role=\"status\"></div></div></div><div class=\"panel\"><div class=\"label\"><span>MAP</span><span>↑ NORTH</span></div><canvas id=\"g2-map\" width=\"520\" height=\"520\"></canvas><div class=\"legend\" id=\"g2-legend\"></div></div></div>\n<strong id=\"g2-selection\">Select a white-dot location.</strong><div class=\"dirs\" id=\"g2-dirs\"><button data-d=\"0\">↑ N</button><button data-d=\"1\">→ E</button><button data-d=\"2\">↓ S</button><button data-d=\"3\">← W</button></div><div class=\"row\"><button class=\"primary\" id=\"g2-confirm\" disabled>Confirm position</button><button class=\"primary\" id=\"g2-next\" hidden>Next view →</button></div><div id=\"g2-message\" class=\"message\" aria-live=\"polite\"></div><details><summary>Rules and map key</summary><p>Choose a white dot and the direction the camera faces. Get three correct consecutively on the same map. A wrong guess resets the streak and shows the answer. All roads, buildings and hills share world coordinates. Dots are exact camera positions within their reference squares. Each question is screened for landmark visibility, spread, occlusion and distinctiveness from all other candidate positions and bearings.</p></details>\n</div>";

(()=>{
const $=id=>host.querySelector('#g2-'+id),S=$('scene'),M=$('map'),mc=M.getContext('2d'),D=[[0,-1],[1,0],[0,1],[-1,0]],BN=['N','E','S','W'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ref=p=>String.fromCharCode(65+p.x)+(p.z+1),hyp=Math.hypot;
// Bearings are in quarter turns; half steps (0.5 = NE) are only used on newer Surveyor maps.
const vec=d=>Number.isInteger(d)?D[d]:[Math.sin(d*Math.PI/2),-Math.cos(d*Math.PI/2)],NAMES=['N','NE','E','SE','S','SW','W','NW'],bname=d=>NAMES[Math.round(d*2)%8];
function rng(s){let h=2166136261;for(let c of s)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;return()=>{h=(h+0x6D2B79F5)>>>0;let t=h;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
const rnd=(r,a,b)=>a+(b-a)*r();const pick=(r,a)=>a[Math.floor(r()*a.length)];
function shuffle(r,a){a=a.slice();for(let i=a.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function rgb(c){return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16))}function tint(c,f){return '#'+rgb(c).map(v=>clamp(Math.round(v*f),0,255).toString(16).padStart(2,'0')).join('')}
function mix(c,d,t){let a=rgb(c),b=rgb(d);return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*t).toString(16).padStart(2,'0')).join('')}
const colors=['#be7760','#c9b080','#7498ad','#9b86a8','#8aa589','#d4c4af','#bc946b','#8798a0','#af777e'];
// New map features use their own RNG, leaving issued daily maps and object placement intact.
function featureVersion(seed){const day=seed.match(/Puzzle Pocket\/grid\/v1\/(\d{4}-\d{2}-\d{2})\//)?.[1];return !day||day>'2026-12-15'}
function linearFeatures(w){
 const r=rng(w.seed+'/linear/v1'),out=[],n=w.n;
 const distance=(x,z,a,b)=>{let dx=b[0]-a[0],dz=b[1]-a[1],u=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);return hyp(x-a[0]-u*dx,z-a[1]-u*dz)};
 const nearRoad=(x,z,margin,except=null)=>w.roads.some(rd=>rd!==except&&rd.points.slice(1).some((b,j)=>distance(x,z,rd.points[j],b)<rd.width/2+margin));
 const clear=(x,z,m)=>x>m&&x<n-m&&z>m&&z<n-m&&!w.objects.some(o=>hyp(x-o.x,z-o.z)<o.radius+m)&&!w.positions.some(p=>hyp(x-p.px,z-p.pz)<m+.15);
 const sample=(pts,fn)=>pts.slice(1).every((b,j)=>{let a=pts[j],N=Math.ceil(hyp(b[0]-a[0],b[1]-a[1])/.035);for(let k=0;k<=N;k++){let t=k/N;if(!fn(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t))return false}return true});
 let id=w.objects.length+1;
 const add=(kind,points,width,extra={})=>{let p=points[Math.floor(points.length/2)],f={id:id++,t:kind,kind,points,width,x:p[0],z:p[1],c:kind==='stream'?'#528c9c':kind==='bridge'?'#9c7951':'#969183',...extra};out.push(f);return f};
 if(w.type==='hills'||w.type==='forest'){
  // Choose a clear stream crossing and orient the bridge along the existing track.
  let candidates=[];
  for(let rd of w.roads)for(let j=2;j<rd.points.length-2;j++){
   const a=rd.points[j-1],b=rd.points[j],x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,len=hyp(b[0]-a[0],b[1]-a[1]);if(len<.01)continue;
   const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len,span=.64+r()*.38,phase=(r()-.5)*.20;
   const pts=Array.from({length:9},(_,k)=>{let u=(k-4)*span/4,offset=phase*Math.sin(u*3)*Math.abs(u);return [x-dz*u+dx*offset,z+dx*u+dz*offset]});
   if(!sample(pts,(X,Z)=>clear(X,Z,.095)&&!nearRoad(X,Z,.10,rd)))continue;
   // Prefer a valley rather than placing a channel across a hilltop.
   const score=w.H(x,z)+r()*.08;candidates.push({score,pts,rd,x,z,dx,dz});
  }
  candidates.sort((a,b)=>a.score-b.score);
  if(candidates.length){const c=candidates[0],width=.115,half=.15;
   add('stream',c.pts,width);
   add('bridge',[[c.x-c.dx*half,c.z-c.dz*half],[c.x+c.dx*half,c.z+c.dz*half]],c.rd.width+.06);
  }
 }
 if(w.type==='hills'||w.type==='forest'||w.type==='urban'){
  let target=w.type==='urban'?4:Math.max(2,Math.round(n*.55));
  for(let k=0;k<150&&out.filter(f=>f.kind==='wall'||f.kind==='fence').length<target;k++){
   let x=.25+r()*(n-.5),z=.25+r()*(n-.5),a=w.type==='urban'?Math.floor(r()*2)*Math.PI/2:r()*Math.PI*2,L=.45+r()*.62,dx=Math.cos(a),dz=Math.sin(a),bend=(r()-.5)*.15;
   let pts=[[x,z],[x+dx*L*.5-dz*bend,z+dz*L*.5+dx*bend],[x+dx*L,z+dz*L]];
   if(!sample(pts,(X,Z)=>clear(X,Z,.085)&&!nearRoad(X,Z,.09)&&!out.some(f=>f.points.slice(1).some((b,j)=>distance(X,Z,f.points[j],b)<f.width/2+.12))))continue;
   add(w.type==='forest'?'fence':'wall',pts,w.type==='forest'?.035:.065,{height:w.type==='urban'?.09:w.type==='forest'?.105:.12});
  }
 }
 return out;
}

function makeWorld(type,n,seed){
 let r=rng(seed),urban=type==='urban',moon=type==='moon',forest=type==='forest',world={type,n,seed,objects:[],roads:[],surfaces:[],faces:[],positions:[],sky:moon?'#080c16':urban?'#aac9da':'#94b9d4',ground:moon?'#89878a':forest?'#77865a':urban?'#bbb6a6':'#82965d'};
 const classic=/Puzzle Pocket\/grid\/v1\/2026-12-13\//.test(seed);world.classic=classic;const upland=type==='hills'&&!classic,woodland=forest&&!classic;if(upland){world.ground='#a49c70';world.sky='#99b5c6'}if(woodland){world.ground='#526947';world.sky='#9ab8c5'}
 const peaks=Array.from({length:4},()=>[rnd(r,-1,n+1),rnd(r,-1,n+1),rnd(r,.45,1.5),rnd(r,1.1,2.5)]);
 const craters=[];if(moon)for(let i=0;i<Math.ceil(n*.8);i++){let x=rnd(r,.6,n-.6),z=rnd(r,.6,n-.6),rad=rnd(r,.28,.55);if(craters.every(c=>hyp(x-c.x,z-c.z)>rad+c.rad+.3))craters.push({x,z,rad});}
 // Broad ridges, saddles and shallow valleys, only on new map seeds.
 const enhanced=featureVersion(seed),shapeRng=rng(seed+'/landforms/v1'),angle=shapeRng()*Math.PI,offset=(shapeRng()-.5)*n*.45,phase=shapeRng()*Math.PI*2;
 const landform=(x,z)=>{const u=(x-n/2)*Math.cos(angle)+(z-n/2)*Math.sin(angle),v=-(x-n/2)*Math.sin(angle)+(z-n/2)*Math.cos(angle);
  if(type==='hills')return .28*Math.exp(-((v-offset-.55*Math.sin(u*.9+phase))**2)/.85)*(1-.42*Math.exp(-u*u/.8))-.11*Math.exp(-((v+offset+1.4)**2)/.6);
  if(forest)return .035*Math.sin(u*1.4+phase)*Math.exp(-v*v/3);
  return .027*Math.sin(u*.8+phase)*Math.cos(v*.7);
 };
 const baseHeight=(x,z)=>urban?0:peaks.reduce((v,[a,b,h,s])=>v+h*Math.exp(-((x-a)**2+(z-b)**2)/(2*s*s))*(moon?.32:forest?(woodland?.14:.32):upland?1.32:1),.065*Math.sin(x*2+z)*Math.cos(z*1.3)*(moon?.6:1))+craters.reduce((v,c)=>{let d=hyp(x-c.x,z-c.z)/c.rad;return v-.20*Math.exp(-d*d*4)+.12*Math.exp(-((d-.82)**2)*24)},0);const H=enhanced&&!urban?(x,z)=>baseHeight(x,z)+landform(x,z):baseHeight;world.H=H;
 function road(points,width,kind){world.roads.push({points,width,kind});}
 // Subdivide the land between through streets independently. Road ends
 // meet the centreline of the next through street, never a building.
 const xs=[],zs=[],plots=[];
 if(urban&&districts){
  world.districts=true;
  const plan=rng(seed+'/streets');
  if(town){world.town=true;world.circles=[];world.furniture=[]}
  const turn=r()<.5,point=(u,v)=>turn?[v,u]:[u,v];
  const lines=()=>{
   const a=[];
   for(let i=r()<.35?0:1;i<n;i+=r()<.43?3:2)a.push(i+.5+rnd(r,-.10,.10));
   return a;
  };
  // One gently curving avenue crosses the whole town. Evaluate the same
  // curve at each junction so the two halves always meet.
  const spine=town?[]:lines();
  if(town)for(let i=1+Math.floor(plan()*2);i<n-1;i+=plan()<.6?2:3)spine.push(i+.5);
  const edges=[0,...spine,n],cross=lines();
  const centre=n/2+(plan()<.5?-.5:.5),swing=(plan()<.5?-1:1)*(.55+plan()*.36);
  const avenue=u=>centre+swing*(u/n-.5-Math.sin(2*Math.PI*u/n)/(2*Math.PI));
  const junctions=[];
  let previous=[];
  for(const u of spine)road([point(u,0),point(u,n)],.40,'street');
  for(let i=1;i<edges.length;i++){
   const lo=edges[i-1],hi=edges[i];
   // Occasionally align neighbouring side streets into a crossroads.
   let side;
   if(town){
    side=[centre];
    for(const sign of [-1,1]){
     let v=centre;
     for(;;){
      v+=sign*(plan()<.62?2:3);
      if(v<1||v>n-1)break;
      side.push(v);
     }
    }
    side.sort((a,b)=>a-b);
    if(lo)for(const v of side)if(previous.includes(v))junctions.push(point(lo,v===centre?avenue(lo):v));
    previous=side;
   }else side=i===1||i>2&&r()<.35?cross:lines();
   let start=.04;
   for(const v of [...side,n]){
    let min=v,max=v;
    if(v<n){
     let path=[point(lo,v),point(hi,v)];
     if(town&&v===centre){
      const steps=Math.ceil((hi-lo)/.55);
      path=Array.from({length:steps+1},(_,k)=>{
       const u=lo+(hi-lo)*k/steps;
       return point(u,avenue(u));
      });
      min=Math.min(avenue(lo),avenue(hi));max=Math.max(avenue(lo),avenue(hi));
     }else if(town&&(!lo||hi===n)&&plan()<.34){
      const tip=point(lo?n-.51:.51,v);
      path[lo?1:0]=tip;
      world.circles.push({p:tip,r:.245});
      min-=.1;max+=.1;
     }
     road(path,.32,town?'lane':'street');
    }
    const a=point(lo?lo+.28:.04,start),b=point(hi===n?n-.04:hi-.28,v===n?n-.04:min-.24);
    plots.push([a[0],b[0],a[1],b[1]]);
    start=max+.24;
   }
  }
  if(town){
   // A roundabout needs a real junction, never the end of a cul-de-sac.
   world.circles.push({p:pick(plan,junctions),r:.29,island:true});
  }
 }else if(urban){
 for(let i=1;i<n;i+=2)xs.push(i+.5+rnd(r,-.12,.12));for(let i=1;i<n;i+=2)zs.push(i+.5+rnd(r,-.12,.12));
 for(let x of xs)road([[x,0],[x,n]],.36,'street');for(let z of zs)road([[0,z],[n,z]],.40,'street');
 }else{let pts=[];let shift=rnd(r,-.6,.6);for(let i=0;i<=n*4;i++){let x=i/4;pts.push([x,n*.48+shift+.8*Math.sin(x*.8+.3)])}road(pts,.22,'track');let pts2=[];for(let i=0;i<=n*4;i++){let z=i/4;pts2.push([n*.58+.65*Math.sin(z*.65+1),z])}road(pts2,.18,'track')}
 function seg(p,a,b){let dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1),0,1);return {d:hyp(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz),q:[a[0]+t*dx,a[1]+t*dz]}}
 function nearest(p){let best={d:1e9,q:p,width:0};for(let rd of world.roads)for(let i=1;i<rd.points.length;i++){let o=seg(p,rd.points[i-1],rd.points[i]);if(o.d<best.d)best={...o,width:rd.width}}return best}
 function put(x,z,t,extra={}){let o={id:world.objects.length+1,x,z,t,c:pick(r,colors),a:rnd(r,.20,.30),b:rnd(r,.19,.28),h:rnd(r,.48,1.03),ang:urban?rnd(r,-.12,.12):rnd(r,0,Math.PI),...extra};o.radius=hyp(o.a,o.b);if(x-o.radius<.04||z-o.radius<.04||x+o.radius>n-.04||z+o.radius>n-.04)return false;let q=nearest([x,z]);if(q.d<q.width/2+o.radius+.10)return false;if(world.objects.some(p=>hyp(x-p.x,z-p.z)<o.radius+p.radius+.12))return false;world.objects.push(o);return true}
 if(urban){
  const blocks=(lines,half)=>{let out=[],last=.04;for(let c of lines){out.push([last,c-half]);last=c+half}out.push([last,n-.04]);return out.filter(([a,b])=>b-a>.32)};
  let X=blocks(xs,.26),Z=blocks(zs,.28);
  function surface(x0,z0,x1,z1,c){if(x1>x0&&z1>z0)world.surfaces.push({x0,z0,x1,z1,c})}
  function object(x,z,t,a,b,h,c,ang=0){world.objects.push({id:world.objects.length+1,x,z,t,a,b,h,c,ang,radius:hyp(a,b)})}
  if(!districts)for(const x of X)for(const z of Z)plots.push([...x,...z]);
  // The central green anchors the old town. Larger outlying plots suit
  // industrial sheds and gardens. Keep one rectangular footprint per clue.
  const sites=new Map(),distance=([a,b,c,d])=>hyp(a+b-n,c+d-n);
  if(town){
   const lots=plots.filter(([a,b,c,d])=>Math.min(b-a,d-c)>.88&&Math.max(b-a,d-c)>1.13).sort((a,b)=>distance(a)-distance(b));
   if(lots.length)sites.set(lots.shift(),'church');
   if(lots.length)sites.set(lots.pop(),'warehouse');
   if(lots.length)sites.set(lots.shift(),'office');
   if(lots.length)sites.set(lots.pop(),'garden');
  }
  for(const plot of plots){
   const [x0,x1,z0,z1]=plot;
   let bw=x1-x0,bh=z1-z0;if(bw<.40||bh<.40)continue;
   const site=sites.get(plot),cx=(x0+x1)/2,cz=(z0+z1)/2;
   if(site){
    const lawn=site==='garden'||site==='church';
    surface(x0,z0,x1,z1,lawn?'#849b69':'#b9b4aa');
    if(site==='church'){
     object(cx,cz,site,.28,Math.min(.56,Math.max(bw,bh)*.4),.47,'#c3a478',bw>bh?Math.PI/2:0);
     world.furniture.push(['bench',x0+.14,z0+.14,0]);
    }else if(site==='garden'){
     object(cx-.15,cz,'gable',.226,.29,.38,pick(r,colors));
     object(cx+.25,cz,'garage',.138,.23,.24,'#958879');
     world.furniture.push(['hedge',cx,z0+.045,0,bw-.13]);
    }else{
     const tall=site==='office';
     object(cx,cz,site,Math.min(bw*.39,.66),Math.min(bh*.39,.57),tall?.98:.45,tall?'#719ab2':'#b66b50');
    }
    continue;
   }
   if(bw>.85&&bh>.85&&r()<(districts?.14:.08)){surface(x0+.03,z0+.03,x1-.03,z1-.03,'#849b69');object((x0+x1)/2,(z0+z1)/2,'tree',.18,.18,rnd(r,.50,.72),'#547e48');continue}
   surface(x0,z0,x1,z1,pick(r,['#c5bca9','#c2bbae','#b9b4aa']));
   let flip=bw<bh&&r()<.75,span=flip?bh:bw,depth=flip?bw:bh;
   let count=Math.max(1,Math.round(span/rnd(r,.50,.72))),rows=depth>1.23?2:1;
   const terrace=districts&&count>1&&r()<(town?(distance(plot)<n*.6?.62:.21):.34),brick=terrace&&pick(r,colors);
   let pitch=span/count,outer=.045,inner=.08;
   for(let row=0;row<rows;row++)for(let j=0;j<count;j++){
    let u=(j+.5)*pitch,ha=Math.max(.11,pitch/2-outer),band=depth/rows,hd=Math.min(.43,(band-outer-inner)/2),v=row*band+band/2;if(hd<.12)continue;
    if(count>1&&r()<.065){if(r()<.45){let xx=flip?x0+v:x0+u,zz=flip?z0+u:z0+v;surface(xx-.13,zz-.13,xx+.13,zz+.13,'#879c70');object(xx,zz,'tree',.115,.115,.55,'#527c49')}continue}
    let x=flip?x0+v:x0+u,z=flip?z0+u:z0+v,t=pick(r,['gable','flat','flat','gable','flat','tower']);if(t==='tower'&&r()<.7)t='flat';let h=t==='tower'?rnd(r,.88,1.23):pick(r,[.39,.52,.66,.78])+rnd(r,-.04,.04);
    if(terrace){t='gable';h=.48+rnd(r,-.02,.02)}
    object(x,z,t,ha,hd,h,brick||pick(r,colors),flip?Math.PI/2:0);
    // Keep the roof class and footprint. The front also gets a map symbol.
    if(districts&&t==='flat'&&world.objects.length%4!==0){
     const building=world.objects.at(-1);
     if(h>.60)building.front='apartments';
     else if(ha>.18)building.front='shop';
    }
   }
  }
 }
 else if(moon){
  // Base structures line the traversable tracks, with crater fields in the open terrain.
  for(let c of craters){if(nearest([c.x,c.z]).d<.35+c.rad)continue;world.objects.push({id:world.objects.length+1,x:c.x,z:c.z,t:'crater',a:c.rad,b:c.rad,h:.1,c:'#75737c',ang:0,radius:c.rad});}
  let kinds=['habitat','solar','antenna','module','habitat','solar','module','antenna','rock'];
  for(let j=0;j<n*n*8&&world.objects.length<Math.round(n*n*.65);j++){
   let t=kinds[j%kinds.length],e=t==='habitat'?{a:.26,b:.26,h:.49,c:pick(r,['#e3e0db','#adc6d6','#d9c4a7'])}:t==='solar'?{a:.31,b:.20,h:.36,c:pick(r,['#41699b','#53659d'])}:t==='antenna'?{a:.17,b:.17,h:rnd(r,.75,1.2),c:pick(r,['#d2d6dd','#d3b389'])}:t==='module'?{a:.30,b:.20,h:.40,c:pick(r,['#c2cbd5','#d6a476','#a6a7b3'])}:{a:.18,b:.15,h:.25,c:'#727078'};
   let x=rnd(r,.3,n-.3),z=rnd(r,.3,n-.3);if(t!=='rock'&&nearest([x,z]).d>1.1&&r()<.85)continue;put(x,z,t,{...e,ang:Math.round(r()*3)*Math.PI/2});
  }
 }else if(forest){
  const clusters=Array.from({length:Math.ceil(n/2)+2},()=>[rnd(r,.6,n-.6),rnd(r,.6,n-.6)]);
  for(let j=0;j<n*n*8&&world.objects.length<Math.round(n*n*(woodland?1.22:.86));j++){
   let t=pick(r,woodland?['tree','tree','tree','pine','pine','pine','pine','cabin','tower','rock','pond']:['tree','tree','pine','pine','pine','cabin','tower','rock','pond']),p=pick(r,clusters),x=rnd(r,.25,n-.25),z=rnd(r,.25,n-.25);
   if(['tree','pine'].includes(t)&&r()<.8){x=p[0]+rnd(r,-1.4,1.4);z=p[1]+rnd(r,-1.4,1.4)}
   let e=t==='tree'?{a:.17,b:.17,h:rnd(r,woodland?.95:.55,woodland?1.55:.9),c:pick(r,['#587d42','#8a9a4d','#416c48','#af8b4d'])}:t==='pine'?{a:.15,b:.15,h:rnd(r,woodland?1.15:.72,woodland?1.85:1.12),c:pick(r,['#345a46','#4e7562','#627e42'])}:t==='pond'?{a:.34,b:.25,h:.03,c:'#5293a5'}:t==='cabin'?{a:.24,b:.22,h:.43,c:pick(r,['#ae7655','#d1ab78','#8b8d75'])}:t==='tower'?{a:.15,b:.15,h:1.15,c:'#c3aa80'}:{a:.17,b:.15,h:.24,c:'#93978b'};
   put(x,z,t,e);
  }
 }else if(upland){let count=Math.round(n*n*.58);for(let k=0;k<count*12&&world.objects.length<count;k++){let t=pick(r,['rock','rock','rock','cabin','tower','windmill','windmill','tree']),e=t==='rock'?{a:rnd(r,.20,.32),b:rnd(r,.16,.27),h:rnd(r,.30,.62),c:pick(r,['#898579','#ac9e88','#766f6c','#baa89b'])}:t==='tower'?{a:.18,b:.18,h:rnd(r,1.0,1.45),c:pick(r,['#a99b85','#bdad91','#838d8e'])}:t==='windmill'?{a:.23,b:.23,h:rnd(r,.95,1.25),ang:Math.PI/4+Math.round(r()*3)*Math.PI/2,c:pick(r,['#e0cfb6','#bd9878','#c7c4b4'])}:t==='tree'?{a:.16,b:.16,h:.60,c:'#6a7951'}:{a:.27,b:.23,h:.45,c:pick(r,['#9b775d','#c5ad83','#a69888'])};put(rnd(r,.3,n-.3),rnd(r,.3,n-.3),t,e);}
 }else{let count=Math.round(n*n*.68);for(let k=0;k<count*5&&world.objects.length<count;k++){let t=pick(r,['pine','pine','tree','rock','cabin','tower','windmill']);let e=t==='pine'?{a:.19,b:.19,h:rnd(r,.7,1.15),c:pick(r,['#396b54','#4d7c57'])}:t==='tree'?{a:.23,b:.23,h:rnd(r,.62,.95),c:'#73904c'}:t==='rock'?{a:.19,b:.17,h:rnd(r,.25,.45),c:'#97958a'}:t==='tower'?{a:.18,b:.18,h:rnd(r,1,1.45)}:t==='windmill'?{a:.18,b:.18,h:.95,c:'#e0cfb6'}:{h:.46};put(rnd(r,.3,n-.3),rnd(r,.3,n-.3),t,e)}}
 // Candidate camera dots are exact world positions, independent of map cell geometry.
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){let p=[x+.5,z+.5],q=nearest(p);if(urban){if(town&&world.circles.some(c=>c.island&&hyp(q.q[0]-c.p[0],q.q[1]-c.p[1])<.15))continue;if(q.d>.32)continue;p=q.q;if(Math.floor(p[0])!==x||Math.floor(p[1])!==z)continue;}if(world.objects.some(o=>{if(!urban)return hyp(o.x-p[0],o.z-p[1])<o.radius+.25;let dx=p[0]-o.x,dz=p[1]-o.z,co=Math.cos(o.ang),si=Math.sin(o.ang);return Math.abs(dx*co+dz*si)<o.a+.14&&Math.abs(-dx*si+dz*co)<o.b+.14}))continue;world.positions.push({x,z,px:p[0],pz:p[1]})}
 if(town){
  const rand=rng(seed+'/kerb');
  for(const rd of world.roads.filter(rd=>rd.width===.40)){
   const [[x,z],[u,v]]=rd.points,dx=(u-x)/n,dz=(v-z)/n;
   // Candidate sites near cell boundaries avoid the white-dot positions.
   for(let k=1;k<n;k++){
    const d=k+rnd(rand,-.085,.085);
    const sign=rand()<.5?1:-1,car=rand()<.38,offset=sign*(car?.136:.245);
    const X=x+d*dx-offset*dz,Z=z+d*dz+offset*dx;
    if(world.roads.some(s=>s!==rd&&s.points.slice(1).some((b,i)=>seg([X,Z],s.points[i],b).d<.47)))continue;
    if(world.positions.some(p=>hyp(X-p.px,Z-p.pz)<(car?.39:.30)))continue;
    world.furniture.push([car?'car':rand()<.7?'lamp':'bollard',X,Z,Math.atan2(dz,dx)]);
   }
  }
 }
 world.enhanced=featureVersion(seed);if(world.enhanced)world.features=linearFeatures(world);
 geometry(world,r);return world;
}
function geometry(w,r){
 const H=w.H,n=w.n,F=w.faces,urban=w.type==='urban';
 function add(v,c,id=0,kind=''){F.push({v,c,id,kind,center:v.reduce((a,p)=>[a[0]+p[0]/v.length,a[1]+p[1]/v.length,a[2]+p[2]/v.length],[0,0,0])})}
 function ground(x,z,y=.0){return[x,H(x,z)+y,z]}
 const step=urban?.5:.30, terrain=[];
 // Exact height of the rendered triangles, rather than the analytic height between vertices.
 w.surfaceHeight=(x,z)=>{if(urban)return 0;x=clamp(x,0,n);z=clamp(z,0,n);let a=Math.min(Math.floor(x/step)*step,n),b=Math.min(Math.floor(z/step)*step,n),c=Math.min(n,a+step),d=Math.min(n,b+step),u=(x-a)/(c-a||1),v=(z-b)/(d-b||1),h=H(a,b),k=H(c,d);return u>=v?h+(H(c,b)-h)*u+(k-H(c,b))*v:h+(H(a,d)-h)*v+(k-H(a,d))*u};
 // Preserve already-issued daily maps and their validated view sequence.
 const day=w.seed.match(/^Puzzle Pocket\/grid\/v1\/(\d{4}-\d{2}-\d{2})\//)?.[1],legacyRocks=day&&day<='2026-12-14';
 // Forest watchtowers become timber lookouts on newer maps; earlier dailies keep their validated geometry.
 const lookout=w.type==='forest'&&(!day||day>='2026-12-17');w.lookout=lookout;
 for(let z=0;z<n;z+=step)for(let x=0;x<n;x+=step){let b=Math.min(n,x+step),d=Math.min(n,z+step),p=[ground(x,z),ground(b,z),ground(b,d),ground(x,d)],slope=H(x,z)-H(b,d),c=tint(w.ground,clamp((urban?.99:.91)+rnd(r,urban?-.015:-.08,urban?.015:.08)+slope*.35,.72,1.14));add([p[0],p[1],p[2]],c,0,'terrain');add([p[0],p[2],p[3]],tint(c,.98),0,'terrain');if(!urban)terrain.push([p[0],p[1],p[2]],[p[0],p[2],p[3]])}
 for(let a of w.surfaces){add([[a.x0,.004,a.z0],[a.x1,.004,a.z0],[a.x1,.004,a.z1],[a.x0,.004,a.z1]],a.c,0,rgb(a.c)[1]>rgb(a.c)[0]*1.08?'grass':'paving')}
 // Drape track polygons onto the *same* planar triangles as the hill terrain.
 // Clip in XZ first, then interpolate Y on the containing triangle; no buried chords.
 function drape(poly,color,id=0,kind='track',offset=.006){
  let minX=Math.min(...poly.map(p=>p[0])),maxX=Math.max(...poly.map(p=>p[0])),minZ=Math.min(...poly.map(p=>p[1])),maxZ=Math.max(...poly.map(p=>p[1]));
  for(let tri of terrain){
   if(tri.every(p=>p[0]<minX)||tri.every(p=>p[0]>maxX)||tri.every(p=>p[2]<minZ)||tri.every(p=>p[2]>maxZ))continue;
   let [a,b,d]=tri,den=(b[0]-a[0])*(d[2]-a[2])-(b[2]-a[2])*(d[0]-a[0]);if(Math.abs(den)<1e-10)continue;
   let clipped=poly;
   for(let i=0;i<3&&clipped.length;i++){
    let u=tri[i],v=tri[(i+1)%3],side=p=>(v[0]-u[0])*(p[1]-u[2])-(v[2]-u[2])*(p[0]-u[0]),out=[];
    for(let j=0;j<clipped.length;j++){
     let p=clipped[j],q=clipped[(j+1)%clipped.length],sp=side(p),sq=side(q),ip=sp>=-1e-10,iq=sq>=-1e-10;
     if(ip)out.push(p);if(ip!==iq){let t=sp/(sp-sq);out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t])}
    }clipped=out;
   }
   if(clipped.length<3)continue;
   add(clipped.map(([x,z])=>{let u=((x-a[0])*(d[2]-a[2])-(z-a[2])*(d[0]-a[0]))/den,v=((b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0]))/den;return [x,a[1]+u*(b[1]-a[1])+v*(d[1]-a[1])+offset,z]}),color,id,kind);
  }
 }
 function wldTrackColor(){return w.type==='moon'?'#aaa4a2':'#c8b68d'}
 function hillTrack(rd){let pts=rd.points,w=rd.width/2,c=wldTrackColor();
  for(let i=1;i<pts.length;i++){let a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[1]-a[1],l=hyp(dx,dz),nx=-dz/l*w,nz=dx/l*w;drape([[a[0]+nx,a[1]+nz],[b[0]+nx,b[1]+nz],[b[0]-nx,b[1]-nz],[a[0]-nx,a[1]-nz]],c)}
  for(let p of pts)drape(Array.from({length:12},(_,i)=>[p[0]+w*Math.cos(i*Math.PI/6),p[1]+w*Math.sin(i*Math.PI/6)]),c)
 }
 function ribbon(rd,width,c,offset,y){let pts=rd.points;for(let i=1;i<pts.length;i++){let a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[1]-a[1],l=hyp(dx,dz),nx=-dz/l,nz=dx/l;let steps=Math.ceil(l/.28);for(let j=0;j<steps;j++){let t=j/steps,u=(j+1)/steps,p=[a[0]+dx*t,a[1]+dz*t],q=[a[0]+dx*u,a[1]+dz*u];let v=[ground(p[0]+nx*(offset-width/2),p[1]+nz*(offset-width/2),y),ground(q[0]+nx*(offset-width/2),q[1]+nz*(offset-width/2),y),ground(q[0]+nx*(offset+width/2),q[1]+nz*(offset+width/2),y),ground(p[0]+nx*(offset+width/2),p[1]+nz*(offset+width/2),y)];add(v,tint(c,rnd(r,.96,1.04)),0,y>.04?'marking':y>.02?'road':'paving')}}}
 for(let rd of w.roads){if(!urban){hillTrack(rd);continue;}if(urban)ribbon(rd,rd.width+.16,'#c7c1ad',0,.012);ribbon(rd,rd.width,urban?'#626e71':'#c8b68d',0,urban?.028:.055);if(urban&&rd.kind==='street')for(let i=1;i<rd.points.length;i++){let a=rd.points[i-1],b=rd.points[i],dx=b[0]-a[0],dz=b[1]-a[1],l=hyp(dx,dz);for(let d=.18;d<l-.1;d+=.48){if(w.town){
    // Give way at side streets. Do not stripe across the roundabout.
    const x=a[0]+dx*(d+.085)/l,z=a[1]+dz*(d+.085)/l;
    if(w.circles.some(c=>hyp(x-c.p[0],z-c.p[1])<c.r+.1)||
       w.roads.some(s=>s.kind==='lane'&&[s.points[0],s.points.at(-1)].some(p=>hyp(x-p[0],z-p[1])<.26)))continue;
   }let p=[a[0]+dx*d/l,a[1]+dz*d/l],q=[a[0]+dx*Math.min(l,d+.17)/l,a[1]+dz*Math.min(l,d+.17)/l];ribbon({points:[p,q]},.018,'#d7d1b5',0,.043)}}}
 // Cap bent ribbons and turning heads with the same radii as the map.
 function disc([x,z],radius,y,c,kind){
  const ring=Array.from({length:20},(_,i)=>ground(x+radius*Math.cos(i*Math.PI/10),z+radius*Math.sin(i*Math.PI/10),y));
  add(ring,c,0,kind);
 }
 if(w.town){
  for(const rd of w.roads)for(const p of rd.points.slice(1,-1)){
   disc(p,rd.width/2+.08,.013,'#c7c1ad','paving');disc(p,rd.width/2,.029,'#626e71','road');
  }
  for(const {p,r,island} of w.circles){
   disc(p,r+.06,.014,'#c7c1ad','paving');disc(p,r,.031,'#626e71','road');
   if(island)disc(p,.102,.046,'#eee8d6','marking');
  }
 }
 for(let o of w.objects){if(urban){let {x,z,a,b,h}=o;add([[x-a,0.007,z-b],[x+a+h*.40,0.007,z-b+h*.23],[x+a+h*.40,0.007,z+b+h*.23],[x-a,0.007,z+b]],'#a39f90')}let {x,z,a,b,h,ang,c,t,id}=o,y=H(x,z),co=Math.cos(ang),si=Math.sin(ang);const P=(u,v,k)=>[x+u*co-v*si,y+k,z+u*si+v*co];const face=(v,c)=>add(v.map(q=>P(...q)),c,id);
  function box(a,b,h,c,base=0){let p=[[-a,-b], [a,-b],[a,b],[-a,b]];for(let i=0;i<4;i++){let j=(i+1)%4;face([[...p[i],base],[...p[j],base],[...p[j],base+h],[...p[i],base+h]],tint(c,[.91,1,.78,.85][i]));}face(p.map(v=>[...v,base+h]),tint(c,1.1))}
  function cone(rad,base,height,color,k=8){for(let j=0;j<k;j++){let q=j*2*Math.PI/k,s=(j+1)*2*Math.PI/k;face([[rad*Math.cos(q),rad*Math.sin(q),base],[rad*Math.cos(s),rad*Math.sin(s),base],[0,0,base+height]],tint(color,.75+.26*(.5+.5*Math.sin(q))))}}
  if(t==='pine'||t==='tree'){
   function ringMesh(rings,col,k=12){let pts=rings.map(([yy,rad])=>Array.from({length:k},(_,i)=>{let q=2*Math.PI*i/k;return [Math.cos(q)*rad,Math.sin(q)*rad,yy]}));for(let j=1;j<pts.length;j++)for(let i=0;i<k;i++){let m=(i+1)%k,q=2*Math.PI*(i+.5)/k,shade=tint(col,.83+.18*(.5+.5*Math.cos(q-.8))+.05*j/pts.length);face([pts[j-1][i],pts[j-1][m],pts[j][m]],shade);face([pts[j-1][i],pts[j][m],pts[j][i]],shade)}}
   ringMesh([[0,a*.16],[h*.16,a*.13],[h*.70,a*.065],[h*.77,0]],'#795d45',10);
   if(t==='pine')ringMesh([[h*.19,0],[h*.22,a*.87],[h*.39,a*.64],[h*.42,a*.79],[h*.59,a*.45],[h*.62,a*.57],[h*.87,a*.22],[h,0]],c,12);
   else ringMesh([[h*.34,0],[h*.40,a*.61],[h*.52,a*.93],[h*.68,a],[h*.83,a*.78],[h*.94,a*.43],[h,0]],c,14);
   continue
  }
  if(t==='rock'){
   if(legacyRocks){cone(a*1.2,0,h,c,6);continue}
   // A rounded, fractured boulder with a buried skirt and a broad uneven crown.
   // Independent RNG leaves all subsequent objects and the map seed unchanged.
   const rr=rng(w.seed+'/boulder/'+id),K=10,phase=rr()*Math.PI*2,shape=Array.from({length:K},()=>.83+rr()*.19);
   const yy=Math.min(h*.90,Math.max(a,b)*1.65),shiftX=(rr()-.5)*a*.22,shiftZ=(rr()-.5)*b*.22;
   const rings=[],levels=[[-.12,.84],[.12,1.04],[.48,.90],[.79,.57],[.91,.30]];
   let low=Infinity;
   for(let u=-1;u<=1;u+=.25)for(let v=-1;v<=1;v+=.25){let q=P(a*u*1.08,b*v*1.08,0);low=Math.min(low,w.surfaceHeight(q[0],q[2]));}
   for(let k=0;k<levels.length;k++){
    let [height,rad]=levels[k],pts=[];
    for(let i=0;i<K;i++){let q=phase+2*Math.PI*i/K+(rr()-.5)*.12,scale=rad*shape[i]*(.91+.13*rr()),u=a*Math.cos(q)*scale+shiftX*k/4,v=b*Math.sin(q)*scale+shiftZ*k/4,pos=P(u,v,0);
     pos[1]=k===0?low-.09:w.surfaceHeight(pos[0],pos[2])+yy*(height+(rr()-.5)*.11);pts.push(pos);
    }rings.push(pts);
   }
   const shade=(pts)=>{let [u,v,z]=pts,dx=v[0]-u[0],dy=v[1]-u[1],dz=v[2]-u[2],ex=z[0]-u[0],ey=z[1]-u[1],ez=z[2]-u[2],nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex,mag=hyp(nx,ny,nz)||1;return tint(c,clamp(.91+.17*(-nx*.45+ny*.8+nz*.36)/mag+(rr()-.5)*.12,.66,1.16))};
   function facet(pts){add(pts,shade(pts),id,'rock')}
   for(let k=1;k<rings.length;k++)for(let i=0;i<K;i++){let j=(i+1)%K,u=rings[k-1],v=rings[k];facet([u[i],v[i],v[j]]);facet([u[i],v[j],u[j]])}
   let top=rings.at(-1),mid=P(shiftX,shiftZ,0);mid[1]=top.reduce((a,p)=>a+p[1]/K,0)+yy*.025;
   for(let i=0;i<K;i++)facet([top[i],mid,top[(i+1)%K]]);
   continue
  }
  function ring(y,radX,radZ,k=16){return Array.from({length:k},(_,i)=>[radX*Math.cos(i*2*Math.PI/k),radZ*Math.sin(i*2*Math.PI/k),y]);}
  function shell(rings,col){let pts=rings.map(([y,rad])=>ring(y,a*rad,b*rad));for(let j=1;j<pts.length;j++)for(let i=0;i<16;i++){let k=(i+1)%16;face([pts[j-1][i],pts[j-1][k],pts[j][k],pts[j][i]],tint(col,.79+.21*(.5+.5*Math.cos(i*Math.PI/8))+.09*j/pts.length));}}
  if(t==='crater'){
   // Terrain height defines the basin; a draped rim provides a recognisable surface feature.
   let outer=ring(0,a,b),inner=ring(0,a*.72,b*.72),point=q=>{let v=P(...q);v[1]=H(v[0],v[2])+.025;return v};
   for(let i=0;i<16;i++){let j=(i+1)%16;add([point(outer[i]),point(outer[j]),point(inner[j]),point(inner[i])],tint('#aaa5a5',.8+.17*Math.cos(i*Math.PI/8)),id);}
   continue;
  }
  if(t==='pond'){
   let rim=ring(0,a,b),center=P(0,0,0);center[1]=H(x,z)+.024;
   for(let i=0;i<16;i++){let j=(i+1)%16,q=P(...rim[i]),p=P(...rim[j]);q[1]=H(q[0],q[2])+.025;p[1]=H(p[0],p[2])+.025;add([center,q,p],tint(c,.95+.06*Math.sin(i)),id);}continue;
  }
  if(t==='windmill'&&!w.classic){
   // Tapered round masonry tower, dark cap, projecting axle and four full-length lattice-like sails.
   const base=Math.min(H(x-a,z-b),H(x+a,z-b),H(x-a,z+b),H(x+a,z+b))-.09-y;
   shell([[base,1.04],[0,1.04],[h*.48,.88],[h*.85,.70]],c);shell([[h*.85,.81],[h*.96,.74],[h*1.06,0]],'#5d5750');
   let hub=h*.79,plane=-b*1.03,span=h*.54;box(.055,.055,.10,'#6d5a45',hub-.05);
   face([[-.045,0,hub-.045],[.045,0,hub-.045],[.045,plane-.03,hub-.045],[-.045,plane-.03,hub-.045]],'#675947');
   face([[-.05,plane-.035,hub-.05],[.05,plane-.035,hub-.05],[.05,plane-.035,hub+.05],[-.05,plane-.035,hub+.05]],'#554a3b');
   for(let k=0;k<4;k++){let q=k*Math.PI/2+.62,du=Math.cos(q),dy=Math.sin(q),v=(rad,side,dep=0)=>[du*rad-dy*side,plane-.04+dep,hub+dy*rad+du*side];
    let a0=v(.045,-.025),a1=v(span,-.025),a2=v(span,.025),a3=v(.045,.025);face([a0,a1,a2,a3],'#625345');face([a0,a1,v(span,-.025,.035),v(.045,-.025,.035)],'#b9ac96');
    let lo=span*.27,hi=span*.98,width=span*.20;face([v(lo,.025),v(hi,.025),v(hi,width),v(lo,width*.82)],'#eee4cb');face([v(hi,.025),v(hi,width),v(hi,width,.035),v(hi,.025,.035)],'#b5a58e');
    for(let j=1;j<=4;j++){let d=lo+(hi-lo)*j/5;face([v(d,.025,-.002),v(d+.009,.025,-.002),v(d+.009,width,-.002),v(d,width,-.002)],'#9b8c74');}
   }
   face([[-.05,-b*1.02,0],[.05,-b*1.02,0],[.05,-b*1.02,.21],[-.05,-b*1.02,.21]],'#51483c');continue;
  }
  if(t==='tower'&&lookout){
   // Four splayed legs with cross bracing, a railed platform and a small roofed cabin, on the same footprint.
   const timber='#8a6a48',dark='#5f4630',deck='#9b8c74',base=Math.min(H(x-a,z-b),H(x+a,z-b),H(x-a,z+b),H(x+a,z+b))-.05-y,top=h*.68;
   const beam=(p,q,wd,col)=>{let d=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],L=hyp(...d)||1;d=d.map(v=>v/L);let e1=Math.abs(d[2])>.9?[1,0,0]:[d[1],-d[0],0],m=hyp(...e1)||1;e1=e1.map(v=>v/m);let e2=[d[1]*e1[2]-d[2]*e1[1],d[2]*e1[0]-d[0]*e1[2],d[0]*e1[1]-d[1]*e1[0]];
    const c=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([s1,s2])=>[0,1,2].map(k=>(s1*e1[k]+s2*e2[k])*wd));
    for(let i=0;i<4;i++){let j=(i+1)%4;face([[p[0]+c[i][0],p[1]+c[i][1],p[2]+c[i][2]],[p[0]+c[j][0],p[1]+c[j][1],p[2]+c[j][2]],[q[0]+c[j][0],q[1]+c[j][1],q[2]+c[j][2]],[q[0]+c[i][0],q[1]+c[i][1],q[2]+c[i][2]]],tint(col,[.92,1,.80,.86][i]))}};
   const leg=(su,sv,k)=>{let f=1.04-.40*(k-base)/(top-base);return [su*a*f,sv*b*f,k]};
   const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
   for(let [su,sv] of corners)beam(leg(su,sv,base),leg(su,sv,top),.022,timber);
   for(let i=0;i<4;i++){let [u1,v1]=corners[i],[u2,v2]=corners[(i+1)%4],k1=base+(top-base)*.08,k2=top*.48,k3=top*.92;
    beam(leg(u1,v1,k1),leg(u2,v2,k2),.011,dark);beam(leg(u2,v2,k1),leg(u1,v1,k2),.011,dark);
    beam(leg(u1,v1,k2),leg(u2,v2,k3),.011,dark);beam(leg(u2,v2,k2),leg(u1,v1,k3),.011,dark);
    beam(leg(u1,v1,k2),leg(u2,v2,k2),.010,dark);}
   const pa=a*.92,pb=b*.92;box(pa,pb,.03,deck,top);
   for(let [su,sv] of corners)beam([su*pa,sv*pb,top+.03],[su*pa,sv*pb,top+.12],.008,timber);
   for(let i=0;i<4;i++){let [u1,v1]=corners[i],[u2,v2]=corners[(i+1)%4];beam([u1*pa,v1*pb,top+.11],[u2*pa,v2*pb,top+.11],.008,timber)}
   const ha=a*.56,hb=b*.56,hut=.17;box(ha,hb,hut,c,top+.03);
   for(let side=0;side<4;side++){let span=side%2?hb:ha,dep=side%2?ha:hb,wall=(u,k)=>side===0?[u,-dep-.005,k]:side===1?[dep+.005,u,k]:side===2?[u,dep+.005,k]:[-dep-.005,u,k];face([wall(-span*.7,top+.10),wall(span*.7,top+.10),wall(span*.7,top+.16),wall(-span*.7,top+.16)],'#485f70')}
   const rt=top+.03+hut,ra=a*.78,rb=b*.78,apex=[0,0,rt+.15],eave=[[-ra,-rb,rt],[ra,-rb,rt],[ra,rb,rt],[-ra,rb,rt]];
   for(let i=0;i<4;i++)face([eave[i],eave[(i+1)%4],apex],tint('#5d5750',[.86,1,.78,.92][i]));
   face(eave,tint('#5d5750',.7));
   continue;
  }
  if(t==='habitat'){box(a*.8,b*.8,.12,'#7c858f');shell([[.1,1],[.22,.94],[.34,.72],[h,.0]],c);box(.085,.08,.16,'#8b9cac',.02);continue}
  if(t==='solar'){box(.035,.035,h*.65,'#a8a6a2');face([[-a,-b,h*.65],[a,-b,h*.65],[a,b,h],[-a,b,h]],c);for(let i=1;i<5;i++){let u=-a+2*a*i/5;face([[u,-b,h*.65+.003],[u+.008,-b,h*.65+.003],[u+.008,b,h+.003],[u,b,h+.003]],'#a5bbd7')}continue}
  if(t==='antenna'){box(.10,.10,.10,'#9b9da4');box(.023,.023,h,c);shell([[h*.70,0],[h*.76,.85],[h*.81,1],[h*.85,.35]],c);cone(.035,h,.12,'#d8bc82',6);continue}
  if(t==='module'){box(a,b,h,c);box(a*.90,b*.90,.035,'#e0e1e3',h);face([[-a*.7,-b-.004,h*.45],[a*.7,-b-.004,h*.45],[a*.7,-b-.004,h*.75],[-a*.7,-b-.004,h*.75]],'#374a65');continue}
  if(['church','warehouse','office','garage'].includes(t)){
   const slate='#505967',trim='#d2c6af',glass='#485f70';
   box(a,b,h,c);
   const pitch=(u,width,rise)=>{
    for(const sign of [-1,1]){
     const e=u+sign*width;
     face([[e,-b,h],[e,b,h],[u,b,h+rise],[u,-b,h+rise]],tint(slate,sign>0?1:.8));
     face([[u-width,sign*b,h],[u+width,sign*b,h],[u,sign*b,h+rise]],c);
    }
   };
   if(t==='church'){
    pitch(0,a,.21);
    box(.144,.144,.64,c,.48);box(.159,.159,.038,trim,1.12);
    const eaves=[[-.164,-.164],[.164,-.164],[.164,.164],[-.164,.164]];
    for(let i=0;i<4;i++)face([[...eaves[i],1.158],[...eaves[(i+1)%4],1.158],[0,0,1.58]],slate);
   }else if(t==='warehouse'){
    for(const sign of [-1,1])pitch(sign*a/2,a/2,.15);
   }else box(a*1.02,b*1.02,.035,slate,h);
   for(let side=0;side<4;side++){
    const span=side%2?b:a;
    const pt=(u,k,d=.006)=>side===0?[u,-b-d,k]:side===1?[a+d,u,k]:side===2?[u,b+d,k]:[-a-d,u,k];
    const panel=(u,width,y,height,col,d)=>face([pt(u-width,y,d),pt(u+width,y,d),pt(u+width,y+height,d),pt(u-width,y+height,d)],col);
    if(t==='office'){
     for(let j=0;j<4;j++){
      const k=.082+j*.23;
      panel(0,span-.04,k,.14,glass);
      panel(0,span-.025,k-.014,.014,trim,.009);
      for(let i=-2;i<=2;i++)panel(i*span*.32,.007,k,.14,trim,.01);
     }
     if(side%2===0){
      panel(0,.095,.006,.23,trim,.013);panel(0,.083,.007,.215,glass,.015);
      panel(0,.005,.007,.215,trim,.018);
      face([pt(-.14,.25),pt(.14,.25),pt(.14,.25,.08),pt(-.14,.25,.08)],slate);
     }
    }else if(t==='church'){
     for(let i=-1;i<=1;i++){
      const u=i*span*.61,y=.135;
      if(!i&&side%2===0){
       panel(0,.096,.006,.286,trim);
       panel(0,.079,.006,.265,'#6b5143',.01);
       panel(0,.004,.006,.265,'#554a3b',.012);
       for(const k of [.066,.219])panel(0,.077,k,.009,'#554a3b',.013);
       face([pt(-.096,.292),pt(.096,.292),pt(0,.372)],trim);
       continue;
      }
      panel(u,.044,y,.345-y,glass);
      face([pt(u-.044,.345),pt(u+.044,.345),pt(u,.406)],glass);
      panel(u,.004,y,.345-y,trim,.011);
     }
     for(const sign of [-1,1]){
      const u=sign*span*.915;
      panel(u,.021,0,.387,c,.049);
      for(const edge of [u-.021,u+.021])face([pt(edge,0,0),pt(edge,.387,0),pt(edge,.387,.049),pt(edge,0,.049)],c);
      face([pt(u-.021,.387,.049),pt(u+.021,.387,.049),pt(u+.021,.425,0),pt(u-.021,.425,0)],trim);
     }
     panel(0,.063,.85,.175,glass,.15-(side%2?a:b));
     for(let j=0;j<4;j++)panel(0,.063,.86+j*.043,.011,trim,.153-(side%2?a:b));
    }else if(side%2===0){
     const bays=t==='garage'?[0]:[-1,1];
     for(const i of bays){
      const u=i*a*.49,width=a*(i?.33:.8),top=h*.79;
      panel(u,width,.008,top,'#a9b9bd');
      for(let k=.04;k<top;k+=.039)panel(u,width,k,.006,slate,.01);
     }
    }else if(t==='warehouse')panel(0,b*.8,.29,.083,glass);
   }
   continue;
  }
  if(!urban){let base=Math.min(H(x-a,z-b),H(x+a,z-b),H(x-a,z+b),H(x+a,z+b))-.07-y;box(a,b,-base,'#8f8976',base)}box(a,b,h,c);let roof=t==='gable'||t==='cabin',tower=t==='tower';
  if(roof){let rH=h+.20;face([[-a-.035,-b-.035,h],[a+.035,-b-.035,h],[0,-b-.035,rH]],tint(c,.72));face([[-a-.035,b+.035,h],[a+.035,b+.035,h],[0,b+.035,rH]],tint(c,.78));face([[-a-.035,-b-.035,h],[-a-.035,b+.035,h],[0,b+.035,rH],[0,-b-.035,rH]],tint(c,.71));face([[a+.035,-b-.035,h],[a+.035,b+.035,h],[0,b+.035,rH],[0,-b-.035,rH]],tint(c,.89));for(let k=1;k<5;k++){let v=-b+2*b*k/5;face([[-a,v,h+.004],[0,v,rH+.004],[0,v+.008,rH+.004],[-a,v+.008,h+.004]],tint(c,.64))}}
  else if(tower){box(a*1.12,b*1.12,.06,tint(c,.8),h);cone(a*1.33,h+.06,.24,tint(c,.8),4)}else if(t==='windmill'){cone(a*1.3,h,.16,'#655e52',8);for(let k=0;k<4;k++){let q=k*Math.PI/2+.3,du=Math.cos(q),dy=Math.sin(q),u=du*.35,v=dy*.35;face([[0,-b-.025,h*.85],[u,-b-.025,h*.85+v],[u-dy*.07,-b-.025,h*.85+v+du*.07],[-dy*.04,-b-.025,h*.85+du*.04]],'#f1e6cd')}}else{box(a*1.04,b*1.04,.045,tint(c,.83),h)}
  // Visible masonry bands, recessed window frames and a door on each street-facing facade.
  let rows=Math.max(1,Math.floor(h/.26));for(let side=0;side<4;side++){let span=side%2?b:a,dep=side%2?a:b;const wall=(u,k,off=.004)=>side===0?[u,-dep-off,k]:side===1?[dep+off,u,k]:side===2?[u,dep+off,k]:[-dep-off,u,k];let rect=(u,v,k,l,col,off=.005)=>face([wall(u,k,off),wall(v,k,off),wall(v,l,off),wall(u,l,off)],col);
   for(let j=1;j<rows*2+1;j++){let k=h*j/(rows*2+1);rect(-span,span,k,k+.004,tint(c,.90))}
   const shop=o.front==='shop'&&side%2===0;
   if(shop){
    for(const sign of [-1,1]){
     const u=sign*span*.54;
     rect(u-span*.3,u+span*.3,.046,.225,'#485f70',.009);
     rect(u-.005,u+.005,.046,.225,'#a9b9bd',.012);
    }
    for(let i=0;i<7;i++){
     const u=(i-3.5)*span*.24,v=u+span*.24;
     face([wall(u,.284,.011),wall(v,.284,.011),wall(v,.245,.068),wall(u,.245,.068)],i%2?'#eee4cb':c);
    }
   }
   if(o.front==='apartments'&&side%2===0)for(let j=1;j<rows;j++){
    const y=.09+j*(h-.12)/rows,u=.79*span;
    face([wall(-u,y),wall(u,y),wall(u,y,.064),wall(-u,y,.064)],'#d2c6af');
    rect(-u,u,y,y+.014,'#d2c6af',.064);
    rect(-u,u,y+.065,y+.072,'#554a3b',.064);
    for(let i=-3;i<=3;i++)rect(i*u/3-.003,i*u/3+.003,y,y+.069,'#554a3b',.064);
   }
   for(let j=shop?1:0;j<rows;j++)for(let m of [-1,1]){let u=m*span*.48,k=.11+j*(h-.12)/rows,ww=span*.22,hh=Math.min(.13,h*.24);rect(u-ww,u+ww,k,k+hh,'#d2c6af',.007);rect(u-ww+.012,u+ww-.012,k+.013,k+hh-.012,'#485f70',.009);rect(u-.004,u+.004,k+.01,k+hh-.01,'#a9b9bd',.011)}
   if(side===0||side===2)rect(-span*.15,span*.15,0,Math.min(.23,h*.48),'#6b5143',.012);
  }
 }
 // Twin rover tracks are draped inside the existing lunar road, not additional routes.
 if(w.enhanced&&w.type==='moon')for(let rd of w.roads)for(let j=1;j<rd.points.length;j++){
  const a=rd.points[j-1],b=rd.points[j],dx=b[0]-a[0],dz=b[1]-a[1],len=hyp(dx,dz)||1,nx=-dz/len,nz=dx/len;
  for(let side of [-1,1]){const u=side*rd.width*.25,half=.012;drape([[a[0]+nx*(u-half),a[1]+nz*(u-half)],[b[0]+nx*(u-half),b[1]+nz*(u-half)],[b[0]+nx*(u+half),b[1]+nz*(u+half)],[a[0]+nx*(u+half),a[1]+nz*(u+half)]],'#44454d',0,'wheelrut',.010);}
 }
 // Shared map/scene linear features, rendered in Classic and both 3D modes.
 for(let f of w.features||[]){
  const color=f.c;
  const strip=(a,b,width)=>{let dx=b[0]-a[0],dz=b[1]-a[1],l=hyp(dx,dz)||1,ux=-dz/l*width/2,uz=dx/l*width/2;return [[a[0]+ux,a[1]+uz],[b[0]+ux,b[1]+uz],[b[0]-ux,b[1]-uz],[a[0]-ux,a[1]-uz]]};
  const block=(a,b,width,lo,hi,col,kind)=>{let q=strip(a,b,width),P=(p,h)=>[p[0],w.surfaceHeight(p[0],p[1])+h,p[1]];for(let k=0;k<4;k++){let j=(k+1)%4;add([P(q[k],lo),P(q[j],lo),P(q[j],hi),P(q[k],hi)],tint(col,k%2?.86:.96),f.id,kind)}add(q.map(p=>P(p,hi)),tint(col,1.08),f.id,kind)};
  if(f.kind==='stream'){
   for(let j=1;j<f.points.length;j++){let a=f.points[j-1],b=f.points[j];drape(strip(a,b,f.width+.035),'#736d54',f.id,'streambank',.009);drape(strip(a,b,f.width),'#528c9c',f.id,'stream',.014)}
   for(let p of f.points){let ring=(rad)=>Array.from({length:10},(_,i)=>[p[0]+rad*Math.cos(i*Math.PI/5),p[1]+rad*Math.sin(i*Math.PI/5)]);drape(ring((f.width+.035)/2),'#736d54',f.id,'streambank',.009);drape(ring(f.width/2),'#528c9c',f.id,'stream',.014)}
  }else if(f.kind==='bridge'){
   const [a,b]=f.points,dx=b[0]-a[0],dz=b[1]-a[1],l=hyp(dx,dz),P=(u,v)=>[a[0]+dx*u-dz/l*v,a[1]+dz*u+dx/l*v];
   const deck=strip(a,b,f.width),top=Math.max(...deck.map(p=>w.surfaceHeight(...p)),w.surfaceHeight(f.x,f.z))+.036;
   for(let k=0;k<9;k++){let q=strip(P(k/9,0),P((k+.94)/9,0),f.width),hi=q.map(p=>[p[0],top,p[1]]);add(hi,tint(color,.88+.14*(k%3)/2),f.id,'bridge');}
   for(let sign of [-1,1]){let a0=P(0,sign*f.width*.47),b0=P(1,sign*f.width*.47),q=strip(a0,b0,.018);for(let k=0;k<4;k++){let j=(k+1)%4;add([[q[k][0],top+.065,q[k][1]],[q[j][0],top+.065,q[j][1]],[q[j][0],top+.085,q[j][1]],[q[k][0],top+.085,q[k][1]]],color,f.id,'bridge')}for(let u of [0,.5,1]){let p=P(u,sign*f.width*.47);block([p[0]-.008,p[1]],[p[0]+.008,p[1]],.018,0,top-w.surfaceHeight(...p)+.085,color,'bridge')}}
  }else{
   for(let j=1;j<f.points.length;j++){let a=f.points[j-1],b=f.points[j],len=hyp(b[0]-a[0],b[1]-a[1]),N=Math.ceil(len/(f.kind==='wall'?.075:.16)),P=u=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];
    if(f.kind==='wall'){for(let k=0;k<N;k++){let A=P(k/N),B=P((k+.96)/N),shade=tint(color,.83+.20*((k*17+j*7)%11)/10);block(A,B,f.width,-.025,f.height*.56,shade,'wall');block(P((k+.13)/N),P(Math.min(1,(k+1.1)/N)),f.width*.78,f.height*.49,f.height*(.87+.12*(k%3)/2),tint(shade,1.04),'wall')}}
    else{for(let k=0;k<=N;k++){let p=P(k/N);block([p[0]-.012,p[1]],[p[0]+.012,p[1]],.024,-.02,f.height,'#765a3f','fence')}for(let h of [.036,.078])block(a,b,.016,h,h+.017,'#87724f','fence')}
   }
  }
 }
 // A conservative visibility envelope accounts for the larger enhanced tree crowns.
 if(w.enhanced&&w.type==='forest'){
  const extra=[];for(let o of w.objects.filter(o=>o.t==='tree'||o.t==='pine')){
   const y=H(o.x,o.z),rad=o.a*1.03,h=o.h,pine=o.t==='pine',rings=pine?[[.24,.76],[.45,.76],[.65,.47],[.85,.23],[1,0]]:[[.39,.57],[.57,1],[.74,.88],[.90,.53],[1,0]];
   for(let j=1;j<rings.length;j++)for(let k=0;k<10;k++){let v=(ring,i)=>[o.x+Math.cos(i*Math.PI/5)*rad*ring[1],y+h*ring[0],o.z+Math.sin(i*Math.PI/5)*rad*ring[1]],pts=[v(rings[j-1],k),v(rings[j-1],k+1),v(rings[j],k+1),v(rings[j],k)];extra.push({v:pts,id:o.id,c:o.c,center:pts.reduce((a,p)=>a.map((x,i)=>x+p[i]/4),[0,0,0])})}
  }w.validationFaces=w.faces.concat(extra);
 }
}
function clip(v){let out=[],near=.045;for(let i=0;i<v.length;i++){let a=v[i],b=v[(i+1)%v.length],ai=a[2]>=near,bi=b[2]>=near;if(ai)out.push(a);if(ai!==bi){let t=(near-a[2])/(b[2]-a[2]);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near])}}return out}
function render(ctx,W,H,w,p,mask=false){
 let [dx,dz]=vec(p.dir),rx=-dz,rz=dx,cy=w.H(p.px,p.pz)+(w.type==='urban'?.23:.25),focus=W*.40,hor=H*.43;
 // A depth buffer, rather than painter ordering, keeps road surfaces and facades in front of the correct terrain.
 let image=ctx.createImageData(W,H),data=image.data,depth=new Float32Array(W*H),groundPixels=mask?null:new Uint8Array(W*H),sky=rgb(w.sky),haze=rgb(w.type==='moon'?'#101523':'#e8e7d6'),land=rgb(mix(w.ground,w.type==='moon'?'#9c989a':'#e8e7d6',.27));
 for(let y=0;y<H;y++){let t=clamp(y/(H*.67),0,1),c=mask?[0,0,0]:y<hor?sky.map((v,k)=>v+(haze[k]-v)*t):land;for(let x=0;x<W;x++){let i=(y*W+x)*4;data[i]=c[0];data[i+1]=c[1];data[i+2]=c[2];data[i+3]=255;}}
 function tri(a,b,c,color,groundKind){let x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(H-1,Math.ceil(Math.max(a[1],b[1],c[1])));let det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(det)<1e-7||x1<x0||y1<y0)return;let ia=1/det;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let u=((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))*ia,v=((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))*ia;if(u<-.00001||v<-.00001||u+v>1.00001)continue;let z=u*a[2]+v*b[2]+(1-u-v)*c[2],k=y*W+x;if(z<=depth[k]+1e-7)continue;depth[k]=z;if(groundPixels)groundPixels[k]=groundKind;let i=k*4;data[i]=color[0];data[i+1]=color[1];data[i+2]=color[2];}}
 for(let o of (mask&&w.validationFaces?w.validationFaces:w.faces)){let dd=(o.center[0]-p.px)*dx+(o.center[2]-p.pz)*dz;if(dd<-.65)continue;let v=o.v.map(q=>[(q[0]-p.px)*rx+(q[2]-p.pz)*rz,q[1]-cy,(q[0]-p.px)*dx+(q[2]-p.pz)*dz]);if(v.every(q=>q[2]<.045))continue;v=clip(v);if(v.length<3)continue;let a=v.map(q=>[W/2+q[0]*focus/q[2],hor-q[1]*focus/q[2],1/q[2]]);if(a.every(q=>q[0]<0)||a.every(q=>q[0]>W)||a.every(q=>q[1]<0)||a.every(q=>q[1]>H))continue;let color=mask?(o.id?[(o.id*37)%251+1,(o.id*71)%251+1,(o.id*113)%251+1]:[0,0,0]):rgb(mix(o.c,w.type==='moon'?'#929099':'#d6ddd6',clamp((dd-1)*(w.type==='moon'?.004:.028),0,.25)));for(let j=1;j<a.length-1;j++)tri(a[0],a[j],a[j+1],color,o.kind==='terrain'||o.kind==='grass'?1:o.kind==='track'||o.kind==='road'?2:0);}
 if(mask){for(let y=Math.ceil(hor);y<H;y++)for(let x=0;x<W;x++){let k=y*W+x;if(depth[k]===0){data[k*4]=255;data[k*4+1]=255;data[k*4+2]=255;}}}else{for(let y=0;y<H;y++)for(let x=0;x<W;x++){let k=y*W+x;if(depth[k]===0)continue;let v=((x*17+y*31+(x*y)%13)%9)-4;
   if(groundPixels[k]){let d=1/depth[k],side=(x+.5-W/2)*d/focus,xx=p.px+dx*d+rx*side,zz=p.pz+dz*d+rz*side;
    let broad=Math.sin(xx*12.3+Math.sin(zz*9.7)*1.4)*Math.cos(zz*14.1+Math.sin(xx*7.9)),grain=(Math.imul(Math.floor(xx*390),73856093)^Math.imul(Math.floor(zz*390),19349663))>>>0;
    v+=broad*(groundPixels[k]===1?5:2)+((grain%19)-9)*Math.min(1,1.4/d);
   }for(let c=0;c<3;c++)data[k*4+c]=clamp(data[k*4+c]+v,0,255);}}
 if(!mask&&w.type==='moon'){for(let j=0;j<42;j++){let x=Math.floor((j*91.17+23)%W),y=Math.floor((j*j*19.7+7)%(H*.42)),k=y*W+x;if(!depth[k]){let i=k*4;data[i]=data[i+1]=data[i+2]=170+j%65;}}}ctx.putImageData(image,0,0);
}
const thumb=document.createElement('canvas');thumb.width=100;thumb.height=60;const tc=thumb.getContext('2d',{willReadFrequently:true});
function signature(w,p){render(tc,100,60,w,p,true);let data=tc.getImageData(0,0,100,60).data,ids=new Map(w.objects.concat(w.features||[]).map(o=>[(((o.id*37)%251+1)<<16)|(((o.id*71)%251+1)<<8)|((o.id*113)%251+1),o])),counts=new Map();let blank=0;for(let i=0;i<6000;i++){if(data[i*4]===255&&data[i*4+1]===255&&data[i*4+2]===255)blank++;let o=ids.get((data[i*4]<<16)|(data[i*4+1]<<8)|data[i*4+2]);if(!o)continue;let a=counts.get(o.id)||{o,n:0,x:0};a.n++;a.x+=i%100;counts.set(o.id,a)}
 // Keep a tree's crown if it serves as a landmark from any checked bearing.
 // Record this after counting so seasonal detail never changes map selection.
 for(const {o,n} of counts.values())if(o.t==='tree'&&n/6000>=.009)o.keepCrown=true;
 let all=[...counts.values()].map(a=>({key:a.o.t+'/'+a.o.c,color:a.o.c,t:a.o.t,area:a.n/6000,x:a.x/a.n/100,depth:hyp(a.o.x-p.px,a.o.z-p.pz)})),visible=all.filter(a=>a.area>=.009).sort((a,b)=>b.area-a.area),distinct=new Set(visible.map(a=>a.key));let spread=visible.length?Math.max(...visible.map(a=>a.x))-Math.min(...visible.map(a=>a.x)):0,depths=visible.map(a=>a.depth);return{...p,visible,ok:visible.length>=3&&distinct.size>=3&&visible[0].area<.32&&blank<600&&spread>.40&&Math.max(...depths)-Math.min(...depths)>.75}}
function contrast(a,b){let unused=b.visible.slice(),miss=0;for(let f of a.visible){let j=unused.findIndex(g=>g.key===f.key&&Math.abs(g.x-f.x)<.15&&Math.abs(Math.log((g.area+.003)/(f.area+.003)))<.85);if(j>=0)unused.splice(j,1);else if(f.area>.015)miss++}return miss}
function verify(w,dirs=[0,1,2,3]){let views=[];for(let p of w.positions)for(let dir of dirs)views.push(signature(w,{...p,dir}));return views.filter(a=>a.ok&&views.every(b=>a===b||contrast(a,b)>=2))}
let world,pool=[],target,selected,heading,streak=0,num=0,used=new Set(),locked=false,busy=false,daily=opts.mode!=='random',guesses=0;
// Dailies before this date keep their original rules, views and validation, so archive results stay valid.
const seedDay=(opts.seed||'').match(/^Puzzle Pocket\/grid\/v1\/(\d{4}-\d{2}-\d{2})\//)?.[1],fresh=!seedDay||seedDay>='2026-12-17',scored=fresh,tier=opts.n<=6?0:opts.n<=8?1:2,DIRS=fresh&&tier===2?[0,.5,1,1.5,2,2.5,3,3.5]:[0,1,2,3],VIEWS=5;
let results=[],look=0,looked=false;
const LABELS={church:"church",warehouse:"warehouse",office:"office",garage:"garage",cabin:'cabin',tower:'tower',windmill:'windmill',tree:'broadleaf tree',pine:'pine',rock:'rock',pond:'pond',habitat:'habitat dome',module:'module',solar:'solar array',antenna:'antenna',crater:'crater',flat:'flat-roofed building',gable:'pitched-roof building',stream:'stream',bridge:'bridge',wall:'stone wall',fence:'fence'};
// Keep issued daily maps and in-progress games on their original generator.
const districts=opts.type==='urban'&&(opts.progress?.target?!!opts.progress.districts:!seedDay||seedDay>='2026-12-18');
const town=districts&&(opts.progress?.target?!!opts.progress.town:!seedDay||seedDay>='2026-12-19');
const label=t=>t==='tower'&&opts.type==='forest'?'watchtower':t==='tree'&&opts.type==='urban'?'tree':LABELS[t]||t;
if(DIRS.length===8)$('dirs').innerHTML=['↑ N','↗ NE','→ E','↘ SE','↓ S','↙ SW','← W','↖ NW'].map((t,i)=>'<button data-d="'+i/2+'">'+t+'</button>').join('');
if(fresh){S.parentElement.querySelector('.g2-stylebar').insertAdjacentHTML('beforebegin','<div class="lookbar" id="g2-look"><button id="g2-lookl">↶ Look left</button><button id="g2-lookf">Face forward</button><button id="g2-lookr">Look right ↷</button></div>');}
if(scored){host.querySelector('#gr2 .top .muted').textContent='Five views · up to 3 points each';host.querySelector('#gr2 details p').textContent='Choose a white dot and the direction the camera faces. Each of the five views scores up to 3 points: 2 for the right square (1 if you are one square away) and 1 for the right bearing. Looking around costs 1 point on that view. Return to Face forward before confirming your original bearing. After each answer the map shows your guess and the answer. Dots are exact camera positions within their reference squares, and every view is screened so only one position and bearing match it.';}
else if(fresh)host.querySelector('#gr2 details p').textContent+=' Look left or right if you are stuck. Return to Face forward to answer.'+(DIRS.length===8?' Surveyor maps use eight compass bearings.':'');
const palette={'#be7760':'terracotta','#c9b080':'ochre','#7498ad':'blue','#9b86a8':'purple','#8aa589':'green','#d4c4af':'cream','#bc946b':'tan','#8798a0':'grey','#af777e':'red'};
function lesson(){
 const guess=signature(world,{...selected,dir:heading});
 const where=f=>f.x<.3?'on the left':f.x>.7?'on the right':'straight ahead';
 const describe=f=>((palette[f.color]||'')+' '+label(f.t)).trim();
 const missing=target.visible.filter(f=>!guess.visible.some(g=>g.key===f.key&&Math.abs(g.x-f.x)<.15));
 const a=missing[0]||target.visible[0];
 if(!a)return '';
 const b=target.visible.filter(f=>f!==a).sort((u,v)=>Math.abs(v.x-a.x)-Math.abs(u.x-a.x))[0];
 const near=f=>f.depth<1.1?' nearby':'';
 let clue='In the forward view, look for the '+describe(a)+near(a)+' '+where(a);
 if(!b)return clue+'.';
 const distance=b.depth>a.depth+.6?'farther away':a.depth>b.depth+.6?'closer':'';
 const side=b.x<a.x?'left':'right';
 return clue+'. '+(describe(a)===describe(b)?'Another ':'The ')+describe(b)+' is '+(distance?distance+' and ':'')+'to its '+side+'.';
}
function scoreText(r){
 if(r.score===3)return 'Spot on: '+ref(target)+' facing '+bname(target.dir)+'. 3 points.';
 let part=r.pos===2?(r.bear?'Right square and bearing':'Right square, but the camera faced '+bname(target.dir)):(r.pos===1?'One square away':'Your square was further away')+(r.bear?', with the right bearing':'');
 return 'The answer is '+ref(target)+' facing '+bname(target.dir)+'. '+part+'. '+r.score+' point'+(r.score===1?'':'s')+(r.looked?' (one spent looking around)':'')+'. '+lesson();
}
function setLook(d){if(!target||locked||busy)return;look=d;if(d)looked=true;
 $('message').textContent=d?'Side view only. Face forward to choose and confirm your bearing.':'Choose the bearing of this forward view.';
 renderScene();refresh();emit();}
if(fresh){$('lookl').onclick=()=>setLook(-1);$('lookr').onclick=()=>setLook(1);$('lookf').onclick=()=>setLook(0);}const active=()=>host.isConnected&&host.querySelector('#g2-map')===M;
const PAD=30,L=460;
function mapSymbol(ctx,o,x,z,s){ctx.save();ctx.translate(x,z);ctx.rotate(o.ang);ctx.fillStyle=o.c;ctx.strokeStyle='#384638';ctx.lineWidth=1;if(['habitat','crater','pond','antenna'].includes(o.t)){ctx.beginPath();ctx.ellipse(0,0,Math.max(2,o.a*s),Math.max(2,o.b*s),0,0,Math.PI*2);ctx.fill();ctx.stroke();if(o.t==='crater'||o.t==='habitat'){ctx.beginPath();ctx.ellipse(0,0,o.a*s*.62,o.b*s*.62,0,0,Math.PI*2);ctx.stroke()}if(o.t==='antenna'){ctx.beginPath();ctx.moveTo(-o.a*s,0);ctx.lineTo(o.a*s,0);ctx.moveTo(0,-o.b*s);ctx.lineTo(0,o.b*s);ctx.stroke()}}else if(['pine','tree','rock'].includes(o.t)){ctx.beginPath();ctx.arc(0,0,Math.max(2,o.a*s),0,Math.PI*2);ctx.fill();ctx.stroke();if(o.t==='pine'){ctx.strokeStyle='#d7e2c1';ctx.beginPath();ctx.moveTo(-o.a*s*.6,0);ctx.lineTo(o.a*s*.6,0);ctx.moveTo(0,-o.a*s*.6);ctx.lineTo(0,o.a*s*.6);ctx.stroke()}}else{ctx.fillRect(-o.a*s,-o.b*s,2*o.a*s,2*o.b*s);ctx.strokeRect(-o.a*s,-o.b*s,2*o.a*s,2*o.b*s);ctx.strokeStyle=tint(o.c,.65);ctx.beginPath();if(['church','warehouse','office','garage'].includes(o.t)){
  const a=o.a*s*.68,b=o.b*s*.68;
  const line=(x,y,u,v)=>{ctx.moveTo(x,y);ctx.lineTo(u,v)};
  ctx.strokeStyle='#283d44';ctx.lineWidth=1.6;
  if(o.t==='church'){line(0,-b,0,b);line(-a,-b*.32,a,-b*.32)}
  if(o.t==='warehouse')for(const sign of [-1,1])line(sign*a*.62,-b,sign*a*.62,b);
  if(o.t==='office'){ctx.rect(-a,-b,2*a,2*b);line(0,-b,0,b);line(-a,0,a,0)}
  if(o.t==='garage')line(-a,0,a,0);
 }else if(o.front){
  for(const k of [-1,1]){
   ctx.moveTo(-o.a*s*.72,k*o.b*s*.57);ctx.lineTo(o.a*s*.72,k*o.b*s*.57);
   if(o.front==='shop'){ctx.moveTo(k*o.a*s*.36,-o.b*s*.57);ctx.lineTo(k*o.a*s*.36,o.b*s*.57)}
  }
 }else if(['cabin','gable'].includes(o.t)){ctx.moveTo(0,-o.b*s);ctx.lineTo(0,o.b*s)}else if(o.t==='windmill'){ctx.moveTo(-o.a*s*1.2,0);ctx.lineTo(o.a*s*1.2,0);ctx.moveTo(0,-o.b*s*1.2);ctx.lineTo(0,o.b*s*1.2)}else if(o.t==='solar'){for(let k=-1;k<=1;k++){ctx.moveTo(k*o.a*s*.5,-o.b*s);ctx.lineTo(k*o.a*s*.5,o.b*s)}}else if(o.t==='tower'){ctx.moveTo(-o.a*s,-o.b*s);ctx.lineTo(o.a*s,o.b*s);ctx.moveTo(-o.a*s,o.b*s);ctx.lineTo(o.a*s,-o.b*s)}else{ctx.rect(-o.a*s*.6,-o.b*s*.6,o.a*s*1.2,o.b*s*1.2)}ctx.stroke()}ctx.restore()}
function pictorialLegend(w){
 let urban=w.type==='urban',el=$('legend');el.replaceChildren();
 let kinds=w.type==='moon'?[['habitat','Habitat'],['module','Module'],['solar','Solar array'],['antenna','Antenna'],['crater','Crater'],['rock','Rock']]:w.type==='forest'?[['cabin','Cabin'],['tower','Watchtower'],['tree','Broadleaf'],['pine','Pine'],['pond','Pond'],['rock','Rock']]:urban?[['church','Church'],['warehouse','Warehouse'],['office','Office'],['garage','Garage'],['flat','Flat roof'],['shop','Shop'],['apartments','Flats with balconies'],['gable','Pitched roof'],['tower','Tower'],['tree','Tree']]:[['cabin','Cabin'],['tower','Tower'],['windmill','Windmill'],['tree','Broadleaf'],['pine','Pine'],['rock','Rock']];
 function item(label,draw){let span=document.createElement('span'),canvas=document.createElement('canvas');canvas.width=44;canvas.height=32;let ctx=canvas.getContext('2d');draw(ctx);span.append(canvas,document.createTextNode(label));el.append(span)}
 for(let [t,label] of kinds){let o=w.objects.find(o=>(o.front||o.t)===t);if(o)item(label,ctx=>mapSymbol(ctx,{...o,ang:0,a:.24,b:.19},22,16,43))}
 item(urban?'Street':'Track',ctx=>{ctx.strokeStyle=urban?'#ddd5be':w.type==='moon'?'#aaa4a2':'#cfb991';ctx.lineWidth=urban?13:6;ctx.beginPath();ctx.moveTo(3,23);ctx.lineTo(40,9);ctx.stroke();if(urban){ctx.strokeStyle='#626e71';ctx.lineWidth=8;ctx.stroke()}});
 if(w.circles?.some(c=>c.island))item('Mini-roundabout',ctx=>{
  for(const [r,c] of [[12,'#626e71'],[4,'#eee8d6']]){ctx.beginPath();ctx.arc(22,16,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill()}
 });
 if(urban)item('Pocket park',ctx=>{ctx.fillStyle='#849b69';ctx.fillRect(8,5,28,22)});
 else item('Contours',ctx=>{ctx.fillStyle=w.type==='moon'?'#aaa5a9':'#96a974';ctx.fillRect(3,2,38,28);ctx.strokeStyle='#586c4c';for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(22,16,5+i*6,3+i*4,-.3,0,Math.PI*2);ctx.stroke()}});
 for(let [kind,label,color] of [['stream','Stream','#55a2bf'],['bridge','Bridge','#b59261'],['wall','Stone wall','#77756c'],['fence','Fence','#765a3f']])if(w.features?.some(f=>f.kind===kind))item(label,ctx=>{ctx.strokeStyle=color;ctx.lineWidth=kind==='bridge'?9:kind==='stream'?5:3;ctx.beginPath();ctx.moveTo(3,23);ctx.lineTo(40,9);ctx.stroke()});
 item('Viewpoint',ctx=>{ctx.beginPath();ctx.arc(22,16,5,0,Math.PI*2);ctx.fillStyle='#fffbea';ctx.fill();ctx.strokeStyle='#233e33';ctx.stroke()});
}
function drawMap(){if(!world)return;let w=world,n=w.n,s=L/n;const P=(x,z)=>[PAD+x*s,PAD+z*s];mc.fillStyle='#1d3029';mc.fillRect(0,0,520,520);mc.save();mc.beginPath();mc.rect(PAD,PAD,L,L);mc.clip();let maxH=Math.max(...Array.from({length:30},(_,i)=>Array.from({length:30},(_,j)=>w.H(i*n/30,j*n/30))).flat());if(w.type==='urban'){mc.fillStyle=w.ground;mc.fillRect(PAD,PAD,L,L);for(let a of w.surfaces){mc.fillStyle=a.c;mc.fillRect(...P(a.x0,a.z0),(a.x1-a.x0)*s,(a.z1-a.z0)*s)}}else for(let z=0;z<n;z+=.12)for(let x=0;x<n;x+=.12){let h=w.H(x,z),sl=w.H(x+.1,z+.1)-h;mc.fillStyle=w.type==='urban'?'#a3af88':tint(w.type==='moon'?'#aaa5a9':w.type==='forest'?(w.classic?'#8d9b67':'#60784e'):w.classic?'#96a974':'#b4a779',clamp(.78+h/(maxH||1)*.30+sl*1.5,.68,1.2));mc.fillRect(...P(x,z),s*.135,s*.135);}
 if(w.type!=='urban'){mc.strokeStyle='#586c4c85';mc.lineWidth=.8;mc.beginPath();for(let z=0;z<n;z+=.10)for(let x=0;x<n;x+=.10){let q=[[x,z],[x+.1,z],[x+.1,z+.1],[x,z+.1]],h=q.map(p=>w.H(...p)),lo=Math.min(...h),hi=Math.max(...h);for(let v=Math.ceil(lo/.2)*.2;v<hi;v+=.2){let p=[];for(let i=0;i<4;i++){let j=(i+1)%4;if((h[i]<v)!==(h[j]<v)){let t=(v-h[i])/(h[j]-h[i]);p.push([q[i][0]+(q[j][0]-q[i][0])*t,q[i][1]+(q[j][1]-q[i][1])*t])}}if(p.length>=2){mc.moveTo(...P(...p[0]));mc.lineTo(...P(...p[1]))}if(p.length===4){mc.moveTo(...P(...p[2]));mc.lineTo(...P(...p[3]))}}}mc.stroke()}
 function road(rd,width,col){mc.beginPath();rd.points.forEach((p,i)=>i?mc.lineTo(...P(...p)):mc.moveTo(...P(...p)));mc.lineWidth=width*s;mc.strokeStyle=col;mc.lineJoin='round';mc.lineCap='round';mc.stroke()}
 // Paint every pavement first so the kerbs stop at T-junctions.
 if(w.type==='urban')for(const rd of w.roads)road(rd,rd.width+.16,'#ddd5be');
 for(let rd of w.roads){road(rd,rd.width,w.type==='urban'?'#626e71':w.type==='moon'?'#aaa4a2':'#cfb991')}
 for(const {p,r,island} of w.circles||[]){
  const dot=(radius,color)=>{mc.fillStyle=color;mc.beginPath();mc.arc(...P(...p),s*radius,0,Math.PI*2);mc.fill()};
  dot(r,'#626e71');if(island)dot(.102,'#eee8d6');
 }
 for(let f of w.features||[]){if(f.kind==='stream')road(f,f.width+.035,'#6d745b');road(f,f.width,f.kind==='stream'?'#55a2bf':f.kind==='bridge'?'#b59261':f.kind==='fence'?'#765a3f':'#77756c');if(f.kind==='bridge')road(f,f.width*.57,'#dec293')}
 for(let o of w.objects)mapSymbol(mc,o,...P(o.x,o.z),s);
 mc.strokeStyle='#243d3b70';mc.lineWidth=1;for(let i=0;i<=n;i++){mc.beginPath();mc.moveTo(...P(i,0));mc.lineTo(...P(i,n));mc.moveTo(...P(0,i));mc.lineTo(...P(n,i));mc.stroke()}
 for(let p of w.positions){mc.fillStyle='#fffbea';mc.strokeStyle='#233e33';mc.lineWidth=1;mc.beginPath();mc.arc(...P(p.px,p.pz),Math.max(3,s*.045),0,Math.PI*2);mc.fill();mc.stroke()}
 function arrow(p,d,col){let [x,z]=P(p.px,p.pz),[dx,dz]=vec(d);mc.strokeStyle=col;mc.lineWidth=3;mc.strokeRect(...P(p.x,p.z),s,s);mc.fillStyle=col;mc.beginPath();mc.moveTo(x+dx*s*.34,z+dz*s*.34);mc.lineTo(x-dx*s*.15-dz*s*.15,z-dz*s*.15+dx*s*.15);mc.lineTo(x-dx*s*.15+dz*s*.15,z-dz*s*.15-dx*s*.15);mc.closePath();mc.fill()}
 if(selected){if(heading!==null)arrow(selected,heading,'#ffed9b');else{mc.strokeStyle='#ffed9b';mc.lineWidth=3;mc.strokeRect(...P(selected.x,selected.z),s,s)}}if(locked&&target)arrow(target,target.dir,'#aaf4a4');if(locked&&target&&selected&&ref(selected)!==ref(target)){mc.setLineDash([6,5]);mc.strokeStyle='#ffed9b';mc.lineWidth=2;mc.beginPath();mc.moveTo(...P(selected.px,selected.pz));mc.lineTo(...P(target.px,target.pz));mc.stroke();mc.setLineDash([])}mc.restore();mc.fillStyle='#e0e9df';mc.textAlign='center';mc.textBaseline='middle';mc.font='bold 13px system-ui';for(let i=0;i<n;i++){mc.fillText(String.fromCharCode(65+i),PAD+(i+.5)*s,14);mc.fillText(i+1,14,PAD+(i+.5)*s)}
}
function refresh(){ $('pips').innerHTML=scored?Array.from({length:VIEWS},(_,i)=>{let r=results[i];return '<span class="pip '+(r?r.score===3?'ok':r.score?'part':'miss':'')+'">'+(r?r.score:i+1)+'</span>'}).join(''):[0,1,2].map(i=>'<span class="pip '+(i<streak?'ok':'')+'">'+(i<streak?'✓':i+1)+'</span>').join('');$('selection').textContent=selected?ref(selected)+(heading===null?' · Choose bearing':' · Facing '+bname(heading)):'Select a white-dot location.';
 if(fresh){let bar=$('look');bar.hidden=!target||locked||(scored&&results.length>=VIEWS);let cost=scored&&!looked?' (−1)':'';$('lookl').textContent='↶ Look left'+cost;$('lookr').textContent='Look right ↷'+cost;$('lookf').disabled=!look;$('lookl').disabled=busy||look===-1;$('lookr').disabled=busy||look===1;$('view').textContent='View '+num+(scored?' of '+VIEWS:'')+(look?' · looking '+(look<0?'left':'right'):'');}$('dirs').querySelectorAll('button').forEach(b=>{b.disabled=busy||locked||!!look;b.classList.toggle('active',heading===Number(b.dataset.d))});$('confirm').disabled=busy||locked||!!look||!selected||heading===null;$('confirm').hidden=locked;$('next').hidden=!locked;$('next').textContent=scored?(results.length>=VIEWS?'Done →':'Next view →'):streak===3?'New map →':'Next view →';drawMap()}

// The former Photo lab button never persisted a choice, so an old
// Classic setting may be stale. Keep explicit choices in the new selector.
const styleKey='puzzle-pocket-grid-view-mode-v2';
const styles=['classic','realistic','photographic'];
let viewStyle='photographic';
try{
 const saved=localStorage.getItem(styleKey);
 if(styles.includes(saved))viewStyle=saved;
 else if(!saved&&localStorage.getItem('puzzle-pocket-grid-view-mode')==='realistic')viewStyle='realistic';
}catch{}
let renderFailed=false,renderSerial=0;
function styleButtons(){
 for(const m of styles){
  const b=$(m);
  b.classList.toggle('active',viewStyle===m);
  b.setAttribute('aria-pressed',String(viewStyle===m));
 }
}
function renderScene(){
 if(!world||!target||!active())return;
 const serial=++renderSerial,w=world,t0=target,l0=look,p=look?{...target,dir:((target.dir+look)%4+4)%4}:target,mode=viewStyle,status=$('render-status');
 const valid=()=>active()&&serial===renderSerial&&world===w&&target===t0&&look===l0&&viewStyle===mode;
 styleButtons();status.title='';
 // Show a complete playable view immediately; upgrade in place if Three.js loads.
 if(S.width!==720||S.height!==420){S.width=720;S.height=420;}render(S.getContext('2d'),720,420,w,p);
 if(mode==='classic'){status.textContent='Classic · original view';return;}
 function fallback(){
  if(!valid())return;
  if(!renderFailed){try{if(window.GridReferenceRealistic?.render(S,w,p)){status.textContent='Realistic · built-in WebGL fallback';return;}}catch(e){console.warn('Grid Reference: WebGL fallback unavailable',e)}renderFailed=true;}
  status.textContent='3D rendering unavailable · using Classic';
 }
 if(!window.GridReferenceThree?.render){fallback();return;}
 status.textContent=mode==='photographic'?'Loading photographic materials · Classic view ready':'Loading 3D renderer · Classic view ready';
 Promise.resolve().then(()=>window.GridReferenceThree.render(S,w,p,valid,mode==='photographic')).then(ok=>{
  if(!valid())return;if(ok){const n=Number(S.dataset.photoMaterials)||0,total=Number(S.dataset.photoExpected)||0;status.textContent=mode==='realistic'?'Realistic · procedural materials':n>0?'Photographic · '+n+'/'+total+' materials (Poly Haven)':'Photographic unavailable · using procedural materials';status.title=mode==='photographic'?(S.dataset.photoErrors||''):'';if(S.dataset.climate)status.textContent+=' · '+S.dataset.climate;try{const a=JSON.parse(S.dataset.landmarkAudit||'null');if(a){status.title+=(status.title?' · ':'')+'3D visibility: '+a.count+' landmarks';if(!a.ok)status.textContent+=' · limited 3D visibility (Classic available)'}}catch{}}else fallback();
 }).catch(()=>fallback());
}
for(const m of styles)$(m).onclick=()=>{
 viewStyle=m;
 try{localStorage.setItem(styleKey,m)}catch{}
 renderScene();
};
styleButtons();

function next(){let choices=pool.filter(p=>!used.has(ref(p)+'/'+p.dir)&&(!target||ref(p)!==ref(target)));if(!choices.length){used.clear();choices=pool.filter(p=>!target||ref(p)!==ref(target))}
 if(fresh){const seen=new Set([...used].map(k=>k.split('/')[0])),other=choices.filter(p=>!seen.has(ref(p)));if(other.length)choices=other;}
 if(fresh&&tier!==1&&choices.length>3){
  // Explorer draws from the views with the most distinct landmarks; Surveyor from those with the fewest.
  const ease=p=>p.visible.length+new Set(p.visible.map(v=>v.key)).size,key=p=>ref(p)+'/'+p.dir;
  choices=choices.slice().sort((a,b)=>ease(b)-ease(a)||(key(a)<key(b)?-1:1));const k=Math.max(3,Math.ceil(choices.length*.6));choices=tier===0?choices.slice(0,k):choices.slice(-k);
 }
 target=pick(rng(world.seed+'/view/'+num),choices);used.add(ref(target)+'/'+target.dir);num++;locked=false;selected=null;heading=null;look=0;looked=false;renderScene();$('view').textContent='View '+num;$('message').textContent='Identify the location and direction using the visible landmarks.';refresh();emit()}
function emit(){if(!active()||!target)return;opts.onProgress?.({...(districts?{districts:true,town}:{}),num,streak,guesses,locked,selected:selected?ref(selected):null,heading,target:ref(target)+'/'+target.dir,used:[...used],...(fresh?{look,looked,results,scored,done:scored&&results.length>=VIEWS,score:results.reduce((a,r)=>a+r.score,0),looks:results.filter(r=>r.looked).length+(looked&&!locked?1:0)}:{})});}
function newMap(){
 if(busy||!active())return;busy=true;locked=false;selected=null;heading=null;target=null;num=streak=guesses=0;used.clear();results=[];look=0;looked=false;
 let n=opts.n,type=opts.type,seed=opts.seed;
 $('meta').textContent='Generating and checking viewpoints…';$('message').textContent='';refresh();
 setTimeout(()=>{if(!active())return;try{
  // Keep issued maps stable. On scored maps, never trade a fifth square
  // for more bearings on the same four squares.
  pool=[];let best=null;
  for(let k=0;k<(scored?72:18);k++){
   const w=makeWorld(type,n,seed+'/'+type+'/'+n+'/'+k),v=verify(w,DIRS),refs=new Set(v.map(ref)).size;
   if(refs>=(scored?VIEWS:4)){
    if(!fresh||(v.length>=10&&refs>=6)){world=w;pool=v;break;}
    if(!best||refs>best.refs||(refs===best.refs&&v.length>best.v.length))best={w,v,refs};
   }
   if(best&&k>=17)break;
  }
  if(!pool.length&&best){world=best.w;pool=best.v}
  if(!pool.length)throw Error('No suitable map');
  $('meta').textContent=n+' × '+n+' · '+pool.length+' checked views';pictorialLegend(world);busy=false;
  let p=opts.progress;
  if(p&&p.target){let saved=pool.find(v=>ref(v)+'/'+v.dir===p.target);if(saved){target=saved;num=p.num;streak=p.streak;guesses=p.guesses||0;locked=p.locked;used=new Set(p.used||[]);selected=world.positions.find(v=>ref(v)===p.selected)||null;heading=p.heading??null;if(fresh){results=p.results||[];looked=!!p.looked;look=locked?0:p.look||0;}renderScene();$('view').textContent='View '+num;$('message').textContent=scored&&results.length>=VIEWS?'All five views done · '+results.reduce((a,r)=>a+r.score,0)+' of '+3*VIEWS+' points.':streak===3?'Three in a row! Map mastered.':locked?'Answer: '+ref(target)+' facing '+bname(target.dir)+'.':look?'Side view only. Face forward to choose and confirm your bearing.':'Resume your search.';refresh();return;}}
  next();
 }catch(e){busy=false;world=null;$('meta').textContent='No map passed the checks.';$('message').textContent='Return to challenge selection and try another map.';refresh();opts.onError?.(String(e));}},30);
}
M.onclick=e=>{if(!world||locked||busy)return;let r=M.getBoundingClientRect(),x=Math.floor(((e.clientX-r.left)*520/r.width-PAD)/L*world.n),z=Math.floor(((e.clientY-r.top)*520/r.height-PAD)/L*world.n),p=world.positions.find(p=>p.x===x&&p.z===z);if(!p){$('message').textContent='Choose a white-dot square.';return}selected=p;refresh();emit()};$('dirs').querySelectorAll('button').forEach(b=>b.onclick=()=>{heading=Number(b.dataset.d);refresh();emit()});$('confirm').onclick=()=>{if(!target||!selected||heading===null||locked||look)return;locked=true;guesses++;let ok=ref(selected)===ref(target)&&heading===target.dir;
 if(scored){let pos=ref(selected)===ref(target)?2:Math.max(Math.abs(selected.x-target.x),Math.abs(selected.z-target.z))<=1?1:0,bear=heading===target.dir?1:0,r={score:Math.max(0,pos+bear-(looked?1:0)),pos,bear,looked};results.push(r);$('message').textContent=scoreText(r)+(results.length>=VIEWS?' Final score: '+results.reduce((a,q)=>a+q.score,0)+' of '+3*VIEWS+'.':'');}
 else{streak=ok?streak+1:0;$('message').textContent=ok?(streak===3?'Three in a row! Map mastered.':'Correct — '+streak+' of 3.'):'The answer is '+ref(target)+' facing '+bname(target.dir)+'. Streak reset.'+(fresh?' '+lesson():'');}
 refresh();emit()};$('next').onclick=()=>streak===3||(scored&&results.length>=VIEWS)?opts.onNext?.():next();
newMap();
})();

};