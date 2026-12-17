/* On-demand Three.js renderer for Grid Reference.
   Same triangle geometry, camera and puzzle logic; Three.js (self-hosted) loads only when selected. */
(()=>{
'use strict';
// Self-hosted copy of three@0.180.0 so the service worker can cache it for offline play.
const THREE_URL=new URL('./vendor/three/three.module.min.js',document.baseURI).href;
let library=null,pending=null,engine=null,retryAt=0;
function load(){
 if(library)return Promise.resolve(library);
 if(pending)return pending;
 if(Date.now()<retryAt)return Promise.reject(Error('Three.js temporarily unavailable'));
 // Timeout only the caller; a late successful import can still be reused.
 pending=import(THREE_URL).then(t=>{library=t;return t}).catch(e=>{retryAt=Date.now()+15000;throw e}).finally(()=>{pending=null});
 return pending;
}
function timeout(p,ms){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Three.js download timed out')),ms)})]).finally(()=>clearTimeout(timer))}
 function seeded(seed){let h=2166136261;for(let c of seed)h=Math.imul(h^c.charCodeAt(0),16777619);return ()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296}}
// Representative solstices and equinoxes at 51°N. Local solar time,
// independent of the player's clock, time zone and date.
function solarDirection({season,time}){
 const rad=Math.PI/180,lat=51*rad;
 const dec=(season==='summer'?23.44:season==='winter'?-23.44:0)*rad;
 // Aim for 09:00 and 16:00. Short winter days pull both towards noon
 // to keep the sun above the horizon and the landmarks readable.
 const sunset=Math.acos(-Math.tan(lat)*Math.tan(dec));
 const hour=time==='morning'?-Math.min(45*rad,.72*sunset):
            time==='late afternoon'?Math.min(60*rad,.72*sunset):0;
 const meridian=Math.cos(dec)*Math.cos(hour);
 // Unit vector towards the sun in map coordinates (+X east, +Y up, +Z south).
 return {
  x:-Math.cos(dec)*Math.sin(hour),
  y:Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*meridian,
  z:Math.sin(lat)*meridian-Math.cos(lat)*Math.sin(dec)
 };
}
function makeEngine(T){
 const canvas=document.createElement('canvas');
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
 renderer.setPixelRatio(1);renderer.setSize(720,420,false);renderer.setClearColor(0,0);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(2*Math.atan(420/(720*.8))*180/Math.PI,720/420,.045,100);
 // Match the classic camera's asymmetric frustum: horizon at 43% of height.
 camera.setViewOffset(720,420,0,420*.07,720,420);
 const hemi=new T.HemisphereLight(0xd9e9ff,0x9b8c71,1.25),sun=new T.DirectionalLight(0xffedcf,3.05);
 scene.add(hemi,sun,sun.target);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.bias=-.0003;sun.shadow.normalBias=.006;sun.shadow.radius=2;renderer.shadowMap.autoUpdate=false;
 const root=new T.Group();scene.add(root);
 const textures=new Map(),materials=new Map(),photoTextures=new Map(),photoPending=new Map();
 // CC0 scanned materials from Poly Haven, self-hosted in the Pages artifact.
 const photoKinds=["ground","moor","forestfloor","rock","road","asphalt","dust"];
 let disposed=false;
 // A network failure is not permanent: retry on the next view or mode selection.
 const photoErrors=new Map();
 let photoRevision=0,builtPhotoRevision=-1,usePhoto=false,builtPhoto=false;
 function photoWanted(w){
  const kinds=new Set([w.type==='urban'?'ground':w.type==='hills'?'moor':w.type==='forest'?'forestfloor':'dust']);
  if(w.roads.length&&w.type!=='moon')kinds.add(w.type==='urban'?'asphalt':'road');
  if(w.objects.some(o=>o.t==='rock'||o.t==='crater'))kinds.add('rock');
  return [...kinds].filter(k=>photoKinds.includes(k));
 }
 async function loadPhotoMap(kind,part){
  const key=kind+'-'+part,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  let url;
  try{
   const response=await fetch(new URL('./textures/grid-v3/'+key+'.webp?v=1',document.baseURI),{signal:controller.signal,cache:'no-cache'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const blob=await response.blob();
   if(blob.size<1024||!blob.type.startsWith('image/'))throw Error('Not an image response');
   url=URL.createObjectURL(blob);
   const img=await new Promise((resolve,reject)=>{
    const image=new Image(),abort=()=>{image.src='';reject(Error('Image decode timed out'))};
    controller.signal.addEventListener('abort',abort,{once:true});
    image.onload=()=>{controller.signal.removeEventListener('abort',abort);resolve(image)};
    image.onerror=()=>{controller.signal.removeEventListener('abort',abort);reject(Error('WebP decode failed'))};
    image.src=url;
   });
   if(disposed||!img.naturalWidth)throw Error('Renderer disposed or image empty');
   const tex=new T.Texture(img);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());if(part==='diff')tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true;photoErrors.delete(key);return tex;
  }catch(e){const message=controller.signal.aborted?'Download timed out after 30 seconds':String(e.message||e);photoErrors.set(key,message);console.warn('Grid Reference photo',key,message);return null}
  finally{clearTimeout(timer);if(url)URL.revokeObjectURL(url)}
 }
 async function prepare(w){
  await Promise.all(photoWanted(w).map(kind=>{
   if(photoTextures.get(kind))return;
   if(!photoPending.has(kind))photoPending.set(kind,(async()=>{
    // Prioritize albedo: it is the only required map. Optional maps can fail.
    const map=await loadPhotoMap(kind,'diff');
    if(!map||disposed){map?.dispose();return}
    const [normalMap,roughnessMap]=await Promise.all([loadPhotoMap(kind,'nor_gl'),loadPhotoMap(kind,'rough')]);
    if(disposed){map.dispose();normalMap?.dispose();roughnessMap?.dispose();return}
    photoTextures.set(kind,{map,...(normalMap?{normalMap}:{}),...(roughnessMap?{roughnessMap}:{})});
    const old=materials.get(kind+'|photo');if(old){materials.delete(kind+'|photo');old.dispose();}
    photoRevision++;
   })().finally(()=>photoPending.delete(kind)));
   return photoPending.get(kind);
  }));
 }
 let lab=false,builtLab=false;
 let current=null,lost=false,nearDetail=null,contactTexture=null;const envs=new Map();
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
 function texture(kind){
  if(textures.has(kind))return textures.get(kind);
  const stonework=kind==='ashlar',masonry=stonework||kind==='fired';
  const fine=['ground','moor','forestfloor','dust','road','rock'].includes(kind),size=fine?1024:masonry?512:256;
  const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d'),im=ctx.createImageData(size,size);
  let seed=1234567+Array.from(kind).reduce((a,b)=>Math.imul(a,31)+b.charCodeAt(0),0);const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const fields=Array.from({length:16*16},rand);
  function smooth(x,y){let xx=x/16,yy=y/16,i=Math.floor(xx),j=Math.floor(yy),u=xx-i,v=yy-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let g=(a,b)=>fields[(b%16)*16+(a%16)];return (g(i,j)*(1-u)+g(i+1,j)*u)*(1-v)+(g(i,j+1)*(1-u)+g(i+1,j+1)*u)*v}
  // Periodic courses keep both mortar and bump height seamless at UV wraps.
  const courses=[];
  if(masonry){
   for(let y=0;y<256;){
    const height=stonework?Math.min(256-y,256-y<=41?256-y:21+Math.floor(17*rand())):16;
    const count=stonework?4+Math.floor(rand()*3):8;
    const joints=Array.from({length:count},(_,i)=>(i+(stonework?.54:.08)*(rand()-.5))*256/count);
    joints.push(joints[0]+256);
    const course={y,height,joints,offset:stonework?rand()*256:(y%32?16:0),tones:joints.map(()=>rand())};
    for(let j=0;j<height;j++)courses.push(course);
    y+=height;
   }
  }
  const bump=ctx.createImageData(size,size);
  for(let py=0;py<size;py++)for(let px=0;px<size;px++){
   let x=px*256/size,y=py*256/size,n=rand(),s=smooth(x,y),v=205+35*s+18*(n-.5),h=135+70*s+50*(n-.5),q=(py*size+px)*4;
   if(masonry){
    const warp=stonework?2.8:.45,grain=smooth(x*4,y*4)-.5;
    const yy=(y+256+warp*(s-.5+.43*grain))%256,row=courses[Math.floor(yy)];
    const {joints,tones}=row;
    const xx=(x+256+row.offset-joints[0]+warp*grain)%256+joints[0];
    let i=0;while(xx>joints[i+1])i++;
    const joint=Math.min(xx-joints[i],joints[i+1]-xx,yy-row.y,row.y+row.height-yy);
    const edge=T.MathUtils.clamp((joint+(n-.5)*.45-.44)/(stonework?1.8:.85),0,1);
    const face=201+40*tones[i]+(stonework?31:17)*grain+15*(s-.5);
    v=158+(face-158)*edge+26*(n-.5);
    h=84+edge*(96+30*grain+26*tones[i])+18*(n-.5);
   }else if(kind==='brick'){
    let row=Math.floor(y/32),u=(x+(row%2)*32)%64,t=y%32,m=u<2||t<2||u>61||t>29;
    v=m?148:218+23*Math.sin(row*12.3+Math.floor((x+(row%2)*32)/64)*8.1)+25*(n-.5)+18*(s-.5);h=m?60:190+35*(n-.5);
   }else if(kind==='roof'){
    let row=Math.floor(y/32),u=(x+(row%2)*16)%32,t=y%32;
    v=211+20*Math.sin(row*8.31+Math.floor(x/32)*4.7)+20*(n-.5)-45*Math.exp(-t*t/8)-23*Math.exp(-u*u/4);h=130+65*Math.sin(t/32*Math.PI)+18*n;
   }else if(kind==='dust'){let speck=smooth(x*4%256,y*4%256);v=173+43*s+25*speck+45*n;h=95+62*s+44*speck+55*n;}
   else if(kind==='paving'){let u=x%64,t=y%64;v=(u<2||t<2)?150:205+25*s+15*n;h=(u<2||t<2)?75:180+25*n;}
   else if(kind==='solar'){let u=x%32,t=y%64;v=(u<1||t<1)?235:170+34*s+18*n;h=150;}
   else if(kind==='timber'||kind==='timbervertical'){
    const along=kind==='timber'?y:x,across=kind==='timber'?x:y,row=Math.floor(along/64),local=along%64;
    const grain=Math.sin(along*.84+2.8*Math.sin(across*.045+row*2.7))+.48*Math.sin(along*2.5+across*.036);
    const knot=Math.exp(-((along%64-29)**2)/32-((across-(row%2?169:68))**2)/420);
    const seam=local<2.6||local>61.5,edge=Math.exp(-((local-4.5)**2)/7);
    v=seam?106:195+19*Math.sin(row*4.7)+12*grain+12*(s-.5)+14*n-43*knot+18*edge;
    h=seam?66:152+15*grain+42*edge+12*n;
   }else if(kind==='wood'){v=165+65*smooth(Math.floor(x/7),y)+20*n;h=120+80*s;}
   else if(kind==='bark'){v=155+65*smooth(x,Math.floor(y/8))+28*n;h=100+110*smooth(x,Math.floor(y/8));}
   else if(kind==='leaves'){let vein=Math.sin(x*.9+y*.24)*Math.sin(y*.68-x*.14);v=162+58*s+22*n+20*vein;h=110+75*s+28*vein+30*n;}
   else if(kind==='ground'||kind==='rock'||kind==='moor'||kind==='forestfloor'){let m=smooth(x*4%256,y*4%256),f=smooth(x*12%256,y*12%256);v=151+36*s+28*m+24*f+28*n;h=75+40*s+38*m+42*f+52*n;}
   else if(kind==='road'){let m=smooth(x*8%256,y*8%256);v=178+26*s+28*m+33*n;h=93+45*s+37*m+50*n;}
   else if(kind==='water'){v=220+20*Math.sin(x*.3+y*.07+s);h=140+50*Math.sin(x*.3+y*.07+s);}
   let tint=kind==='forestfloor'?[1.04,.95,.82]:kind==='moor'?[1.04,1.0,.87]:kind==='ground'?[.96,1.02,.87]:kind==='leaves'?[.94,1.01,.88]:[1,1,1];for(let k=0;k<3;k++){im.data[q+k]=Math.max(0,Math.min(255,v*tint[k]));bump.data[q+k]=Math.max(0,Math.min(255,h));}im.data[q+3]=bump.data[q+3]=255;
  }
  ctx.putImageData(im,0,0);const bc=document.createElement('canvas');bc.width=bc.height=size;const bx=bc.getContext('2d');bx.putImageData(bump,0,0);
  // Painted microstructure, not enlarged value noise. Keep strokes in texture space and
  // wrap edge-crossing strokes so adjacent tiles have no seam.
  if(fine){
   const grassy=kind==='ground'||kind==='moor'||kind==='forestfloor',leafy=kind==='forestfloor';
   function wrapped(x,y,r,fn){for(let dx of (x<r?[0,size]:x>size-r?[0,-size]:[0]))for(let dy of (y<r?[0,size]:y>size-r?[0,-size]:[0]))fn(x+dx,y+dy)}
   function stroke(c,x,y,dx,dy,w,color){c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+dx*.24,y+dy*.72,x+dx,y+dy);c.lineWidth=w;c.strokeStyle=color;c.stroke()}
   if(grassy){
    ctx.lineCap=bx.lineCap='round';
    for(let i=0;i<37000;i++){
     const x=rand()*size,y=rand()*size,a=rand()*Math.PI*2,l=3+rand()*11,dx=Math.cos(a)*l,dy=Math.sin(a)*l,w=.6+rand()*1.7;
     const shade=rand(),dry=kind==='moor'?rand()<.47:leafy?rand()<.58:rand()<.22;
     const dark=dry?'rgba(104,87,58,.53)':'rgba(62,84,40,.50)',light=dry?'rgba(249,236,185,.70)':'rgba(211,233,158,.62)';
     wrapped(x,y,l+4,(u,v)=>{
      stroke(ctx,u+.8,v+.9,dx,dy,w+1.1,dark);
      stroke(ctx,u,v,dx,dy,w,shade<.58?light:dry?'rgba(204,178,124,.74)':'rgba(131,171,85,.67)');
      if(i%2===0)stroke(bx,u,v,dx,dy,w,'rgba(235,235,235,.70)');
     });
    }
    // Leaf litter and small bare patches are particularly characteristic of woodland.
    if(leafy)for(let i=0;i<3200;i++){
     let x=rand()*size,y=rand()*size,a=rand()*Math.PI*2,l=3+rand()*9,w=1.2+rand()*2.4;
     wrapped(x,y,l+2,(u,v)=>{ctx.beginPath();ctx.ellipse(u,v,l,w,a,0,Math.PI*2);ctx.fillStyle=i%3?'rgba(155,110,63,.67)':'rgba(205,164,99,.64)';ctx.fill();stroke(ctx,u-Math.cos(a)*l*.8,v-Math.sin(a)*l*.8,Math.cos(a)*l*1.6,Math.sin(a)*l*1.6,.65,'rgba(240,213,160,.55)');});
    }
   }else{
    // Angular mineral fragments, granular regolith and aggregate, each with lit
    // and shaded faces. Rock uses elongated fractures rather than grass-like fuzz.
    const stone=kind==='rock',count=stone?12000:26000;
    for(let i=0;i<count;i++){
     let x=rand()*size,y=rand()*size,r=(stone?1.3:0.7)+Math.pow(rand(),2)*(stone?9:5),a=rand()*Math.PI*2;
     let v=135+Math.floor(rand()*110),pts=Array.from({length:5},(_,j)=>{let k=a+j*Math.PI*2/5,rr=r*(.6+rand()*.65);return [Math.cos(k)*rr,Math.sin(k)*rr*(stone?.65:1)]});
     wrapped(x,y,r*2+2,(u,z)=>{
      const poly=(c,off=0)=>{c.beginPath();pts.forEach(([px,py],j)=>j?c.lineTo(u+px+off,z+py+off):c.moveTo(u+px+off,z+py+off));c.closePath()};
      poly(ctx,.65);ctx.fillStyle='rgba(45,40,37,.22)';ctx.fill();poly(ctx);ctx.fillStyle='rgba('+v+','+v+','+Math.max(0,v-6)+',.57)';ctx.fill();
      ctx.beginPath();ctx.moveTo(u+pts[0][0],z+pts[0][1]);ctx.lineTo(u+pts[1][0],z+pts[1][1]);ctx.strokeStyle='rgba(255,252,240,.38)';ctx.lineWidth=.55;ctx.stroke();
      if(i%2===0){poly(bx);bx.fillStyle='rgba(215,215,215,.55)';bx.fill()}
     });
    }
    if(stone)for(let i=0;i<350;i++){
     let x=rand()*size,y=rand()*size,a=rand()*Math.PI*2,l=5+rand()*29,dx=Math.cos(a)*l,dy=Math.sin(a)*l;
     wrapped(x,y,l+3,(u,v)=>{stroke(ctx,u,v,dx,dy,.6+rand()*.8,'rgba(65,60,54,.32)');stroke(bx,u,v,dx,dy,.85,'rgba(70,70,70,.60)')});
    }
   }
  }
  function tex(canvas,srgb){const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(12,renderer.capabilities.getMaxAnisotropy());if(srgb)t.colorSpace=T.SRGBColorSpace;return t}
  const pair={map:tex(c,true),bumpMap:tex(bc,false)};textures.set(kind,pair);return pair;
 }
 function mat(kind){
  const source=kind==='lunartrack'?'dust':kind,procedural=kind==='asphalt'||kind==='lunartrack'?'road':kind;
  const key=kind+(usePhoto&&photoTextures.get(source)?'|photo':'|procedural');if(materials.has(key))return materials.get(key);
  const plain=kind==='plain'||kind==='glass'||kind==='metal',photo=usePhoto&&photoTextures.get(source),tx=photo||(plain?{}:texture(procedural));
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,...tx,roughness:kind==='glass'?.19:kind==='water'?.24:kind==='metal'?.39:kind==='solar'?.26:.9,metalness:kind==='metal'?.58:kind==='solar'?.45:kind==='glass'?.22:0,envMapIntensity:kind==='glass'?.95:kind==='metal'||kind==='solar'?.85:kind==='water'?.75:.22,bumpScale:kind==='brick'?.005:kind==='ground'||kind==='moor'||kind==='forestfloor'?.0035:kind==='rock'?.006:kind==='leaves'?.009:.004});
  if(photo){m.normalScale.set(.85,.85);if(photo.roughnessMap)m.roughness=1;}
  if(kind==='lunartrack'){m.normalScale.set(.24,.24);m.bumpScale=.0012;m.roughness=.98;}
  materials.set(key,m);return m;
 }
 function classify(w,f,o,n){
  if(f.kind==='wheelrut')return 'plain';if(f.kind==='stream')return 'water';if(f.kind==='streambank')return 'road';if(f.kind==='bridge'||f.kind==='fence')return 'wood';if(f.kind==='wall')return 'rock';
  if(!o){if(f.kind==='terrain'||f.kind==='grass')return w.type==='moon'?'dust':w.type==='forest'?'forestfloor':w.type==='hills'?'moor':'ground';if(f.kind==='track'||f.kind==='road')return w.type==='moon'?'lunartrack':w.type==='urban'?'asphalt':'road';if(f.kind==='paving')return 'paving';if(f.kind==='marking')return 'plain';let c=new T.Color(f.c),g=new T.Color(w.ground);if(w.type==='urban'){
   if(f.v.every(v=>Math.abs(v[1]-.043)<.001))return 'plain';
   if(f.v.every(v=>Math.abs(v[1]-.028)<.001))return 'asphalt';
   if(f.v.every(v=>Math.abs(v[1]-.012)<.001)||f.v.every(v=>Math.abs(v[1]-.004)<.001))return 'paving';
  }
  if(f.c==='#c8b68d'||f.c==='#aaa4a2')return w.type==='moon'?'lunartrack':'road';
  return Math.max(Math.abs(c.r-g.r),Math.abs(c.g-g.g),Math.abs(c.b-g.b))<.17?(w.type==='moon'?'dust':w.type==='forest'?'forestfloor':w.type==='hills'?'moor':'ground'):'road'}
 
  if(o.t==='tree'||o.t==='pine'){
   const chroma=hex=>{let c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),sum=c.reduce((a,b)=>a+b,0)||1;return c.map(x=>x/sum)};
   const a=chroma(f.c),distance=hex=>chroma(hex).reduce((sum,x,i)=>sum+(x-a[i])**2,0);
   return distance('#795d45')<=distance(o.c)?'bark':'leaves';
  }
  if(f.kind==='joinery')return 'plain';
  if(w.town&&f.c==='#505967')return 'plain';
  if(o.t==='rock'||o.t==='crater')return 'rock';
  if(o.t==='pond')return 'water';
  if(o.t==='solar')return f.c===o.c?'solar':'metal';
  if(['antenna','habitat','module'].includes(o.t))return 'metal';
  if(['#485f70','#374a65','#566b73','#4c6570'].includes(f.c))return 'glass';
  if(['#d2c6af','#a9b9bd','#6b5143','#eee4cb','#9b8c74','#554a3b','#625345'].includes(f.c))return 'plain';
  if(Math.abs(n.y)>.35)return 'roof';
  if(w.type==='forest'&&o.t==='cabin')return 'timber';
  if(w.type==='forest'&&o.t==='tower')return 'timbervertical';
  return 'brick';
 }
 const scales={fired:3.55,ashlar:2.75,ground:4,moor:4,forestfloor:4,dust:9,road:3,asphalt:3,paving:4,brick:4.6,roof:5.5,leaves:9,bark:7,rock:4,water:4,wood:5,timber:3.3,timbervertical:4,lunartrack:6,solar:4,plain:1,metal:1,glass:1};

 function landscapeSky(w){
  const grey=lab&&atmosphere(w).overcast,broken=lab&&atmosphere(w).weather==='broken cloud';
  const key=lab?(w.type==='moon'?'lunar-vacuum':grey?'hills-grey':broken?'broken':'hills-fair'):w.type;if(envs.has(key))return envs.get(key);
  const c=document.createElement('canvas'),ctx=c.getContext('2d'),r=seeded('sky/'+key),field=Array.from({length:32*16},r);
  const noise=(x,y)=>{let a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);let g=(i,j)=>field[((j%16+16)%16)*32+((i%32+32)%32)];return (g(a,b)*(1-u)+g(a+1,b)*u)*(1-v)+(g(a,b+1)*(1-u)+g(a+1,b+1)*u)*v};
  // Project the panorama onto a cloud layer. Adjacent azimuths meet at the seam.
  const width=lab&&w.type!=='moon'?1024:512,height=width/2;c.width=width;c.height=height;
  const pixels=ctx.createImageData(width,height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   let lat=Math.PI*(.5-y/(height-1)),e=Math.max(0,Math.sin(lat)),k=(y*width+x)*4,moon=w.type==='moon';
   let zen=moon?[7,10,19]:[69,125,181],horizon=moon?[12,15,23]:[201,218,225],land=moon?[78,75,78]:[110,109,94];
   let t=Math.pow(e,.55),cloud=moon?0:Math.max(0,Math.min(1,(.65*noise(x/22,y/10)+.25*noise(x/8,y/5)+.10*noise(x/3,y/2)-.51)*4.5))*Math.min(1,e*4)*(1-.25*e);
   if(lab&&moon){
    // Sunlit regolith exposes against black sky. The lower hemisphere
    // contributes neutral reflected light to shaded metal.
    const v=lat>=0?0:129;
    pixels.data.set([v,v,v,255],k);continue;
   }
   if(lab&&lat>=0){
    const az=x/width*2*Math.PI,d=2.3*Math.cos(lat)/(e+.085);
    let u=d*Math.cos(az),v=d*Math.sin(az),f=0,amp=.51;
    for(let i=0;i<6;i++){
     f+=amp*noise(u+11,v+7);amp*=.52;
     [u,v]=[1.67*u-1.21*v,1.21*u+1.67*v];
    }
    const cover=smoothstep(grey?.045:broken?.32:.54,grey?.32:broken?.61:.78,f);
    const light=1-smoothstep(.54,.88,f)*(grey?.42:.19);
    for(let j=0;j<3;j++){
     const clear=horizon[j]*(1-t)+[46,107,169][j]*t;
     const sky=clear*(1-cover)+[252,251,247][j]*light*cover;
     pixels.data[k+j]=horizon[j]+(sky-horizon[j])*smoothstep(0,.16,e);
    }
    pixels.data[k+3]=255;continue;
   }
   for(let j=0;j<3;j++)pixels.data[k+j]=lat<0?land[j]:Math.round((horizon[j]*(1-t)+zen[j]*t)*(1-cloud*.8)+[241,243,242][j]*cloud*.8);
   pixels.data[k+3]=255;
  }
  ctx.putImageData(pixels,0,0);if(key==='moon'){ctx.fillStyle='#d9e5fc';for(let i=0;i<190;i++){let x=r()*512,y=r()*127;ctx.globalAlpha=.25+r()*.65;ctx.fillRect(x,y,1,1)}ctx.globalAlpha=1}
  let tex=new T.CanvasTexture(c);tex.mapping=T.EquirectangularReflectionMapping;tex.colorSpace=T.SRGBColorSpace;
  let pmrem=new T.PMREMGenerator(renderer),env=pmrem.fromEquirectangular(tex);pmrem.dispose();
  let result={tex,env};envs.set(key,result);return result;
 }
 function bareTree(w,o){
  return lab&&o.t==='tree'&&!o.keepCrown&&atmosphere(w).season==='winter';
 }
 function foliage(w){
  const trees=w.objects.filter(o=>o.t==='tree'||o.t==='pine');if(!trees.length&&!townLight)return;
  const clusters=[],branches=[],leaves=[],up=new T.Vector3(0,1,0),leafGeo=new T.IcosahedronGeometry(1,1),branchGeo=new T.CylinderGeometry(.40,1,1,7);
  // Break up the perfectly rounded cluster mesh, with deterministic vertex displacement.
  const pos=leafGeo.attributes.position;
  for(let j=0;j<pos.count;j++){let x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j),f=1+.14*Math.sin(x*17+y*11+z*7)*Math.cos(z*19-y*8);pos.setXYZ(j,x*f,y*f,z*f)}
  leafGeo.computeVertexNormals();
  const lp=[],lc=[],li=[];
  // A little spray of folded, pointed leaves rather than solid geometric balls.
  for(let j=0;j<5;j++){let a=j*2.39996,dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx,k=lp.length/3;
   lp.push(0,0,0,dx*.42+sx*.24,.12,dz*.42+sz*.24,dx,.02,dz,dx*.42-sx*.24,.12,dz*.42-sz*.24,dx*.45,.23,dz*.45);
   lc.push(.52,.52,.52,.82,.82,.82,.94,.94,.94,.68,.68,.68,1,1,1);li.push(k,k+1,k+4,k+1,k+2,k+4,k+2,k+3,k+4,k+3,k,k+4);
  }
  const spray=new T.BufferGeometry();spray.setAttribute('position',new T.Float32BufferAttribute(lp,3));spray.setAttribute('color',new T.Float32BufferAttribute(lc,3));spray.setIndex(li);spray.computeVertexNormals();
  for(let o of trees){
   const r=seeded(w.seed+'/tree-shape/v3/'+o.id),base=w.H(o.x,o.z),pine=o.t==='pine',color=new T.Color(o.c),a=o.a,b=o.b,h=o.h,phase=r()*6.283;
   const season=atmosphere(w).season;if(!pine&&season==='autumn')color.lerp(new T.Color('#ac8d4c'),.36);if(!pine&&season==='winter')color.lerp(new T.Color('#8d9774'),.24);
   const bare=bareTree(w,o),tint=seeded(w.seed+'/tint/'+o.id)();
   if(lab&&!pine){
    if(season==='spring')color.lerp(new T.Color(tint<.18?'#ffd7db':'#86b840'),tint<.18?.88:.58);
    if(season==='summer')color.lerp(new T.Color('#265a2f'),.48);
    if(season==='autumn')color.set(tint<.3?'#a63f20':tint<.62?'#d47819':'#d6a329');
    if(season==='winter')color.set('#71614c');
   }
   // A separate stream keeps the existing branch layout and other objects stable.
   // Extra sprays can change which pines qualify as clues in dense woodland.
   const tips=lab&&w.type==='hills'?seeded(w.seed+'/leaf-tips/'+o.id):null;
   const branch=(start,end,rad)=>{let d=end.clone().sub(start);if(d.lengthSq()<1e-8)return;branches.push({id:o.id,mid:start.clone().addScaledVector(d,.5),rot:new T.Quaternion().setFromUnitVectors(up,d.clone().normalize()),len:d.length(),rad,color:new T.Color('#795d45').multiplyScalar(.70+r()*.42)})};
   const leanX=(r()-.5)*a*.18,leanZ=(r()-.5)*b*.18,crownWidth=.84+r()*.16;
   const tiers=pine?[[.25,.70],[.40,.65],[.55,.49],[.69,.35],[.81,.22],[.91,.09]]:[[.42,.46],[.54,.72],[.67,.75],[.79,.55],[.89,.31]];
   for(let [height,rad] of tiers){
    const count=pine?6+Math.floor(r()*3):5+Math.floor(r()*3);
    for(let j=0;j<count;j++){
     const q=phase+j*6.283/count+height*3+(r()-.5)*.5,rr=rad*crownWidth*(.68+r()*.30)*(1+.11*Math.sin(q*2+phase)),x=o.x+Math.cos(q)*a*rr+leanX*height,z=o.z+Math.sin(q)*b*rr+leanZ*height,y=base+h*(height+(r()-.5)*(pine?.065:.11)),end=new T.Vector3(x,y,z);
     const start=new T.Vector3(o.x,base+h*(height-(pine?.04:.14)),o.z),mid=start.clone().lerp(end,.56);mid.y+=h*(pine?-.026:.035);
     branch(start,mid,a*(pine?.035:.065));branch(mid,end,a*(pine?.018:.032));
     if(bare){
      for(const sign of [-1,1]){
       const tip=end.clone().add(new T.Vector3(-Math.sin(q)*a*.17*sign,h*(.035+.025*sign),Math.cos(q)*b*.17*sign));
       branch(end,tip,a*.011);
      }
      continue;
     }
     const fuller=w.type==='forest'&&height>.40?1.22:1;
     const width=(pine?.18:.25)*(.77+r()*.35)*fuller,sy=(pine?h*(.025+r()*.018):h*(.055+r()*.040))*fuller;
     clusters.push({id:o.id,x,y,z,sx:a*width*(.8+r()*.35),sy,sz:b*width*(.8+r()*.35),q,color:color.clone().multiplyScalar(.66+r()*.47)});
     if(tips){
      // Place folded leaf sprays around the outside of each branch tip.
      // Real triangles participate in the ID pass, including the gaps.
      const tip=clusters[clusters.length-1];
      const count=pine?14:23;
      for(let l=0;l<count;l++){
       const az=l*2.399963+phase,dy=2*(l+tips())/count-1;
       const ring=Math.sqrt(1-dy*dy)*(.72+.35*tips());
       const px=x+Math.cos(az)*ring*tip.sx,pz=z+Math.sin(az)*ring*tip.sz,py=y+dy*sy;
       const size=Math.min(a,b)*(.093+.091*tips());
       if(Math.hypot((px-o.x)/a,(pz-o.z)/b)+size/Math.min(a,b)>.92||py+size>base+h)continue;
       const light=.46+.46*(dy+1)*.5+.32*tips();
       leaves.push({id:o.id,x:px,y:py,z:pz,s:size,q:az,tilt:tips()*2.6-1.3,color:color.clone().multiplyScalar(light)});
      }
      tip.sx*=.55;tip.sy*=.57;tip.sz*=.55;
      tip.color.multiplyScalar(.66);
     }
     // Individual leaf sprays/needle fans, held within the mapped crown envelope.
     for(let l=0;l<(pine?12:10);l++){
      let angle=r()*6.283,dist=r()*.17,px=x+Math.cos(angle)*a*dist,pz=z+Math.sin(angle)*b*dist,py=y+(r()-.5)*sy*2,sz=Math.min(a,b)*(pine?.14:.17)*(.65+r()*.5);
      if(Math.hypot((px-o.x)/a,(pz-o.z)/b)> .90||py>base+h*.975)continue;
      leaves.push({id:o.id,x:px,y:py,z:pz,s:sz,q:angle,tilt:(r()-.5)*1.9,color:color.clone().multiplyScalar(.76+r()*.56)});
     }
    }
   }
  }
  if(townLight){
   // Low shrubs at the ends of terraces and along the edges of greens.
   // Reuse the tree batches. Leave the middle of each frontage open.
   const rand=seeded(w.seed+'/borders');
   function shrub(x,z,r){
    const tint=new T.Color(rand()<.55?'#536531':'#38552e');
    clusters.push({id:0,x,z,y:r*.82,sx:r,sy:r*.94,sz:r,q:rand()*6,color:tint.clone().multiplyScalar(.54)});
    const count=r<.03?16:34;
    for(let j=0;j<count;j++){
     const q=j*2.4,h=(j+rand())*1.47/count-.48,d=r*Math.sqrt(1-h*h)*(.95+.31*rand());
     leaves.push({id:0,x:x+d*Math.cos(q),z:z+d*Math.sin(q),y:r*(.83+h),
      s:r*(.30+.32*rand()),q,tilt:rand()*2.8-1.4,color:tint.clone().multiplyScalar(.48+h*.43+rand()*.57)});
    }
   }
   for(const {x0,x1,z0,z1,c} of w.surfaces){
    if(!['#849b69','#879c70'].includes(c)||Math.min(x1-x0,z1-z0)<.8)continue;
    for(const x of [x0+.084,x1-.084])for(let z=z0+.26;z<z1-.11;z+=.068){
     if(rand()<.23||Math.abs(z-(z0+z1)/2)<.13)continue;
     if(w.objects.some(o=>Math.abs(x-o.x)<(o.ang?o.b:o.a)+.09&&Math.abs(z-o.z)<(o.ang?o.a:o.b)+.09))continue;
     shrub(x,z,.033+rand()*.021);
    }
   }
   for(const o of w.objects){
    if(o.t!=='gable'||rand()<.35)continue;
    const co=Math.cos(o.ang),si=Math.sin(o.ang);
    for(const sign of [-1,1])for(let j=0;j<3;j++){
     const u=o.a+.044,v=sign*(o.b-.041-j*.048);
     shrub(o.x+co*u-si*v,o.z+si*u+co*v,.024+rand()*.005);
    }
   }
  }
  if(lab&&atmosphere(w).season==='autumn'){
   const r=seeded(w.seed+'/litter');
   for(const o of trees)if(o.t==='tree')for(let j=0;j<48;j++){
    const q=r()*6.283,d=o.a*(.35+1.65*r()),x=o.x+d*Math.cos(q),z=o.z+d*Math.sin(q);
    leaves.push({id:0,x,z,y:(w.surfaceHeight||w.H)(x,z)+(townLight?.016:.004),s:.006+r()*.011,q,tilt:r()*.3,color:new T.Color(r()<.45?'#c77228':'#966124')});
   }
  }
  const obj=new T.Object3D(),make=(geo,rows,material,fn,shadows=true)=>{if(!rows.length){geo.dispose();material.dispose();return}let m=new T.InstancedMesh(geo,material,rows.length);rows.forEach((v,i)=>{fn(v,obj);obj.updateMatrix();m.setMatrixAt(i,obj.matrix);m.setColorAt(i,v.color)});geo.setAttribute('grInstanceId',new T.InstancedBufferAttribute(new Float32Array(rows.map(v=>v.id||0)),1));m.castShadow=shadows;m.receiveShadow=true;root.add(m)};
  if(lab){
   const snow=atmosphere(w).weather==='snow',ice=new T.Color('#edf4fa');
   for(const group of [clusters,leaves])for(const t of group){
    const variation=.5+.5*Math.sin(t.x*31+t.z*21+t.y*17);
    t.color.lerp(new T.Color('#a8ad58'),variation*.23).multiplyScalar(.86+.31*variation);
    if(snow)t.color.lerp(ice,(group===leaves?.78:.33)*variation);
   }
  }
  make(leafGeo,clusters,new T.MeshStandardMaterial({...texture('leaves'),roughness:.96,bumpScale:.004,envMapIntensity:.16}), (v,m)=>{m.position.set(v.x,v.y,v.z);m.rotation.set(.21,v.q,.35);m.scale.set(v.sx,v.sy,v.sz)});
  make(branchGeo,branches,new T.MeshStandardMaterial({...texture('bark'),roughness:1,bumpScale:.003}), (v,m)=>{m.position.copy(v.mid);m.quaternion.copy(v.rot);m.scale.set(v.rad,v.len,v.rad)});
  const leafMaterial=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.95,envMapIntensity:.15});
  if(lab){
   // Thin foliage catches some backlight even on the shaded face.
   leafMaterial.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
     '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*.21;');
   };
  }
  make(spray,leaves,leafMaterial, (v,m)=>{m.position.set(v.x,v.y,v.z);m.rotation.set(v.tilt,v.q,v.tilt*.65);m.scale.set(v.s,v.s,v.s)},false);
 }
 // Architectural relief stays close to the original footprint, preserving the map clues.
 function architecturalDetail(w){
  // New districts share the same silhouettes in both photographic views.
  const detailed=lab||(usePhoto&&w.districts);
  const rows=[],plants=[],TINT=new T.Color('#c9c3ae'),dark=new T.Color('#635b50');
  for(let o of w.objects.filter(o=>['flat','gable','cabin','tower'].includes(o.t)&&!(o.t==='tower'&&w.lookout))){
   const y=w.H(o.x,o.z),co=Math.cos(o.ang),si=Math.sin(o.ang);
   const add=(u,v,k,sx,sy,sz,col,rot=0)=>{rows.push({id:o.id,x:o.x+u*co-v*si,y:y+k,z:o.z+u*si+v*co,sx,sy,sz,ang:-o.ang+rot,color:col})};
   const col=new T.Color(o.c),trim=col.clone().lerp(TINT,.52),rowsN=Math.max(1,Math.floor(o.h/.26));
   for(let side=0;side<4;side++){
    let span=side%2?o.b:o.a,dep=side%2?o.a:o.b;
    for(let j=o.front==='shop'&&side%2===0?1:0;j<rowsN;j++)for(let m of [-1,1]){
     let u=m*span*.48,k=.11+j*(o.h-.12)/rowsN,ww=span*.22,hh=Math.min(.13,o.h*.24);
     // Match the original windows, now with projecting sills and lintels.
     let local=(k,depth,width,height,color)=>{if(side%2)add((side===1?1:-1)*(dep+depth),u,k,.017,height,width,color);else add(u,(side===0?-1:1)*(dep+depth),k,width,height,.017,color)};
     if(detailed){
      // Project the jambs past the glazing, preserving the window centres.
      const centre=u;
      for(const sign of [-1,1]){
       u=centre+sign*(ww-.005);
       local(k+hh*.5,.009,.010,hh,trim);
      }
      u=centre;
      local(k+hh*.56,.013,ww*2-.018,.005,trim);
      local(k+hh+.017,.004,ww*2+.018,.009,dark);
     }
     local(k-.009,.012,ww*2+.024,.014,trim);local(k+hh+.006,.010,ww*2+.012,.011,col.clone().multiplyScalar(.80));
    }
   }
   if(detailed){
    const door=Math.min(.23,o.h*.48),half=o.a*.15;
    for(const sign of [-1,1]){
     const v=sign*(o.b+.016);
     for(const side of [-1,1])add(side*(half+.005),v,door*.5,.012,door,.018,trim);
     add(0,v,door+.009,2*half+.031,.018,.029,trim);
     add(0,v,door*.72,half*1.5,door*.29,.005,new T.Color('#36474b'));
     add(half*.62,v+sign*.005,door*.44,.008,.011,.009,TINT);
     if(townLight){
      add(0,v+sign*.005,door*.50,half*.93,.008,.006,dark);
      for(const side of [-1,1])add(side*half*.39,v,door*.27,half*.61,door*.29,.006,new T.Color('#534139'));
     }
     // Support the doorstep even where the downhill face is above grade.
     const foot=w.surfaceHeight(o.x-v*si,o.z+v*co)-y;
     const drop=Math.max(.016,.022-foot);
     add(0,v,.016-drop/2,half*2+.035,drop,.056,dark);
    }
    if(w.type==='urban'){
     // Keep planters in the narrow strip between the wall and the kerb.
     const garden=seeded(w.seed+'/garden/'+o.id);
     const plant=(u,v,k,size,c)=>plants.push({id:o.id,x:o.x+u*co-v*si,y:k,z:o.z+u*si+v*co,size,c});
     const clay=new T.Color(garden()<.5?'#8e4933':'#454644');
     const flower=garden()<.5?'#d8b9ae':'#a44853';
     if(o.a>.18&&garden()<.73)for(const sign of [-1,1]){
      const u=-o.a*.85,v=sign*(o.b+.032);
      add(u,v,.028,.044,.049,.044,clay);
      add(u,v,.052,.052,.009,.052,clay);
      add(u,v,.075,.006,.05,.006,dark);
      for(let j=0;j<12;j++){
       const t=j*2.4;
       plant(u+.014*Math.sin(t),v+.012*Math.cos(t),.091+garden()*.04,.011+garden()*.01,garden()<.5?'#4c6537':'#365234');
      }
     }
     if(o.b>.19&&garden()<.56)for(const sign of [-1,1])for(const m of [-1,1]){
      const u=sign*(o.a+.023),v=m*o.b*.48;
      add(u,v,.088,.036,.032,o.b*.51,clay);
      for(let j=-4;j<=4;j++){
       const z=v+j*o.b*.055;
       plant(u,z,.11+garden()*.012,.014,garden()<.5?'#557437':'#3d5d32');
       if(garden()<.68)plant(u+sign*.008,z,.12+garden()*.016,.007,flower);
      }
     }
     const style=seeded(w.seed+'/front/'+o.id),metal=new T.Color('#51565a');
     if(o.t==='gable'){
      const v=(style()-.5)*o.b;
      const roof=seeded(w.seed+'/ridge/'+o.id);
      const stack=townLight?(roof()<.5?-1:1)*o.a*.30:.065;
      const rise=townLight?roof()*.065-.044:0;
      add(stack,v,o.h+.154+rise,.071,.27,.087,col);
      if(townLight&&o.b>.18&&roof()<.62){
       // A lead-clad dormer on the opposite pitch, set into the roof.
       const side=-Math.sign(stack),u=side*(o.a+.035)*.69;
       for(const z of (o.b>.30&&roof()<.5?[-o.b*.49,o.b*.49]:[0])){
        add(u*.62,z,o.h+.112,Math.abs(u)*.76,.134,.128,metal);
        add(u*.64,z,o.h+.182,Math.abs(u)*.87,.014,.152,dark);
        add(u+side*.004,z,o.h+.121,.009,.099,.112,trim);
        add(u+side*.010,z,o.h+.121,.005,.082,.093,new T.Color('#304754'));
        add(u+side*.014,z,o.h+.121,.005,.082,.006,trim);
       }
      }
      add(stack,v,o.h+.29+rise,.09,.025,.105,trim);
      for(const d of [-.022,.022])add(stack,v+d,o.h+.322+rise,.031,.054,.031,dark);
     }else if(o.t==='flat'){
      if(townLight&&o.a>.16&&seeded(w.seed+'/vent/'+o.id)()<.52){
       add(-o.a*.34,0,o.h+.074,.143,.122,.154,metal);
       add(-o.a*.34,0,o.h+.14,.16,.012,.17,trim);
       for(let j=0;j<4;j++)add(-o.a*.34,0,o.h+.083+j*.014,.132,.006,.16,dark);
      }
      for(const sign of [-1,1]){
       add(0,sign*o.b,o.h+.057,2*o.a,.033,.021,trim);
       add(sign*o.a,0,o.h+.057,.021,.033,2*o.b,trim);
      }
     }
     const canopy=!o.front&&style()<.55&&o.t==='tower',cloth=new T.Color(style()<.5?'#335853':'#823e31');
     for(const sign of [-1,1]){
      add(o.a*.86,sign*(o.b+.009),o.h/2,.013,o.h,.014,metal);
      if(canopy){
       const k=door+.045;
       add(0,sign*(o.b+.029),k,half*3.2,.013,.066,cloth);
       add(0,sign*(o.b+.057),k-.011,half*3.2,.019,.009,cloth);
      }
     }
    }
    if(o.t==='cabin')for(const side of [-1,1]){
     const u=side*(o.a+.034);
     add(u,0,o.h-.02,.018,.019,2*o.b+.062,dark);
     add(side*(o.a+.021),o.b-.015,o.h-.036,.038,.017,.016,dark);
     add(side*(o.a+.008),o.b-.015,o.h*.47,.016,o.h*.94,.016,dark);
    }
   }
   if(w.type==='forest'&&(o.t==='cabin'||o.t==='tower')){
    const beam=new T.Color(o.c).lerp(new T.Color('#594333'),.48).multiplyScalar(.83);
    for(let u of [-1,1])for(let v of [-1,1])add(u*(o.a+.005),v*(o.b+.005),o.h*.50,.021,o.h,.021,beam);
    for(let v of [-1,1]){add(0,v*(o.b+.01),o.h-.025,2*o.a+.028,.035,.024,beam);add(0,v*(o.b+.01),.035,2*o.a+.028,.038,.024,beam);}
    for(let u of [-1,1]){add(u*(o.a+.01),0,o.h-.025,.024,.035,2*o.b+.028,beam);add(u*(o.a+.01),0,.035,.024,.038,2*o.b+.028,beam);}
   }else{
    for(let corner of [-1,1])add(corner*(o.a-.025),-o.b-.009,o.h*.51,.012,o.h*.94,.012,dark);
   }
   if(o.t==='gable'||o.t==='cabin'){
    add(-o.a-.025,0,o.h-.006,.022,.025,2*o.b+.06,trim);add(o.a+.025,0,o.h-.006,.022,.025,2*o.b+.06,trim);
    if(!detailed||w.type!=='urban'){
    // A chimney beside the ridge, not taller than the existing roof silhouette by more than 0.02.
    add(o.a*.28,o.b*.49,o.h+.12,.06,.19,.06,col.clone().multiplyScalar(.70));add(o.a*.28,o.b*.49,o.h+.217,.073,.018,.073,dark);
    }
   }
  }
  if(plants.length){
   const geo=new T.IcosahedronGeometry(1,0),obj=new T.Object3D();
   const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:1,envMapIntensity:.15}),plants.length);
   geo.setAttribute('grInstanceId',new T.InstancedBufferAttribute(new Float32Array(plants.map(v=>v.id)),1));
   plants.forEach((p,i)=>{
    obj.position.set(p.x,p.y,p.z);obj.scale.setScalar(p.size);obj.rotation.y=i*2.4;obj.updateMatrix();
    mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,new T.Color(p.c));
   });
   mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  }
  if(!rows.length)return;
  const geo=new T.BoxGeometry(1,1,1),mat=new T.MeshStandardMaterial({roughness:.89,envMapIntensity:.14}),m=new T.InstancedMesh(geo,mat,rows.length),obj=new T.Object3D();
  rows.forEach((v,i)=>{obj.position.set(v.x,v.y,v.z);obj.rotation.set(0,v.ang,0);obj.scale.set(v.sx,v.sy,v.sz);obj.updateMatrix();m.setMatrixAt(i,obj.matrix);m.setColorAt(i,v.color)});geo.setAttribute('grInstanceId',new T.InstancedBufferAttribute(new Float32Array(rows.map(v=>v.id)),1));m.castShadow=true;m.receiveShadow=true;root.add(m);
 }
 // Soft, ground-conforming contact occlusion around each mapped object.
 function contactShadows(w){
  const pos=[],uv=[],idx=[],H=w.surfaceHeight||w.H,N=8;
  for(let o of w.objects){if(['pond','crater','solar'].includes(o.t))continue;
   const radius=Math.max(o.a,o.b)*1.26,base=pos.length/3;
   for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){let u=i/N,v=j/N,x=o.x+(u-.5)*2*radius,z=o.z+(v-.5)*2*radius;pos.push(x,H(x,z)+(w.type==='urban'?.009:.008),z);uv.push(u,v)}
   for(let j=0;j<N;j++)for(let i=0;i<N;i++){let k=base+j*(N+1)+i;idx.push(k,k+N+1,k+1,k+1,k+N+1,k+N+2)}
  }
  if(!pos.length)return;
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);
  if(!contactTexture){const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(0,0,0,.75)');g.addColorStop(.44,'rgba(0,0,0,.44)');g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);contactTexture=new T.CanvasTexture(c)}
  const mat=new T.MeshBasicMaterial({map:contactTexture,transparent:true,opacity:.65,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),m=new T.Mesh(geo,mat);m.userData.localMaterial=true;m.renderOrder=1;root.add(m);
 }
 function smallGroundDetail(w,view=null){
  // Even short grass can hide the foot of a distant building across a park.
  const fine=lab||(usePhoto&&w.districts);
  let r=seeded(w.seed+'/microground/v3'+(view?'/'+view.px+'/'+view.pz+'/'+view.dir:'')),n=w.n,rows=[],moon=w.type==='moon',urban=w.type==='urban',forest=w.type==='forest';
  const H=w.surfaceHeight||w.H;
  const segs=[];for(let rd of w.roads)for(let i=1;i<rd.points.length;i++){let a=rd.points[i-1],b=rd.points[i],dx=b[0]-a[0],dz=b[1]-a[1];segs.push({a,dx,dz,len:dx*dx+dz*dz||1,margin:rd.width/2+(urban?.11:.035)})}
  // The water and bank are draped over the terrain. Reserve both, plus
  // enough room for the blade tips to lean without crossing a mapped feature.
  if(fine)for(const f of w.features||[]){
   for(let i=1;i<f.points.length;i++){
    const a=f.points[i-1],b=f.points[i],dx=b[0]-a[0],dz=b[1]-a[1];
    segs.push({a,dx,dz,len:dx*dx+dz*dz||1,margin:f.width/2+(f.kind==='stream'?.070:.042)});
   }
  }
  function clear(x,z){
   for(let s of segs){let u=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.len));if(Math.hypot(x-s.a[0]-s.dx*u,z-s.a[1]-s.dz*u)<s.margin)return false}
   if(w.objects.some(o=>Math.hypot(x-o.x,z-o.z)<o.radius+.02))return false;
   if(urban){let last=null;for(let a of w.surfaces)if(x>a.x0+.01&&x<a.x1-.01&&z>a.z0+.01&&z<a.z1-.01)last=a;if(!last)return false;let c=new T.Color(last.c);if(c.g<c.r*1.15)return false}
   return true;
  }
  const climate=atmosphere(w);
  const grass=lab&&climate.season&&new T.Color({spring:'#80ad40',summer:'#c5a457',autumn:'#ad7237',winter:climate.weather==='snow'?'#ebf5ff':'#b7bcb2'}[climate.season]);
  let count=view?(moon?2300:10500):Math.min(22000,Math.round(n*n*(urban?300:moon?95:280)));
  // Spend the existing instance budget nearer the eye. Short, spreading
  // fans fill the gaps between tussocks without tall grass across the path.
  const dir=view?(Number.isInteger(view.dir)?[[0,-1],[1,0],[0,1],[-1,0]][view.dir]:[Math.sin(view.dir*Math.PI/2),-Math.cos(view.dir*Math.PI/2)]):null;
  for(let i=0;i<count;i++){
   let x,z;if(view){let d=.10+(fine?Math.pow(r(),.76):Math.sqrt(r()))*1.7,side=(r()-.5)*(fine?2.62:2.2)*d;x=view.px+dir[0]*d-dir[1]*side;z=view.pz+dir[1]*d+dir[0]*side;if(x<0||z<0||x>n||z>n)continue}else{x=r()*n;z=r()*n}
   let ctx=terrainContext(w,x,z),patch=moon?.52+.30*ctx.patch:.20+.72*ctx.green;
   if(r()>patch||!clear(x,z))continue;
   let h=view?(moon?.003+r()*.007:.010+r()*.020):(moon?.006+r()*.014:forest?.014+r()*.024:.015+r()*.025);if(!moon)h*=.65+.40*ctx.green;
   let c=moon?new T.Color(r()<.5?'#827d7b':'#a39d97'):new T.Color(forest?'#9a8962':'#b2a36e').lerp(new T.Color(urban?'#668f3b':forest?'#58783b':'#71883f'),Math.max(0,Math.min(1,ctx.green+(r()-.5)*.25)));
   if(fine&&!moon){
    // One continuous patch pattern controls colour, height and spread.
    // Keep the longest blades back from roads and steep exposed rock.
    const growth=smoothstep(.14,.85,ctx.patch)*ctx.green;
    h*=(urban?.56:forest?.78:1)*(.83+.68*growth);
    h=Math.min(h,.048,Math.max(.012,ctx.distance*.68));
    c.lerp(new T.Color('#527135'),growth*.60);
    c.lerp(new T.Color('#b5aa68'),.06+.33*(1-ctx.patch)).multiplyScalar(.54+.33*ctx.green);
   }
   if(grass)c.lerp(grass,climate.season==='summer'?.48*(1-ctx.patch):climate.season==='winter'?.65:.36);
   if(fine&&moon){
    // Break up the uniform gravel field without moving the mapped boulders.
    h*=.32+.58*ctx.patch;
    c.lerp(new T.Color('#aba9a7'),.42);
   }
   rows.push({x,z,y:H(x,z)+(urban?.005:0)-.002,h,angle:r()*Math.PI*2,c:c.multiplyScalar(.87+r()*.30)});
  }
  if(!rows.length)return;
  let geo;
  if(moon){geo=new T.IcosahedronGeometry(1,0);geo.translate(0,.55,0)}
  else{
   // Curved tapered blades in several orientations, with dark bases and bright tips.
   const p=[],colors=[],idx=[];
   if(fine){
    // Ten curved blades with three triangles each, splayed from
    // separate roots. The same mesh is instanced over the whole slope.
    for(let i=0;i<10;i++){
     const a=i*2.39996,x=Math.cos(a),z=Math.sin(a),k=p.length/3;
     const r=.09+.12*(i%4),h=.46+.14*(i%5),w=.029+.006*(i%3);
     const vertex=(d,y,side)=>p.push(x*d-z*side+.22*y*y,y,z*d+x*side);
     vertex(r,-.06,-w);vertex(r,-.06,w);
     vertex(r+.16,h*.57,-w*.72);vertex(r+.16,h*.57,w*.72);
     vertex(r+.43+.13*(i%3),h,0);
     colors.push(.27,.36,.17, .27,.36,.17, .76,.85,.53, .76,.85,.53, 1.26,1.12,.91);
     idx.push(k,k+1,k+2,k+1,k+3,k+2,k+2,k+3,k+4);
    }
   }else for(let i=0;i<8;i++){let a=i*2.39996,dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx,root=.05+(i%3)*.045,tip=.32+(i%4)*.13,height=.56+(i%4)*.15,offset=p.length/3;
    for(let [dist,y,width] of [[root,0,.038],[root+.10,height*.55,.030],[tip,height,0]])for(let side of [-1,1]){p.push(dx*dist+sx*width*side,y,dz*dist+sz*width*side);let k=.55+.45*y;
     colors.push(k,k,k)}
    idx.push(offset,offset+1,offset+2,offset+1,offset+3,offset+2,offset+2,offset+3,offset+4,offset+3,offset+5,offset+4);
   }
   geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(idx);geo.computeVertexNormals();
  }
  if(fine&&!moon){
   const normal=geo.attributes.normal;
   for(let i=0;i<normal.count;i++){
    const a=Math.floor(i/5)*2.39996;
    normal.setXYZ(i,.27*Math.cos(a),.963,.27*Math.sin(a));
   }
  }
  const mat=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:!moon,roughness:1,envMapIntensity:.12}),mesh=new T.InstancedMesh(geo,mat,rows.length),obj=new T.Object3D();
  // Thin grass transmits light. Use the same sky-facing normal on both faces.
  if(fine&&!moon){
   mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
     '#include <normal_fragment_begin>\n if(!gl_FrontFacing)normal=-normal;');
   };
  }
  rows.forEach((v,i)=>{obj.position.set(v.x,v.y,v.z);obj.rotation.y=v.angle;let size=moon?v.h*.8:fine?v.h*1.22:v.h*.95;obj.scale.set(size,v.h,size);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,v.c)});mesh.receiveShadow=true;root.add(mesh);return mesh;
 }

 // Render-only rock subdivision: shared-edge samples use the same world-coordinate
 // displacement, so adjacent triangles cannot split apart. The buried skirt is untouched.
 function rockFacets(w,f,o){
  if(f.v.length!==3)return [f];
  const [a,b,c]=f.v,N=3,H=w.surfaceHeight||w.H,amp=Math.min(.018,Math.max(o.a,o.b)*.07,o.h*.07),phase=o.id*2.39996,grid=[];
  for(let j=0;j<=N;j++){
   grid[j]=[];
   for(let k=0;k<=N-j;k++){
    const p=a.map((v,d)=>Math.round((v*(N-j-k)+b[d]*j+c[d]*k)/N*1e8)/1e8);
    if((j===0&&k===0)||j===N||k===N){grid[j][k]=p;continue}
    const [x,y,z]=p,ground=H(x,z),fade=Math.max(0,Math.min(1,(y-ground)/.045)),dx=x-o.x,dz=z-o.z,rad=Math.hypot(dx,dz)||1;
    const layer=Math.sin(y*63+x*21-z*14+phase),grain=Math.sin(x*87+z*29+y*37+phase)*Math.cos(z*79-y*41+phase);
    const shift=amp*(.57*layer+.43*grain)*fade;
    // A little lateral relief as well as layered vertical fractures, bounded by the original rock.
    grid[j][k]=[x+dx/rad*shift*.42,y+shift*.72,z+dz/rad*shift*.42];
   }
  }
  const faces=[],add=(v)=>{const yy=v.reduce((sum,p)=>sum+p[1],0)/3,xx=v.reduce((sum,p)=>sum+p[0],0)/3,zz=v.reduce((sum,p)=>sum+p[2],0)/3;
   const band=Math.sin(yy*63+xx*21-zz*14+phase),grain=Math.sin(xx*113+zz*83+phase);
   const shade=.94+.075*band+.045*grain;
   faces.push({...f,v,detailShade:shade});
  };
  for(let j=0;j<N;j++)for(let k=0;k<N-j;k++){
   add([grid[j][k],grid[j+1][k],grid[j][k+1]]);
   if(j+k<N-1)add([grid[j+1][k],grid[j+1][k+1],grid[j][k+1]]);
  }
  return faces;
 }
 // The facade shares its parent's ID, transform and roofline. Keep the
 // deepest projection inside the .0625 setback of a residential row.
 function* streetFronts(w){
  for(const o of w.objects){
   if(!['gable','flat','tower'].includes(o.t))continue;
   const {a,b,h,id}=o,co=Math.cos(o.ang),si=Math.sin(o.ang);
   const r=seeded(w.seed+'/joinery/'+id),choose=list=>list[Math.floor(r()*list.length)];
   const paint=choose(['#314c49','#743e37','#314055','#664e3e','#475644']);
   const trim=choose(['#e4dccc','#c3c0b3','#f0e4cb']),slate='#42474a',glass='#485f70';
   const house=!o.front&&o.t!=='tower',bay=house&&a>.195&&r()<.62;
   const porch=house&&r()<.55,loft=o.t==='gable'&&r()<.73;
   const mullions=r()<.49,door=Math.min(.23,h*.48);
   for(const sign of [-1,1]){
    const P=(u,y,d)=>[o.x+u*co-sign*(b+d)*si,y,o.z+u*si+sign*(b+d)*co];
    const face=(c,...v)=>({id,c,v,kind:c===glass?'pane':'joinery'});
    const rect=(c,u,y,width,height,d)=>face(c,P(u-width/2,y,d),P(u+width/2,y,d),P(u+width/2,y+height,d),P(u-width/2,y+height,d));
    if(o.t==='gable'){
     // Raking fascia boards follow the two pitches, including the overhang.
     for(const s of [-1,1]){
      const edge=s*(a+.035);
      yield face(trim,P(edge,h-.013,.036),P(0,h+.187,.036),P(0,h+.202,.036),P(edge,h+.002,.036));
     }
     if(loft){
      yield rect(trim,0,h+.035,.082,.086,.038);
      yield rect(glass,0,h+.043,.066,.069,.039);
      yield rect(trim,0,h+.043,.005,.069,.040);
      yield rect(trim,0,h+.08,.066,.005,.040);
     }
    }
    if(o.front==='shop'){
     yield rect(paint,0,.286,1.85*a,.053,.015);
     yield rect(trim,0,.331,1.9*a,.009,.016);
     for(const s of [-1,1]){
      yield rect(paint,s*a*.54,.017,.62*a,.034,.014);
      yield rect(trim,s*a*.86,.016,.014,.27,.015);
     }
     continue;
    }
    yield rect(paint,0,.014,a*.29,door-.014,.015);
    if(porch){
     const span=a*.15+.034;
     yield face(slate,P(-span,door+.053,.005),P(span,door+.053,.005),P(span,door+.021,.061),P(-span,door+.021,.061));
     yield rect(trim,0,door+.011,span*2,.011,.061);
     for(const s of [-1,1])yield rect(trim,s*(span-.008),.014,.009,door,.057);
    }
    for(const side of [-1,1]){
     const u=side*a*.48;
     if(bay){
      const width=a*.258;
      const section=[[-width,.002],[-width*.68,.058],[width*.68,.058],[width,.002]];
      for(let j=1;j<section.length;j++){
       const [x,d]=section[j-1],[z,e]=section[j];
       const strip=(c,y,t)=>face(c,P(u+x,y,d),P(u+z,y,e),P(u+z,t,e),P(u+x,t,d));
       yield strip(paint,.009,.094);
       yield strip(trim,.094,.107);
       yield strip(glass,.107,.233);
       yield strip(trim,.233,.246);
       yield face(slate,P(u+x,.246,d),P(u+z,.246,e),P(u+z,.277,0),P(u+x,.277,0));
      }
      for(const s of [-1,1])yield rect(trim,u+s*width*.68,.105,.009,.13,.059);
      yield rect(trim,u,.18,width*1.4,.007,.059);
      yield rect(trim,u,.031,width*1.15,.005,.059);
     }
     if(mullions){
      const n=Math.max(1,Math.floor(h/.26));
      for(let j=bay?1:0;j<n;j++){
       const y=.11+j*(h-.12)/n;
       for(const s of [-1,1])yield rect(trim,u+s*a*.105,y+.012,.004,Math.min(.13,h*.24)-.024,.016);
      }
     }
    }
   }
  }
 }
 function* visualFaces(w,ids){
  if(w.type==='urban'&&usePhoto&&(lab||w.districts))yield* streetFronts(w);
  for(let f of w.faces){const o=ids.get(f.id);if(o?.t==='rock'&&f.kind==='rock')yield* rockFacets(w,f,o);else if(f.kind==='terrain')yield* terrainFacets(f);else yield f;}
 }
 // Individual overlapping tiles follow the actual gable planes, including the overhang.
 // All coordinates are local to the original roof; no new tall structures.
 function roofTileGeometry(w){
  const positions=[],colors=[],ids=[];let tiles=0,roofs=0;
  for(let o of w.objects){
   if(o.t!=='gable'&&o.t!=='cabin')continue;
   const r=seeded(w.seed+'/roof-tiles/'+o.id),a=o.a+.035,b=o.b+.035,y=w.H(o.x,o.z),co=Math.cos(o.ang),si=Math.sin(o.ang),base=new T.Color(o.c).multiplyScalar(.75);if(w.type==='forest')base.lerp(new T.Color('#565b51'),.48);
   const tiled=lab&&w.type==='urban';
   if(tiled){
    const slate=seeded(w.seed+'/slates/'+o.id)()<.56;
    base.set(slate?'#53606a':'#a35337').lerp(new T.Color(o.c),.18);
   }
   const P=(u,v,offset)=>[o.x+u*co-v*si,y+o.h+.20*(1-Math.abs(u)/a)+offset,o.z+u*si+v*co];
   const tri=(a,b,c,col)=>{for(let p of [a,b,c]){positions.push(...p);colors.push(col.r,col.g,col.b);ids.push(o.id)}};
   const quad=(a,b,c,d,col)=>{tri(a,b,c,col);tri(a,c,d,col)};
   const nr=Math.max(3,Math.ceil(a/.047)),nc=Math.max(4,Math.ceil(2*b/.049)),du=a/nr,dv=2*b/nc;
   for(let side of [-1,1])for(let row=0;row<nr;row++){
    // Start at the eaves; successive courses overlap the lower tile's upper edge.
    let outer=a-row*du,inner=Math.max(0,outer-du-.008),shift=(row%2)*dv*.5;
    for(let v=-b-shift;v<b-1e-6;v+=dv){
     const left=Math.max(-b,v+.0008),right=Math.min(b,v+dv-.0008);if(right-left<.004)continue;
     const mid=(left+right)/2,lift=.007,crest=(tiled?.002:.005)+r()*.004,col=base.clone().multiplyScalar(.77+r()*.43);
     const A=P(side*outer,left,lift),B=P(side*outer,mid,lift+crest),C=P(side*outer,right,lift),D=P(side*inner,left,lift-.002),E=P(side*inner,mid,lift+crest-.002),F=P(side*inner,right,lift-.002);
     if(tiled)col.multiplyScalar(.96+.09*Math.sin(row*.91+v*4));
     quad(A,B,E,D,col);quad(B,C,F,E,col.clone().multiplyScalar(.94));
     quad(P(side*outer,left,.002),P(side*outer,mid,.002),B,A,col.clone().multiplyScalar(.72));
     quad(P(side*outer,mid,.002),P(side*outer,right,.002),C,B,col.clone().multiplyScalar(.72));tiles++;
    }
   }
   // Rounded ridge caps, separate from the tile courses.
   for(let j=0;j<nc;j++){
    const v0=-b+j*dv,v1=Math.min(b,v0+dv+.001),col=base.clone().multiplyScalar(.84+r()*.20);
    const left=P(-.018,v0,.011),top=P(0,v0,.017),right=P(.018,v0,.011);
    quad(left,top,P(0,v1,.017),P(-.018,v1,.011),col);quad(top,right,P(.018,v1,.011),P(0,v1,.017),col.clone().multiplyScalar(.92));
   }
   roofs++;
  }
  return {positions,colors,ids,tiles,roofs};
 }
 function roofDetail(w){
  const data=roofTileGeometry(w);if(!data.positions.length)return;
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(data.positions,3));geo.setAttribute('color',new T.Float32BufferAttribute(data.colors,3));geo.setAttribute('grId',new T.Float32BufferAttribute(data.ids,1));geo.computeVertexNormals();geo.computeBoundingSphere();
  const material=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.91,envMapIntensity:.14}),mesh=new T.Mesh(geo,material);mesh.userData.localMaterial=true;mesh.receiveShadow=true;mesh.castShadow=true;root.add(mesh);
 }
 // Small habitat-specific plants and stone chips, with fixed world locations.
 function understorySites(w){
  if(w.type==='urban'||w.type==='moon')return [];
  const H=w.surfaceHeight||w.H,r=seeded(w.seed+'/understory/v1'),rows=[],forest=w.type==='forest',n=w.n,segments=[];
  for(let road of w.roads)for(let j=1;j<road.points.length;j++){
   const a=road.points[j-1],b=road.points[j],dx=b[0]-a[0],dz=b[1]-a[1];segments.push({a,dx,dz,l:dx*dx+dz*dz||1,margin:road.width/2+.06});
  }
  const clear=(x,z)=>{
   if(w.objects.some(o=>Math.hypot(x-o.x,z-o.z)<o.radius+.06))return false;
   if(w.positions.some(p=>Math.hypot(x-p.px,z-p.pz)<.14))return false;
   for(let s of segments){let u=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.l));if(Math.hypot(x-s.a[0]-s.dx*u,z-s.a[1]-s.dz*u)<s.margin)return false}
   return true;
  };
  const cell=.15;
  for(let z=0;z<n;z+=cell)for(let x=0;x<n;x+=cell){
   const X=x+r()*cell,Z=z+r()*cell;if(X>=n||Z>=n)continue;
   const patch=.24+.22*Math.sin(X*5.3+Math.cos(Z*2.3))*Math.cos(Z*4.1);
   if(r()>patch||!clear(X,Z))continue;
   const choice=r(),kind=forest?(choice<.58?'fern':choice<.83?'stems':'chip'):(choice<.37?'stems':choice<.76?'heath':'chip');
   const size=kind==='chip'?.009+r()*.015:kind==='fern'?.030+r()*.035:.025+r()*.034;
   const color=kind==='fern'?(r()<.5?'#677c3c':'#4c703a'):kind==='heath'?(r()<.35?'#ac877f':'#777c48'):kind==='stems'?(r()<.5?'#b4a277':'#7d8b50'):(r()<.5?'#96917e':'#77746a');
   rows.push({kind,x:X,z:Z,y:H(X,Z)-.003,size,angle:r()*Math.PI*2,color});
  }
  return rows;
 }
 function understory(w){
  const rows=understorySites(w);if(!rows.length)return;
  const obj=new T.Object3D();
  // Folded leaflets along curved fronds, or branching fine stems with little seed heads.
  function plantGeometry(kind){
   const p=[],c=[],idx=[];
   const leaf=(a,b,mid,width,col)=>{let k=p.length/3;const dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz)||1,sx=-dz/l*width,sz=dx/l*width;
    for(let [v,k] of [[a,.58],[[mid[0]+sx,mid[1],mid[2]+sz],.82],[b,1],[[mid[0]-sx,mid[1],mid[2]-sz],.73],[[mid[0],mid[1]+width*.45,mid[2]],.93]]){p.push(...v);c.push(col[0]*k,col[1]*k,col[2]*k);}
    idx.push(k,k+1,k+4,k+1,k+2,k+4,k+2,k+3,k+4,k+3,k,k+4);
   };
   const arms=kind==='fern'?6:kind==='heath'?7:5;
   for(let j=0;j<arms;j++){
    const a=j*2.39996,dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
    const center=t=>[dx*t*(kind==='fern'?.90:.36),kind==='fern'?Math.sin(t*2.05)*.77:t*.95,dz*t*(kind==='fern'?.90:.36)];
    let last=center(0);for(let k=1;k<=6;k++){let v=center(k/6);leaf(last,v,last.map((x,i)=>(x+v[i])/2),.013,[.87,.94,.69]);last=v;}
    for(let k=1;k<=5;k++){
     const t=k/6,A=center(t),len=kind==='fern'?.28*Math.sin(Math.PI*t):.085*(1-t*.4);
     for(let s of [-1,1]){const B=[A[0]+dx*.10+sx*s*len,A[1]+(kind==='fern'?.015:.09),A[2]+dz*.10+sz*s*len],M=A.map((v,i)=>(v+B[i])/2);
      leaf(A,B,M,kind==='fern'?len*.25:.026,[.90,1,.75]);}
    }
    if(lab&&kind==='stems'&&atmosphere(w).season==='spring'){
     const A=center(1);
     for(let i=0;i<5;i++){
      const a=i*1.257,B=[A[0]+.14*Math.cos(a),A[1]+.06,A[2]+.14*Math.sin(a)];
      leaf(A,B,A.map((v,k)=>(v+B[k])/2),.062,[4,3.5,j%2?7:.5]);
     }
    }
    if(kind!=='fern'){const A=center(.91),B=center(1.05),M=A.map((v,i)=>(v+B[i])/2);leaf(A,B,M,.045,kind==='heath'?[1,.79,.78]:[1,.94,.70]);}
   }
   const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(c,3));geo.setIndex(idx);geo.computeVertexNormals();return geo;
  }
  for(let kind of ['fern','heath','stems','chip']){
   const items=rows.filter(r=>r.kind===kind);if(!items.length)continue;
   const geo=kind==='chip'?new T.IcosahedronGeometry(1,0):plantGeometry(kind);
   if(kind==='chip')geo.translate(0,.25,0);
   const mat=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:kind!=='chip',roughness:.97,envMapIntensity:.10}),mesh=new T.InstancedMesh(geo,mat,items.length);
   items.forEach((v,i)=>{obj.position.set(v.x,v.y,v.z);obj.rotation.set(0,v.angle,0);obj.scale.set(v.size,kind==='chip'?v.size*.42:v.size,v.size);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,new T.Color(v.color));});
   mesh.receiveShadow=true;root.add(mesh);
  }
 }

 // The visual terrain and grass use the same deterministic coverage calculation.
 const terrainCache=new WeakMap();
 function smoothstep(a,b,x){let u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u)}
 function terrainContext(w,x,z){
  let segs=terrainCache.get(w);if(!segs){segs=[];for(let rd of w.roads)for(let j=1;j<rd.points.length;j++){let a=rd.points[j-1],b=rd.points[j],dx=b[0]-a[0],dz=b[1]-a[1];segs.push({a,dx,dz,l:dx*dx+dz*dz||1,half:rd.width/2})}terrainCache.set(w,segs)}
  let distance=Infinity;for(let s of segs){let u=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.l));distance=Math.min(distance,Math.hypot(x-s.a[0]-s.dx*u,z-s.a[1]-s.dz*u)-s.half)}
  const e=.04,slope=Math.hypot(w.H(x+e,z)-w.H(x-e,z),w.H(x,z+e)-w.H(x,z-e))/(2*e),patch=.5+.27*Math.sin(x*4.1+Math.cos(z*2.7))*Math.cos(z*3.6)+.16*Math.sin(x*11.3-z*8.1);
  const wear=1-smoothstep(.015,.16,distance),moon=w.type==='moon',urban=w.type==='urban',forest=w.type==='forest';
  const rock=moon?.28+.32*patch:urban?0:smoothstep(.35,.95,slope)*(.42+.4*(1-patch));
  const green=moon?0:Math.max(0,Math.min(1,(urban?.91:forest?.64:.80)+.34*(patch-.5)-.64*wear-.52*rock));
  return {green,wear,rock,patch,distance,slope};
 }
 // Refine the visual sampling without moving the actual terrain surface.
 function terrainFacets(f){
  if(f.v.length!==3||f.kind!=='terrain')return [f];
  const [a,b,c]=f.v,N=3,grid=[],out=[];
  for(let j=0;j<=N;j++){grid[j]=[];for(let k=0;k<=N-j;k++)grid[j][k]=a.map((v,d)=>(v*(N-j-k)+b[d]*j+c[d]*k)/N)}
  const add=v=>out.push({...f,v});
  for(let j=0;j<N;j++)for(let k=0;k<N-j;k++){add([grid[j][k],grid[j+1][k],grid[j][k+1]]);if(j+k<N-1)add([grid[j+1][k],grid[j+1][k+1],grid[j][k+1]])}return out;
 }
 // Continuous perimeter rings, joined to the exact rendered boundary, with no landmarks.
 function horizonGeometry(w){
  const n=w.n,H=w.surfaceHeight||w.H,step=w.type==='urban'?.5:.3,coords=[0];
  for(let x=step;x<n-1e-7;x+=step)coords.push(x);coords.push(n);
  const edge=[];
  for(let j=0;j<coords.length-1;j++)edge.push([coords[j],0]);
  for(let j=0;j<coords.length-1;j++)edge.push([n,coords[j]]);
  for(let j=coords.length-1;j>0;j--)edge.push([coords[j],n]);
  for(let j=coords.length-1;j>0;j--)edge.push([0,coords[j]]);
  const r=seeded(w.seed+'/horizon/v1'),p1=r()*6.283,p2=r()*6.283,p3=r()*6.283,moon=w.type==='moon',urban=w.type==='urban',forest=w.type==='forest';
  const amplitude=moon?.72:urban?.95:forest?1.45:2.5,distances=[0,.35,.8,1.5,2.5,4,6,9,13,18,25,34,46,63,86,110],positions=[],colors=[],uv=[],indices=[];
  const base=new T.Color(w.type==='hills'?'#87935e':forest?'#627b59':urban?'#80966b':'#8b898a'),far=new T.Color(moon?'#77757a':'#a4b7b5'),mid=n/2;
  for(let d of distances)for(let [ex,ez] of edge){
   const x=mid+(ex-mid)*(1+2*d/n),z=mid+(ez-mid)*(1+2*d/n),y0=H(ex,ez),fade=smoothstep(0,4,d);
   const wave=.54*Math.sin(x*.23+z*.12+p1)+.36*Math.cos(z*.29-x*.08+p2)+.20*Math.sin(x*.48-z*.34+p3);
   const ridge=amplitude*(.56+.50*wave)+.20*Math.sin(x*.9+z*.5+p2);
   const y=d===0?y0:y0*(1-fade)+(ridge+(moon?-.25:.10))*fade;
   positions.push(x,y,z);uv.push(x*.15,z*.15);
   const tint=base.clone().multiplyScalar(.90+.12*Math.sin(x*.66+z*.43+p1)*Math.cos(z*.48+p2)).lerp(far,smoothstep(4,70,d)*.68);
   colors.push(tint.r,tint.g,tint.b);
  }
  const L=edge.length;
  for(let j=0;j<distances.length-1;j++)for(let k=0;k<L;k++){let a=j*L+k,b=j*L+(k+1)%L,c=a+L,d=b+L;indices.push(a,c,b,b,c,d)}
  return {positions,colors,uv,indices,edgeCount:L,distances};
 }
 // Unmapped woodland only outside the map, never between a mapped viewpoint
 // and an internal landmark. Sample the exact horizon mesh at its ring edges.
 function woodlandBackdropSites(w,data){
  if(w.type!=='forest')return [];
  const r=seeded(w.seed+'/woodland-edge/v1'),sites=[],L=data.edgeCount;
  for(let j=2;j<8&&j<data.distances.length;j++){
   const d=data.distances[j],stride=d<2?1:d<5?2:3;
   for(let k=0;k<L;k+=stride){
    if(r()<.15)continue;
    const a=(j*L+k)*3,b=(j*L+(k+1)%L)*3,u=.17+r()*.65;
    const x=data.positions[a]*(1-u)+data.positions[b]*u,y=data.positions[a+1]*(1-u)+data.positions[b+1]*u,z=data.positions[a+2]*(1-u)+data.positions[b+2]*u;
    const h=.83+r()*.83,rad=.20+r()*.15,pine=r()<.61;
    sites.push({x,y,z,h,rad,pine,angle:r()*Math.PI*2,shade:.79+r()*.26});
   }
  }return sites;
 }
 function woodlandBackdrop(w,data){
  const sites=woodlandBackdropSites(w,data);if(!sites.length)return;
  const trunks=[],needles=[],crowns=[];
  for(let o of sites){
   trunks.push({x:o.x,y:o.y+o.h*.43,z:o.z,sx:o.rad*.13,sy:o.h*.88,sz:o.rad*.13,angle:o.angle,shade:o.shade});
   if(o.pine){for(let [h,s] of [[.43,1],[.62,.77],[.79,.52]])needles.push({x:o.x,y:o.y+o.h*h,z:o.z,sx:o.rad*s,sy:o.h*(.50-.1*h),sz:o.rad*s,angle:o.angle+h,shade:o.shade});}
   else{for(let j=0;j<4;j++){const a=o.angle+j*2.39996;crowns.push({x:o.x+Math.cos(a)*o.rad*.42,y:o.y+o.h*(.67+.07*j),z:o.z+Math.sin(a)*o.rad*.42,sx:o.rad*.82,sy:o.h*.24,sz:o.rad*.83,angle:a,shade:o.shade});}}
  }
  const obj=new T.Object3D(),make=(rows,geo,color)=>{
   if(!rows.length){geo.dispose();return}
   const material=new T.MeshStandardMaterial({roughness:1,envMapIntensity:.10}),mesh=new T.InstancedMesh(geo,material,rows.length),base=new T.Color(color);
   rows.forEach((v,i)=>{obj.position.set(v.x,v.y,v.z);obj.rotation.set(0,v.angle,0);obj.scale.set(v.sx,v.sy,v.sz);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,base.clone().multiplyScalar(v.shade));});
   root.add(mesh);
  };
  make(trunks,new T.CylinderGeometry(.66,1,1,5),'#796d56');
  make(needles,new T.ConeGeometry(1,1,7),'#42644e');
  make(crowns,new T.IcosahedronGeometry(1,1),'#61754c');
 }
 // Paths have their own calibrated palette, irrespective of texture albedo.
 // Distance from the actual mapped centreline, in half-widths. Rasterise only
 // segment bounds, taking the minimum at junctions. No new track geometry.
 function trackProfile(w){
  const size=512,k=size/w.n,field=new Uint8Array(size*size).fill(255);
  for(const road of w.roads)for(let i=1;i<road.points.length;i++){
   const [x,z]=road.points[i-1],[u,v]=road.points[i],dx=u-x,dz=v-z;
   const rr=road.width*.5,len=dx*dx+dz*dz||1;
   const x0=Math.max(0,Math.floor((Math.min(x,u)-rr)*k)-1),x1=Math.min(size-1,Math.ceil((Math.max(x,u)+rr)*k)+1);
   const z0=Math.max(0,Math.floor((Math.min(z,v)-rr)*k)-1),z1=Math.min(size-1,Math.ceil((Math.max(z,v)+rr)*k)+1);
   for(let j=z0;j<=z1;j++)for(let h=x0;h<=x1;h++){
    const a=(h+.5)/k-x,b=(j+.5)/k-z,t=Math.max(0,Math.min(1,(a*dx+b*dz)/len));
    field[j*size+h]=Math.min(field[j*size+h],255*Math.hypot(a-t*dx,b-t*dz)/rr);
   }
  }
  const tex=new T.DataTexture(field,size,size,T.RedFormat);
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
 }
 // Share one baked shade field across kerbs, flagstones and carriageway.
 let townLight=null,townBlocks=null;
 // One footprint texture for window reflections and diffuse light from
 // facing walls. RGB stores linear paint colour, alpha stores height.
 function blockMap(w){
  const N=128,k=N/w.n,pixels=new Uint8ClampedArray(N*N*4);
  for(const o of w.objects){
   const c=new T.Color(o.c),a=o.ang?o.b:o.a,b=o.ang?o.a:o.b;
   for(let z=Math.ceil((o.z-b)*k-.5);z<(o.z+b)*k-.5;z++)
    for(let x=Math.ceil((o.x-a)*k-.5);x<(o.x+a)*k-.5;x++)
     pixels.set([c.r*255,c.g*255,c.b*255,o.h*128],4*(x+z*N));
  }
  const tex=new T.DataTexture(new Uint8Array(pixels.buffer),N,N);
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
 }
 function streetBlocks(shader,w){
  shader.uniforms.blocks={value:townBlocks};
  shader.uniforms.sideLength={value:w.n};
 }
 function streetShade(shader,w){
  shader.uniforms.townLight={value:townLight};
  shader.uniforms.townN={value:w.n};
  shader.fragmentShader='uniform sampler2D townLight;uniform float townN;\n'+shader.fragmentShader;
 }
 function flagstones(w){
  const m=mat('paving').clone();
  m.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec2 pavingXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n pavingXZ=position.xz;');
   shader.fragmentShader=hillNoise+'varying vec2 pavingXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec2 slabs=pavingXZ*16.;
    float grit=hillNoise(pavingXZ*163.);
    vec2 joint=abs(fract(slabs)-.5);
    float seam=smoothstep(.437,.5,max(joint.x,joint.y)+.05*(grit-.5));
    float moss=seam*smoothstep(.43,.73,hillNoise(pavingXZ*9.)+.24*(grit-.5));
    float light=texture2D(townLight,pavingXZ/townN).r;
    float wear=.56+.22*hillHash(floor(slabs))+.28*hillNoise(pavingXZ*6.)+.24*hillNoise(pavingXZ*150.);
    diffuseColor.rgb*=wear*light*(1.-.26*seam)*mix(vec3(1.),vec3(.39,.53,.21),moss);`);
   streetShade(shader,w);
  };
  return m;
 }
 function trackMaterial(kind,w){
  const m=mat(kind).clone();
  m.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float grTrackL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    diffuseColor.rgb=mix(vec3(grTrackL),vec3(1.0),${w.type==='moon'?'0.52':'0.43'});`);
  };
  if(lab){
   if(atmosphere(w).weather==='rain'){
    m.roughnessMap=null;m.roughness=.26;m.envMapIntensity=.9;
   }
   const profile=trackProfile(w);
   m.addEventListener('dispose',()=>profile.dispose());
   m.onBeforeCompile=shader=>{
    streetShade(shader,w);
    shader.uniforms.grProfile={value:profile};
    shader.uniforms.lunar={value:w.type==='moon'};
    shader.uniforms.street={value:w.type==='urban'};
    shader.uniforms.wet={value:atmosphere(w).weather==='rain'};
    shader.fragmentShader='uniform bool wet;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     if(wet){
      float pool=smoothstep(.43,.68,hillNoise(grXZ*11.)+.08*hillNoise(grXZ*79.));
      roughnessFactor=mix(.46,.115,pool);
      diffuseColor.rgb*=.63-.23*pool;
     }`);
    shader.uniforms.grExtent={value:w.n};
    shader.vertexShader='varying vec2 grXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n grXZ=position.xz;');
    shader.fragmentShader=hillNoise+'varying vec2 grXZ;uniform sampler2D grProfile;uniform float grExtent;uniform bool lunar,street;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
     float d=texture2D(grProfile,grXZ/grExtent).r;
     float grain=dot(texture2D(map,grXZ*6.7).rgb,vec3(.213,.715,.072));
     float rut=1.-smoothstep(.045,.22,abs(d-.50+.09*(grain-.3)));
     float edge=.55*hillNoise(grXZ*11.)+.30*hillNoise(grXZ*39.)+.15*hillNoise(grXZ*120.);
     if(lunar){
      // Pale compacted shoulders frame two dark parallel tyre impressions.
      float rim=smoothstep(.70,.9,d)*(1.-smoothstep(.9,1.,d));
      float grit=hillNoise(grXZ*230.);
      float dust=(.38+.48*grain+.42*edge+.52*grit)*(1.-.64*rut+.48*rim);
      diffuseColor.rgb=vec3(dust)*vec3(1.03,1.,.96);
     }else if(street){
      float repairs=smoothstep(.43,.68,hillNoise(grXZ*2.3));
      float grit=hillNoise(grXZ*387.);
      float margin=smoothstep(.66,1.,d+.20*(edge-.5));
      float gutter=smoothstep(.82,1.,d+.12*(grit-.5));
      float asphalt=(.46+.98*grain+.12*repairs+.31*grit+.14*edge)*(1.-.10*rut-.31*margin);
      diffuseColor.rgb=mix(vec3(1.08,1.,.91),vec3(.65,.52,.37),gutter*(.5+edge))*asphalt*texture2D(townLight,grXZ/grExtent).r;
     }else{
     float worn=d+.36*(edge-.45)+.17*(grain-.35);
     // Share the adjoining soil's scale and tint along the outer margin.
     // Only vary material colour, keeping the full road surface at junctions.
     float verge=smoothstep(.60,.98,mix(worn,d,smoothstep(.81,1.,d)));
     vec3 soil=texture2D(map,grXZ*5.).rgb;
     float soilL=dot(soil,vec3(.2126,.7152,.0722));
     soil=mix(soil,soilL*vec3(1.19,1.04,.77),.64);
     vec3 gravel=mix(vec3(.47,.395,.295),diffuseColor.rgb,.57);
     gravel*=clamp(.82+.59*grain,.76,1.35)*(1.-.22*rut);
     gravel*=.86+.30*edge;
     diffuseColor.rgb=mix(gravel,mix(soil,vec3(.38,.34,.20),.35)/mix(vColor.rgb,vec3(1.),.35),verge);
     }`);
   };
   m.customProgramCacheKey=()=> 'hills-track-v1';return m;
  }
  m.customProgramCacheKey=()=>w.type==='moon'?'grid-track-moon-v1':'grid-track-earth-v1';
  return m;
 }
 function trackColor(w){
  return new T.Color(w.type==='moon'?(lab?'#706f6d':'#64616a'):w.type==='urban'?'#676e74':w.type==='forest'?'#ddc5a1':'#dfcca5');
 }

 // A shallow band of muted roofs behind a nearer tree line. Both rings
 // follow the terrain beyond the grid and never cover a playable square.
 function townEdge(w,data){
  const rand=seeded(w.seed+'/outskirts'),L=data.edgeCount;
  for(const roofs of [true,false]){
   const c=document.createElement('canvas');c.width=1536;c.height=128;
   const ctx=c.getContext('2d');
   for(let j=0;j<110;j++){
    const x=rand()*c.width,y=90-25*Math.sin(x*.017)-rand()*20;
    if(roofs){
     const b=22+rand()*33;
     ctx.fillStyle=rand()<.5?'#96877c':'#b7afa2';ctx.fillRect(x,y,b,100);
     ctx.fillStyle='#504e4b';ctx.fillRect(x+b*.8,y-17,4,13);
     ctx.beginPath();ctx.moveTo(x-2,y+1);ctx.lineTo(x+6,y-12);ctx.lineTo(x+b-5,y-12);ctx.lineTo(x+b+2,y+1);ctx.fill();
     ctx.fillStyle='#4a5051';for(let i=5;i<b-4;i+=9)ctx.fillRect(x+i,y+6,4,7);
    }else{
     const radius=9+rand()*23;
     ctx.fillStyle='#394738';ctx.fillRect(x-radius*.68,y,radius*1.36,100);
     for(let k=0;k<120;k++){
      const a=rand()*6.283,r=Math.sqrt(rand())*radius,dy=Math.sin(a)*r;
      const tone=42+rand()*27-20*dy/radius;
      ctx.fillStyle='rgb('+tone+','+(tone+15)+','+(tone*.76)+')';
      ctx.beginPath();ctx.arc(x+Math.cos(a)*r,y+dy,1+rand()*4,0,6.284);ctx.fill();
     }
    }
   }
   const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;
   const pos=[],uv=[],idx=[],j=roofs?5:4;
   for(let i=0;i<=L;i++){
    const k=(j*L+i%L)*3,[x,y,z]=data.positions.slice(k,k+3);
    pos.push(x,y-.15,z,x,y+(roofs?1.05:.61),z);uv.push(i*3/L,0,i*3/L,1);
    const m=2*i;if(i)idx.push(m-2,m-1,m,m-1,m,m+1);
   }
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
   const mat=new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.48,transparent:true});
   mat.addEventListener('dispose',()=>map.dispose());
   const mesh=new T.Mesh(g,mat);mesh.userData.localMaterial=true;root.add(mesh);
  }
 }
 function buildHorizon(w){
  const data=horizonGeometry(w),geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(data.positions,3));geo.setAttribute('color',new T.Float32BufferAttribute(data.colors,3));geo.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));geo.setIndex(data.indices);geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:1,envMapIntensity:.16}),mesh=new T.Mesh(geo,mat);
  // Continue the moorland texture onto distant slopes without adding clues.
  if(lab){
   const surface={forest:'forestfloor',urban:'ground',moon:'dust',hills:'moor'}[w.type];
   mat.customProgramCacheKey=()=> 'lab-horizon-'+w.type;
   mat.map=photoTextures.get(surface)?.map||texture(surface).map;
   mat.onBeforeCompile=shader=>{
    shader.fragmentShader=hillNoise+shader.fragmentShader.replace('#include <map_fragment>',`
     vec3 turf=texture2D(map,vMapUv*17.).rgb;
     float patches=hillNoise(vMapUv*6.)*.65+hillNoise(vMapUv*24.)*.35;
     float grain=dot(turf,vec3(.213,.715,.072));
     diffuseColor.rgb*=mix(vec3(.74,.74,.58),vec3(1.28,1.06,.91),patches)*(.51+1.48*grain);
     ${w.type==='moon'?'diffuseColor.rgb=vec3(dot(diffuseColor.rgb,vec3(.21,.72,.07)));':''}`);
   };
  }
  mesh.userData.localMaterial=true;root.add(mesh);if(townLight)townEdge(w,data);else woodlandBackdrop(w,data);
 }
 // Sample existing grass, soil and rock maps according to the interpolated surface mask.
 // Bake soft contact shade into the land itself. Distances are measured
 // from each rotated footprint so the shadow follows slopes without a decal.
 function groundLight(w){
  const size=512,k=size/w.n,data=new Uint8Array(size*size).fill(255);
  const town=w.type==='urban';
  // Shade the base of street furniture in the same pass as buildings.
  const props=[];
  if(town)for(const [kind,x,z,ang,len] of w.furniture||[]){
   const [a,b]=kind==='car'?[.138,.056]:kind==='bench'?[.13,.04]:kind==='hedge'?[len/2,.038]:[.015,.015];
   props.push({x,z,ang,a,b,t:kind,small:true});
  }
  for(const o of [...w.objects,...props]){
   if(!town&&!['cabin','tower','windmill','tree','pine','rock'].includes(o.t))continue;
   const tree=o.t==='tree'||o.t==='pine',box=(town&&!tree)||o.t==='tower'||o.t==='cabin';
   const c=Math.cos(o.ang||0),s=Math.sin(o.ang||0);
   const a=o.a*(tree?.28:1),b=o.b*(tree?.28:1);
   const enclosed=town&&box&&!o.small;
   const reach=o.small?.055:Math.min(.32,.13+.21*o.h),r=Math.hypot(a,b)+reach*(enclosed?1.85:1);
   const left=Math.max(0,Math.floor((o.x-r)*k)),right=Math.min(size,Math.ceil((o.x+r)*k));
   const top=Math.max(0,Math.floor((o.z-r)*k)),bottom=Math.min(size,Math.ceil((o.z+r)*k));
   for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
    const dx=(i+.5)/k-o.x,dz=(j+.5)/k-o.z;
    const u=Math.abs(c*dx+s*dz),v=Math.abs(c*dz-s*dx);
    const d=box?Math.hypot(Math.max(0,u-a),Math.max(0,v-b)):
     Math.max(0,Math.hypot(u/a,v/b)-1)*Math.min(a,b);
    const shade=o.small?(o.t==='car'?.87:.58)*(1-smoothstep(0,reach,d)):.42*(1-smoothstep(0,.078,d))+.29*(1-smoothstep(0,reach,d));
    // Reduce skylight in enclosed alleys. Each neighbouring wall
    // blocks part of the sky, even on the side away from the sun.
    const sky=enclosed?1-.23*(1-smoothstep(.035,reach*1.85,d)):1;
    data[j*size+i]=town?Math.round(data[j*size+i]*Math.min(sky,1-shade)):Math.min(data[j*size+i],255*(1-shade));
   }
  }
  const tex=new T.DataTexture(data,size,size,T.RedFormat);
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
 }
 // A continuous field in world coordinates, shared by grass and track edges.
 const hillNoise=`
  float hillHash(vec2 p){
   vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
   q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
  }
  float hillNoise(vec2 p){
   vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
   return mix(mix(hillHash(a),hillHash(a+vec2(1,0)),f.x),
    mix(hillHash(a+vec2(0,1)),hillHash(a+vec2(1)),f.x),f.y);
  }
 `;
 function terrainMaterial(kind,w){
  const m=mat(kind).clone(),photo=!!(usePhoto&&photoTextures.get(kind)),moon=w.type==='moon',forest=w.type==='forest',urban=w.type==='urban';
  // A previous visit to Hills must not tint lunar dust or urban lawns.
  const soil=lab&&(moon||urban)?m.map:(usePhoto&&photoTextures.get('road')?.map)||texture('road').map,stone=(usePhoto&&photoTextures.get('rock')?.map)||texture('rock').map;
  m.onBeforeCompile=shader=>{
   shader.uniforms.grSoil={value:soil};shader.uniforms.grStone={value:stone};shader.uniforms.grPhoto={value:photo?1:0};shader.uniforms.grMoon={value:moon?1:0};shader.uniforms.grForest={value:forest?1:0};shader.uniforms.grUrban={value:urban?1:0};
   shader.vertexShader='attribute vec3 grCover; varying vec3 vGrCover; varying vec2 vGrXZ;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGrCover=grCover; vGrXZ=position.xz;');
   shader.fragmentShader='uniform sampler2D grSoil, grStone; uniform float grPhoto, grMoon, grForest, grUrban; varying vec3 vGrCover; varying vec2 vGrXZ;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float grGreen=clamp(vGrCover.x,0.,1.),grWear=clamp(vGrCover.y,0.,1.),grRock=clamp(vGrCover.z,0.,1.);
    vec3 grBase=diffuseColor.rgb;
    float grL=dot(grBase,vec3(.2126,.7152,.0722));
    vec3 grTarget=grL*mix(vec3(.67,1.23,.49),vec3(.57,1.29,.53),grUrban);
    grTarget=mix(grTarget,grL*vec3(.77,1.16,.63),grForest);
    grBase=mix(grBase,grTarget,grPhoto*grGreen*.92*(1.-grMoon));
    vec3 grDirt=texture2D(grSoil,vGrXZ*5.).rgb;
    float grD=dot(grDirt,vec3(.2126,.7152,.0722));
    grDirt=mix(grDirt,grD*vec3(1.19,1.04,.77),.64*(1.-grMoon));
    vec3 grMineral=texture2D(grStone,vGrXZ*4.).rgb;
    grBase=mix(grBase,grDirt,grWear*mix(.66,.12,grMoon)*clamp(.65+grL*.7,0.,1.));
    grBase=mix(grBase,grMineral,grRock*.48*(1.-grWear));
    diffuseColor.rgb=grBase;`);
  };
  if(lab){
   // Keep the original sample for fine relief. A rotated, wider sample breaks
   // repetition and the same world-space mask drives soil and grass colour.
   const light=townLight||groundLight(w);
   if(!townLight)m.addEventListener('dispose',()=>light.dispose());
   const base=m.onBeforeCompile;
   m.onBeforeCompile=shader=>{
    base(shader);
    const climate=atmosphere(w);
    shader.uniforms.seasonal={value:climate.weather==='snow'?5:1+['spring','summer','autumn','winter'].indexOf(climate.season)};
    shader.uniforms.grLight={value:light};
    shader.uniforms.grSize={value:w.n};
    shader.fragmentShader=hillNoise+'uniform float seasonal;uniform sampler2D grLight; uniform float grSize;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('vec3 grBase=diffuseColor.rgb;',`
     vec2 patchUV=mat2(.81,.586,-.586,.81)*vGrXZ;
     vec3 detail=texture2D(map,patchUV*1.37).rgb;
     float patchL=dot(texture2D(map,patchUV*.29).rgb,vec3(.213,.715,.072));
     float mottling=smoothstep(.07,.43,patchL);
     vec3 grBase=mix(diffuseColor.rgb,detail*diffuse*vColor.rgb,.30);
     float cover=.55*hillNoise(vGrXZ*1.8)+.30*hillNoise(vGrXZ*6.7)+.15*hillNoise(vGrXZ*24.);
     float lush=smoothstep(.24,.77,cover);
     if(grMoon>.5){
      float grey=dot(grBase,vec3(.213,.715,.072));
      grBase=vec3(grey)*mix(.68,1.12,cover);
      grGreen=0.;grWear=0.;
     }else{
     grBase*=mix(.70,1.08,mottling);
     grBase*=mix(vec3(.94,.85,.72),vec3(.59,.82,.50),lush);
     grGreen*=.65+.44*lush;
     grGreen=clamp(grGreen+.47*(mottling-.5),0.,1.);
     grWear=smoothstep(.21,.99,grWear+.38*(mottling-.5));
     if(grForest>.5){
      grGreen*=.34+.28*lush;
      grBase=mix(grBase,detail*vec3(.64,.50,.34),.56);
     }
     }`)
     .replace('diffuseColor.rgb=grBase;',`
      float pigment=dot(grBase,vec3(.213,.715,.072));
      if(seasonal==1.)grBase*=vec3(1.06,1.28,.94);
      if(seasonal==2.)grBase=mix(grBase,pigment*vec3(1.65,1.25,.56),.72*(1.-lush));
      if(seasonal==3.)grBase=mix(grBase,pigment*vec3(1.62,.94,.38),.72-.32*lush);
      if(seasonal>=4.){
       float frost=seasonal==5.?.86:.52*smoothstep(.26,.66,cover);
       grBase=mix(pigment*vec3(1.1,1.,.81),vec3(.51,.59,.67)*(.62+pigment+patchL),frost*(1.-.76*grWear));
       grGreen*=.14;
      }
      float contact=texture2D(grLight,vGrXZ/grSize).r;
      diffuseColor.rgb=grBase*contact*mix(vec3(1.),vec3(.74,.96,.68),lush*grGreen);
      if(grMoon>.5)diffuseColor.rgb=vec3(dot(diffuseColor.rgb,vec3(.213,.715,.072)));`)
     .replace('grPhoto*grGreen*.92','grPhoto*grGreen*.75')
     .replace('vec3(.67,1.23,.49)','vec3(.70,1.23,.43)');
   };
   m.customProgramCacheKey=()=> 'hills-terrain-v1';
  }else m.customProgramCacheKey=()=> 'grid-terrain-cover-v1';return m;
 }

 // Deterministic scene atmosphere: no change to the mapped landmarks.
 const climateCache=new WeakMap();
 function atmosphere(w){
  if(climateCache.has(w))return climateCache.get(w);
  if(!w.enhanced||w.type==='moon')return {season:'',fog:w.type==='forest'?.035:.023,hemi:w.type==='moon'?.35:w.type==='forest'?1.05:1.25,sun:w.type==='moon'?4.1:w.type==='forest'?2.6:3.05,light:0xffedcf};
  // Keep the original season roll. All bearings share this map's weather.
  const r=seeded(w.seed+'/atmosphere/v1'),season=['spring','summer','autumn','winter'][Math.floor(r()*4)];
  const roll=r(),overcast=roll<.38;
  const weather=roll<.14?(season==='winter'?'snow':'rain'):roll<.24?'mist':overcast?'overcast':roll<.64?'broken cloud':'clear';
  const hour=r(),time=hour<.28?'morning':hour<.72?'midday':'late afternoon';
  const result={season,weather,time,overcast,fog:(w.type==='forest'?.035:.023)*(overcast?1.65:season==='winter'?1.35:1),hemi:overcast?1.46:1.12,sun:overcast?1.75:2.95,light:season==='autumn'?0xffe0b5:overcast?0xe9efff:0xffedcf};
  climateCache.set(w,result);return result;
 }
 // Actual 3D ID/depth pass: includes enhanced branches, crowns and other geometry
 // as occluders, rather than relying entirely on the original software renderer.
 let auditTarget=null,auditMaterial=null,auditCache=new WeakMap();
 function auditView(w,p){
  const key=p.px+'/'+p.pz+'/'+p.dir+'/'+usePhoto,prev=auditCache.get(w);if(prev?.has(key))return prev.get(key);
  const W=120,H=70;
  if(!auditTarget){
   auditTarget=new T.WebGLRenderTarget(W,H,{depthBuffer:true,stencilBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
   auditMaterial=new T.ShaderMaterial({side:T.DoubleSide,depthTest:true,depthWrite:true,
    vertexShader:`attribute float grId;
    #ifdef USE_INSTANCING
    attribute float grInstanceId;
    #endif
    varying float vId;
    void main(){vec4 v=vec4(position,1.);vId=grId;
    #ifdef USE_INSTANCING
    v=instanceMatrix*v;vId=grInstanceId;
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*v;}`,
    fragmentShader:`varying float vId;
    void main(){float i=floor(vId+.5);gl_FragColor=vec4(mod(i,256.)/255.,floor(i/256.)/255.,0.,1.);}`});
   auditMaterial.defaultAttributeValues.grId=[0];auditMaterial.defaultAttributeValues.grInstanceId=[0];
  }
  const target=renderer.getRenderTarget(),background=scene.background,override=scene.overrideMaterial,hidden=[];
  let result=null;
  try{
   // Transparent contact shadows are not physical occluders.
   for(let m of root.children){if(m.visible&&m.material.transparent){hidden.push(m);m.visible=false;continue}const geo=m.geometry;if(!geo.getAttribute('grId'))geo.setAttribute('grId',new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count),1));if(m.isInstancedMesh&&!geo.getAttribute('grInstanceId'))geo.setAttribute('grInstanceId',new T.InstancedBufferAttribute(new Float32Array(m.count),1));}
   scene.background=new T.Color(0x000000);scene.overrideMaterial=auditMaterial;
   renderer.setRenderTarget(auditTarget);renderer.clear();renderer.render(scene,camera);
   const pixels=new Uint8Array(W*H*4);renderer.readRenderTargetPixels(auditTarget,0,0,W,H,pixels);
   const count=new Map();for(let k=0;k<pixels.length;k+=4){const id=pixels[k]+pixels[k+1]*256;if(!id)continue;let s=count.get(id)||{n:0,x:0};s.n++;s.x+=(k/4)%W;count.set(id,s)}
   const ids=new Map(w.objects.concat(w.features||[]).map(o=>[o.id,o]));
   const visible=[...count].filter(([id,s])=>ids.has(id)&&s.n>=W*H*.009).map(([id,s])=>({id,kind:ids.get(id).t,area:s.n/(W*H),x:s.x/s.n/W}));
   const spread=visible.length?Math.max(...visible.map(o=>o.x))-Math.min(...visible.map(o=>o.x)):0;
   result={count:visible.length,spread,ok:visible.length>=3&&spread>=.35,visible};
  }catch(e){console.warn('Grid Reference visibility audit unavailable',e)}
  finally{scene.background=background;scene.overrideMaterial=override;for(let m of hidden)m.visible=true;renderer.setRenderTarget(target)}
  if(result){let m=auditCache.get(w);if(!m)auditCache.set(w,m=new Map());m.set(key,result)}return result;
 }
 // Screen-space depth occlusion, sampled only once per still image. Optional
 // HDR target: keep the original direct render if float targets are unavailable.
 let aoTarget=null,aoScene=null,aoCamera=null,aoMaterial=null,aoMesh=null,aoDisabled=false;
 function renderWithAO(w,W,H){
  if(aoDisabled||!renderer.extensions.has('EXT_color_buffer_float')){renderer.render(scene,camera);return}
  const previous=renderer.getRenderTarget();
  try{
   if(!aoTarget){
    aoTarget=new T.WebGLRenderTarget(W,H,{type:T.HalfFloatType,depthBuffer:true,stencilBuffer:false});
    aoTarget.depthTexture=new T.DepthTexture(W,H,T.UnsignedIntType);
    aoScene=new T.Scene();aoCamera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    aoMaterial=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{grColor:{value:aoTarget.texture},grDepth:{value:aoTarget.depthTexture},grTexel:{value:new T.Vector2(1/W,1/H)},grStrength:{value:.45},grFilter:{value:false}},
     vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
     fragmentShader:`uniform sampler2D grColor,grDepth;uniform vec2 grTexel;uniform float grStrength;uniform bool grFilter;varying vec2 vUv;
      float zAt(vec2 uv){float d=texture2D(grDepth,clamp(uv,vec2(0.),vec2(1.))).r;return .045*100./(100.-d*(100.-.045));}
      void main(){vec4 col=texture2D(grColor,vUv);float z=zAt(vUv),ao=0.;
       if(z<99.){for(int i=0;i<8;i++){float a=float(i)*.785398;vec2 delta=vec2(cos(a),sin(a))*grTexel*(3.+2.*mod(float(i),2.));float q=zAt(vUv+delta);float diff=z-q;
        ao+=smoothstep(.008,.045,diff)*(1.-smoothstep(.06,.24,diff));}
        col.rgb*=1.-grStrength*ao/8.;}
       // Soften isolated bright or dark pixels on fine foliage at the final
       // resolution. Leave flat areas and long straight edges alone.
       if(grFilter){
        vec2 dx=vec2(grTexel.x,0.),dy=vec2(0.,grTexel.y);
        vec3 a=texture2D(grColor,vUv-dx).rgb,b=texture2D(grColor,vUv+dx).rgb;
        vec3 c=texture2D(grColor,vUv-dy).rgb,d=texture2D(grColor,vUv+dy).rgb;
        vec3 avg=.25*(a+b+c+d);
        vec3 luma=vec3(.213,.715,.072);
        float impulse=abs(dot(col.rgb-avg,luma))-.25*(abs(dot(a-b,luma))+abs(dot(c-d,luma)));
        col.rgb=mix(col.rgb,avg,.37*smoothstep(.035,.19,impulse));
       }
       gl_FragColor=col;
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
      }`});
    aoMesh=new T.Mesh(new T.PlaneGeometry(2,2),aoMaterial);aoMesh.frustumCulled=false;aoScene.add(aoMesh);
   }else if(aoTarget.width!==W||aoTarget.height!==H){aoTarget.setSize(W,H);aoMaterial.uniforms.grTexel.value.set(1/W,1/H)}
   aoMaterial.uniforms.grFilter.value=lab;
   aoMaterial.uniforms.grStrength.value=w.type==='moon'?.29:townLight?.72:.42;
   renderer.setRenderTarget(aoTarget);renderer.clear();renderer.render(scene,camera);renderer.setRenderTarget(previous);renderer.render(aoScene,aoCamera);
   const gl=renderer.getContext();if(gl.getError()!==gl.NO_ERROR)throw Error('AO render target unavailable');
  }catch(e){aoDisabled=true;console.warn('Grid Reference AO fallback',e);renderer.setRenderTarget(previous);renderer.render(scene,camera)}
 }

 // Context-specific relief: small, non-landmark details inside existing mapped
 // footprints, or aligned to mapped street edges.
 // Loft a rounded body through transverse sections. Cars share a mesh and
 // a zero landmark ID, so they can occlude clues but never count as one.
 function parkedCars(w){
  const pos=[],colors=[],finish=[],curves=new Map();
  for(const [kind,x,z,a] of w.furniture||[]){
   if(kind!=='car')continue;
   const co=Math.cos(a),si=Math.sin(a),rand=seeded(w.seed+'/car/'+x+'/'+z);
   const paint=new T.Color(['#903b33','#395e7a','#c7c3b8','#5e635e'][Math.floor((x+z)*37)%4]);
   const tyre='#16191c',rim='#a4aab0',dark='#24292d',estate=rand()<.45;
   function quad(A,B,C,D,color,surface=0,smooth=false){
    const c=new T.Color(color);
    for(const point of D===A?[A,B,C]:[A,B,C,A,C,D]){
     const [u,y,v]=point;
     if(smooth){
      if(!curves.has(point))curves.set(point,[]);
      curves.get(point).push(finish.length);
     }
     pos.push(x+u*co-v*si,y,z+u*si+v*co);
     colors.push(c.r,c.g,c.b);finish.push(surface);
    }
   }
   // Half width, belt line, roof height and roof width at each station.
   const sections=[[-.146,.042,.085,.088,.038],[-.137,.055,.099,.103,.050],
    [-.108,.059,.102,estate?.143:.111,.046],[-.081,.059,.103,.151,.045],
    [-.026,.059,.103,.154,.046],[-.019,.059,.103,.154,.046],
    [.025,.059,.100,.15,.044],[.078,.059,.098,.109,.052],
    [.123,.055,.091,.099,.049],[.144,.045,.078,.086,.041]];
   const rings=sections.map(([u,b,h,t,k])=>{
    const side=s=>[[u,.045,b*.81*s],[u,.058,b*.99*s],[u,h-.006,b*s],[u,h,b*.95*s],
     [u,t-.004,k*s],[u,t,k*.86*s]];
    return [...side(-1),[u,t+.002,0],...side(1).reverse()];
   });
   for(let j=1;j<rings.length;j++){
    const A=rings[j-1],B=rings[j];
    for(let k=0;k<12;k++){
     const i=Math.min(k,11-k),glass=i===3&&[3,4,6,7].includes(j)||i>=4&&(j===7||j===(estate?2:3));
     const color=glass?(i>=4?'#526774':'#24343f'):i===0?dark:paint.clone().multiplyScalar([1,.74,1.34,.88,1.15,1][i]);
     if(!glass){
      quad(A[k],A[k+1],B[k+1],B[k],color,i===0?0:1,i>=4);
      continue;
     }
     // One continuous windscreen across the roof, with narrow pillars.
     const screen=i>=4;
     if(screen&&k!==4)continue;
     const end=screen?8:k+1,p=A[k],q=A[end],r=B[end],t=B[k];
     const inset=(x,y)=>p.map((_,l)=>(p[l]*(1-y)+q[l]*y)*(1-x)+(t[l]*(1-y)+r[l]*y)*x);
     const left=j===4?0:.07,right=j===3&&!screen?1:.93,border=screen?.042:.075;
     const L=inset(left,border),M=inset(left,1-border),N=inset(right,1-border),R=inset(right,border);
     quad(L,M,N,R,color,2);
     if(screen&&j===7){
      for(const y of [.08,.49]){
       const blade=(x,y)=>{const v=inset(x,y);v[1]+=.0006;return v};
       quad(blade(.87,y),blade(.84,y+.38),blade(.865,y+.38),blade(.895,y),tyre);
      }
     }
     quad(p,L,R,t,paint,1);quad(M,q,r,N,paint,1);
     if(left)quad(p,q,M,L,dark);
     if(right<1)quad(R,N,r,t,dark);
     if(screen){
      // Cap the shallow crown where the flat glazing meets the roof.
      for(const row of [A,B]){
       const mid=[row[4][0],row[4][1],0];
       for(let n=4;n<8;n++)quad(row[n],row[n+1],mid,row[n],dark);
      }
     }
    }
   }
   for(const s of [-1,1]){
    const row=s>0?rings.at(-1):rings[0],u=s>0?.1442:-.1462;
    for(let i=0;i<6;i++)quad(row[i],row[i+1],row[11-i],row[12-i],paint);
    const strip=(v,y,b,h,c,d=0)=>quad(...[[-1,0],[1,0],[1,1],[-1,1]].map(([j,l])=>[u+s*d,y+l*h,v+j*b]),c);
    strip(0,.051,.033,.012,dark);
    strip(0,.049,.041,.002,rim,.001);
    if(s>0){
     quad([u,.066,-.017],[u,.066,.017],[u,.08,.025],[u,.08,-.025],tyre);
     strip(0,.071,.004,.006,rim,.0016);
    }
    if(s>0)for(let j=0;j<3;j++)strip(0,.068+j*.004,.017+j*.002,.001,'#687078',.001);
    strip(0,.055,.017,.009,s>0?'#ebebdc':'#d9a337',.001);
    for(const side of [-1,1]){
     const lamp=(v,y,d)=>[u+s*d,y,side*v];
     quad(lamp(.024,.071,.0005),lamp(.042,.068,.0005),lamp(.042,.081,.0005),lamp(.019,.078,.0005),s>0?'#8d9da3':'#ac2116');
     quad(lamp(.042,.068,.0005),lamp(.056,.076,-.023),lamp(.054,.09,-.023),lamp(.042,.081,.0005),s>0?'#bac3c0':'#8b241a');
     strip(side*.032,.073,.005,.005,s>0?'#fff9db':'#e4b598',.001);
     strip(side*.04,.072,.0016,.007,'#eda74e',.001);
     strip(side*.034,.055,.004,.004,dark,.001);
    }
    const side=(u,y,b,h,d,c)=>quad([u-b,y,s*d],[u+b,y,s*d],[u+b,y+h,s*d],[u-b,y+h,s*d],c);
    for(const x of [-.072,-.009])side(x,.091,.009,.0025,.0596,rim);
    side(-.021,.062,.0007,.035,.0594,dark);
    side(.043,.100,.009,.008,.06,dark);
    // Tapered wing mirror, painted cap and black rubber surround.
    const mirror=(u,v,y)=>[u,y,v*s];
    for(const [y,h,c] of [[.104,.004,dark],[.108,.007,paint]]){
     quad(mirror(.038,.056,y),mirror(.049,.072,y),mirror(.048,.071,y+h),mirror(.037,.056,y+h),c);
     quad(mirror(.049,.072,y),mirror(.034,.072,y),mirror(.034,.071,y+h),mirror(.048,.071,y+h),c);
    }
    quad(mirror(.037,.056,.115),mirror(.048,.071,.115),mirror(.034,.071,.115),mirror(.033,.056,.115),paint);
    for(const u of [-.094,.094]){
     const wheel=(r,yaw,b)=>[u+r*Math.cos(yaw),.055+r*Math.sin(yaw),s*b];
     for(let j=0;j<16;j++){
      const q=j*Math.PI/8,t=q+Math.PI/8;
      quad(wheel(.027,q,.047),wheel(.027,t,.047),wheel(.027,t,.061),wheel(.027,q,.061),tyre);
      for(const [r,b,c] of [[.027,.017,tyre],[.017,.014,rim],[.014,.005,j%2?dark:rim],[.005,0,rim]])
       quad(wheel(r,q,.061),wheel(r,t,.061),wheel(b,t,.061),wheel(b,q,.061),c);
     }
    }
   }
  }
  if(!pos.length)return;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.30,metalness:.32,envMapIntensity:.74}));
  // Smooth neighbouring bonnet and roof panels without rounding the
  // window surrounds, grille or tyres. Only ring vertices share a key.
  const normals=geo.attributes.normal,sum=new T.Vector3(),face=new T.Vector3();
  for(const indices of curves.values()){
   sum.set(0,0,0);
   for(const i of indices)sum.add(face.fromBufferAttribute(normals,i));
   sum.normalize();
   for(const i of indices)normals.setXYZ(i,sum.x,sum.y,sum.z);
  }
  if(townLight){
   geo.setAttribute('finish',new T.Float32BufferAttribute(finish,1));
   mesh.material.onBeforeCompile=shader=>{
    shader.uniforms.carSky={value:landscapeSky(w).tex};
    shader.vertexShader='attribute float finish;varying float coat;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n coat=finish;');
    shader.fragmentShader='uniform sampler2D carSky;varying float coat;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     if(coat>.5){
      vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 sky=texture2D(carSky,equirectUv(ray)).rgb;
      float light=smoothstep(.08,.57,ray.y);
      if(coat>1.5)diffuseColor.rgb*=.26;
      totalEmissiveRadiance+=sky*light*(coat>1.5?.18:.032);
     }`);
   };
  }
  mesh.castShadow=mesh.receiveShadow=mesh.userData.localMaterial=true;root.add(mesh);
 }
 function biomeDetails(w){
  if(!w.enhanced)return;
  const rows=[],H=w.surfaceHeight||w.H,add=(x,y,z,sx,sy,sz,ang,color,id=0,tilt=0)=>rows.push({x,y,z,sx,sy,sz,ang,color,id,tilt});
  const r=seeded(w.seed+'/biome-detail/v1');
  if(w.type==='forest'){
   for(let o of w.objects.filter(o=>o.t==='tree'||o.t==='pine')){
    // Exposed roots, kept within the tree's mapped radius: 3-5 at uneven angles, each a thick
    // flare from the trunk and a thinner tip that slopes down into the soil, in bark colours.
    const rr=seeded(w.seed+'/roots/v2/'+o.id),count=3+Math.floor(rr()*3),start=rr()*6.283,base=H(o.x,o.z);
    for(let j=0;j<count;j++){
     const a=start+(j+(rr()-.5)*.7)*6.283/count,c=Math.cos(a),sn=Math.sin(a),reach=o.a*(.45+rr()*.3),bark=new T.Color('#5a4535').multiplyScalar(.85+rr()*.3);
     const pts=[[o.a*.06,.03],[reach*.45,.01+rr()*.006],[reach,-.01]],thick=[.026+rr()*.008,.013+rr()*.004];
     for(let k=0;k<2;k++){
      const [d0,y0]=pts[k],[d1,y1]=pts[k+1],dm=(d0+d1)/2,x=o.x+c*dm,z=o.z+sn*dm,g0=H(o.x+c*d0,o.z+sn*d0)-base,g1=H(o.x+c*d1,o.z+sn*d1)-base;
      const rise=(y1+g1)-(y0+g0),run=d1-d0;
      add(x,base+(y0+g0+y1+g1)/2,z,Math.hypot(run,rise)+thick[k]*.5,thick[k]*.8,thick[k],-a,bark,o.id,Math.atan2(rise,run));
     }
    }
   }
  }else if(w.type==='urban'){
   parkedCars(w);
   // Small details use the kerb batch and have no landmark ID.
   for(const [kind,x,z,a,len] of w.furniture||[]){
    const metal='#434d4e',wood='#996741',co=Math.cos(a),si=Math.sin(a);
    const part=(u,v,y,l,h,d,c)=>add(x+u*co-v*si,y,z+u*si+v*co,l,h,d,-a,c);
    if(kind==='car')continue;
    if(kind==='bench'){
     for(let i=-1;i<=1;i++)part(0,i*.024,.065,.26,.012,.021,wood);
     for(const u of [-.095,.095])part(u,0,.034,.015,.062,.065,metal);
     for(let i=0;i<3;i++)part(0,-.035,.082+i*.025,.26,.019,.011,wood);
     for(const u of [-.095,.095])part(u,-.043,.084,.012,.116,.008,metal);
    }else if(kind==='hedge'){
     for(let j=0;j<10;j++){
      const h=.08+.033*Math.sin(j*2+z);
      part(len*(j-4.5)/10,0,h/2,len*.102,h,.075,j%2?'#526733':'#455c30');
     }
    }else{
     const h=kind==='lamp'?.51:.115;
     part(0,0,h/2,.016,h,.016,metal);
     part(0,0,.046,.031,.078,.031,metal);
     part(0,0,h,.029,.024,.029,'#e4d9b5');
     if(kind==='lamp')part(.019,0,h+.017,.092,.014,.039,metal);
    }
   }
   const grit=seeded(w.seed+'/kerbs');
   for(let rd of w.roads)for(let j=1;j<rd.points.length;j++){
    let a=rd.points[j-1],b=rd.points[j],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),ang=Math.atan2(dz,dx),N=Math.ceil(l/.095);
    for(let k=0;k<N;k++)for(let sign of [-1,1]){
     const u=(k+.5)/N,x=a[0]+u*dx-sign*dz/l*(rd.width/2+.025),z=a[1]+u*dz+sign*dx/l*(rd.width/2+.025);
     if(w.circles?.some(c=>Math.hypot(x-c.p[0],z-c.p[1])<c.r+.04))continue;
     // No kerb stones across street junctions.
     if(w.roads.some(other=>other!==rd&&other.points.slice(1).some((q,j)=>{let p=other.points[j],vx=q[0]-p[0],vz=q[1]-p[1],f=Math.max(0,Math.min(1,((x-p[0])*vx+(z-p[1])*vz)/(vx*vx+vz*vz||1)));return Math.hypot(x-p[0]-f*vx,z-p[1]-f*vz)<other.width/2+.1})))continue;
     const tint=lab?new T.Color('#8f8a7f').multiplyScalar(.73+.42*r()):'#aaa89b';
     add(x,.025,z,l/N*.974,lab?.022+grit()*.007:.026,.048,-ang,tint);
     if(lab&&grit()<.24){
      // Short clusters of grit and dead leaves against the gutter.
      for(let i=0;i<5;i++){
       const along=(grit()-.5)*.046,across=sign*(.025+grit()*.012);
       add(x+(dx*along+dz*across)/l,.029,z+(dz*along-dx*across)/l,.004+grit()*.009,.002,.005,grit()*3,grit()<.6?'#544634':'#936639');
      }
     }
    }
   }
  }else if(w.type==='moon'){
   for(let o of w.objects){
    const y=w.H(o.x,o.z),co=Math.cos(o.ang),si=Math.sin(o.ang),local=(u,v,k,sx,sy,sz,c)=>add(o.x+u*co-v*si,y+k,o.z+u*si+v*co,sx,sy,sz,-o.ang,c,o.id);
    if(lab&&o.t==='module'){
     // Insulated corner posts, glazing dividers and a service hatch.
     for(const s of [-1,1]){
      local(s*.08,-o.b-.009,.24,.012,.127,.012,'#a8b3bc');
      for(const t of [-1,1])local(s*(o.a-.016),t*o.b,.20,.03,.40,.022,'#e3e3dc');
      local(s*(o.a+.005),0,.16,.015,.25,.17,'#535d65');
      local(s*(o.a+.015),0,.16,.012,.214,.135,'#ced4d5');
      local(s*(o.a+.023),0,.207,.009,.055,.088,'#293847');
     }
    }
    if(lab&&o.t==='habitat'){
     // Follow the 16 facets of the existing pressure shell.
     for(let i=0;i<16;i++){
      const a=o.ang+(i+.5)*Math.PI/8;
      for(const [level,radius] of [[.13,.257],[.235,.235]]){
       add(o.x+Math.cos(a)*radius,y+level,o.z+Math.sin(a)*radius,.014,.014,.40*radius,-a,'#828e96',o.id);
      }
      if(i%2===0)add(o.x+Math.cos(a)*.248,y+.181,o.z+Math.sin(a)*.248,.017,.052,.068,-a,'#2c4253',o.id);
     }
    }
    if(o.t==='module'){
     for(let sign of [-1,1]){local(0,sign*(o.b+.006),.07,2*o.a,.025,.018,'#747a85');local(0,sign*(o.b+.006),o.h-.035,2*o.a,.027,.018,'#b9bec4')}
     for(let k=0;k<4;k++)local(-o.a+(k+.5)*o.a/2,o.b+.008,o.h*.5,.015,o.h*.83,.020,'#a7adb2');
    }else if(o.t==='solar'){
     for(let u of [-o.a,o.a])local(u,0,o.h*.82,.024,.035,2*o.b,'#8b98a7');
     for(let u of [-o.a*.66,o.a*.66])local(u,0,o.h*.29,.022,o.h*.56,.022,'#8c919b');
    }else if(o.t==='habitat'){local(0,0,.09,o.a*1.65,.025,o.b*1.65,'#737b83');for(let sign of [-1,1])local(sign*o.a*.63,0,.065,.045,.10,.045,'#a6a7ae')}
   }
  }else if(w.type==='hills'){
   // Follow the mill's tapered shell. Windows sit below the axle, within
   // the existing footprint and use the parent ID in the visibility pass.
   if(lab&&!w.classic)for(const o of w.objects.filter(o=>o.t==='windmill')){
    for(let side=0;side<4;side++){
     const a=o.ang+side*Math.PI/2,dx=Math.sin(a),dz=-Math.cos(a);
     const pane=(h,r,width,height,depth,colour)=>
      add(o.x+dx*r,w.H(o.x,o.z)+h,o.z+dz*r,width,height,depth,-a,colour,o.id);
     for(const level of [.31,.62]){
      const radius=o.a*(level<.48?1.04-.16*level/.48:.88-.18*(level-.48)/.37);
      const h=level*o.h;
      pane(h,radius-.002,.078,.121,.024,'#554d3e');
      pane(h,radius+.009,.059,.101,.009,'#344452');
      pane(h-.056,radius+.012,.087,.012,.029,'#c5bca7');
      pane(h+.008,radius+.015,.065,.006,.005,'#c5bca7');
      pane(h,radius+.015,.006,.103,.005,'#c5bca7');
     }
    }
   }
   for(let o of w.objects.filter(o=>o.t==='rock')){
    // Granite chips beside the parent boulder, not separate mapped objects.
    for(let k=0;k<3;k++){let a=r()*Math.PI*2,d=o.a*(.77+r()*.12),x=o.x+Math.cos(a)*d,z=o.z+Math.sin(a)*d;add(x,H(x,z)+.004,z,.032+r()*.025,.022,.026+r()*.018,a,'#858279',o.id)}
   }
  }
  if(!rows.length)return;
  const geo=new T.BoxGeometry(1,1,1),mat=new T.MeshStandardMaterial({roughness:.92,envMapIntensity:.13}),mesh=new T.InstancedMesh(geo,mat,rows.length),obj=new T.Object3D();
  if(townLight)mat.onBeforeCompile=shader=>{
   // Shared world coordinates keep the stone grain continuous across faces.
   shader.vertexShader='varying vec3 kerbPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n kerbPos=(instanceMatrix*vec4(position,1.)).xyz;');
   shader.fragmentShader=hillNoise+'varying vec3 kerbPos;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec2 st=kerbPos.xz+kerbPos.y;
    float grit=hillNoise(st*345.)+.5*hillNoise(st*85.);
    float dirt=1.-smoothstep(.026,.042,kerbPos.y+.006*(grit-.75));
    diffuseColor.rgb*=mix(1.,.52+.61*grit-.29*dirt,1.-smoothstep(.038,.065,kerbPos.y));`);
  };
  geo.setAttribute('grInstanceId',new T.InstancedBufferAttribute(new Float32Array(rows.map(v=>v.id)),1));
  rows.forEach((v,i)=>{obj.position.set(v.x,v.y,v.z);obj.rotation.set(0,v.ang,v.tilt||0);obj.scale.set(v.sx,v.sy,v.sz);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,new T.Color(v.color));});mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
 }

 // Hills has one short mapped channel. Measure the distance to its actual
 // centreline, including the round ends, rather than stretching a blue tile.
 function streamMaterial(w){
  const stream=w.features.find(f=>f.kind==='stream'),points=stream.points;
  const legs=points.slice(1).map(([x,z],i)=>{
   const [a,b]=points[i];return new T.Vector4(a,b,x-a,z-b);
  });
  const m=new T.MeshStandardMaterial({roughness:.31,envMapIntensity:.92,side:T.DoubleSide});
  m.customProgramCacheKey=()=> 'hills-water-'+legs.length;
  m.onBeforeCompile=shader=>{
   shader.uniforms.channel={value:legs};
   shader.uniforms.halfWidth={value:stream.width*.5};
   shader.vertexShader='varying vec2 riverXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n riverXZ=position.xz;');
   shader.fragmentShader=hillNoise+`varying vec2 riverXZ;
    uniform float halfWidth;
    uniform vec4 channel[${legs.length}];
   `+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
    float dist=1.e4;
    for(int i=0;i<${legs.length};i++){
     vec2 p=riverXZ-channel[i].xy,leg=channel[i].zw;
     float t=clamp(dot(p,leg)/max(1.e-7,dot(leg,leg)),0.,1.);
     dist=min(dist,length(p-leg*t));
    }
    vec2 axis=normalize(channel[0].zw);
    vec2 st=vec2(dot(riverXZ,axis),dot(riverXZ,vec2(-axis.y,axis.x)));
    float bed=hillNoise(riverXZ*78.);
    float bank=smoothstep(.44,1.04,dist/halfWidth+.22*(bed-.5));
    float wave=hillNoise(st*vec2(65.,36.)+bed*.42)+.50*hillNoise(st*vec2(135.,62.));
    vec3 deep=vec3(.044,.141,.155)*(.70+.38*wave);
    diffuseColor.rgb=mix(deep,vec3(.16,.18,.125)*(.45+bed),bank);
   `).replace('#include <normal_fragment_maps>',`
    vec2 tilt=.43*(wave-.75)*axis+.24*(bed-.5)*vec2(axis.y,-axis.x);
    vec3 up=normalize(mat3(viewMatrix)*vec3(tilt.x,1.,tilt.y));
    normal=normalize(mix(normal,up,.82));
   `);
  };
  return m;
 }
 // Draw the inset frame, boards and straps on the existing door quad.
 function millDoorMaterial(){
  const m=mat('plain').clone();m.vertexColors=false;
  m.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec2 doorUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n doorUV=uv;');
   shader.fragmentShader=hillNoise+'varying vec2 doorUV;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    vec2 p=doorUV;
    float frame=step(.418,abs(p.x-.5))+step(.94,p.y);
    float plank=smoothstep(.0,.09,fract(5.*p.x));
    float iron=1.-smoothstep(.012,.026,abs(abs(p.y-.46)-.26));
    vec3 wood=vec3(.19,.094,.045)*(.52+.29*plank+.32*hillNoise(p*vec2(35.,4.)));
    diffuseColor.rgb=mix(mix(wood,vec3(.028,.024,.021),iron),vec3(.29,.22,.15),min(frame,1.));
   `);
  };
  return m;
 }
 // The sail UV runs from hub to tip and from spar to trailing edge.
 function sailMaterial(){
  const m=mat('plain').clone();m.roughness=.96;
  m.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec2 cloth;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n cloth=uv;');
   shader.fragmentShader=hillNoise+'varying vec2 cloth;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    float fold=fract(cloth.x*5.);
    float seam=smoothstep(.0,.12,min(fold,1.-fold));
    float grime=hillNoise(cloth*vec2(14.,3.));
    float hem=smoothstep(.01,.09,min(cloth.y,1.-cloth.y));
    diffuseColor.rgb*=mix(vec3(.42,.34,.25),vec3(.80+.15*grime),hem)
      *(.73+.27*seam)*(.91+.09*sin(fold*3.14159));
   `);
  };
  return m;
 }
 // Project stone in world space so adjoining facets share the same grain.
 // Only the shading changes. Keep the original positions and object IDs.
 function uplandMaterial(kind,w){
  // Reuse the rock grain for limewash and the existing timber for boarding.
  const m=mat(kind==='limewash'?'rock':kind==='render'?'fired':kind).clone();
  if(kind==='limewash'){
   m.normalMap=null;m.roughnessMap=null;m.bumpMap=null;m.roughness=.97;
   m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
     float grit=texture2D(map,vMapUv).g;
     float wear=texture2D(map,vMapUv*vec2(.36,.13)).g;
     float runoff=texture2D(map,vMapUv*vec2(2.8,.19)).g;
     diffuseColor.rgb*=mix(vec3(.53,.55,.46),vec3(.99),smoothstep(.035,.44,wear+.24*runoff))*(.82+.47*grit);`);
   };
   return m;
  }
  if(kind==='glass'){
   m.roughness=.14;m.envMapIntensity=1.23;m.metalness=.48;
   if(w.type==='urban'){
    // Use the current sky for oblique reflections. Dark, varied interiors
    // remain visible when facing a window straight on.
    m.onBeforeCompile=shader=>{
     streetBlocks(shader,w);
     shader.uniforms.townSky={value:landscapeSky(w).tex};
     shader.vertexShader='attribute vec3 grCover;varying vec3 pane;varying vec3 panePos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n panePos=position;pane=grCover;');
     shader.fragmentShader=hillNoise+'uniform sampler2D townSky,blocks;uniform float sideLength;varying vec3 pane;varying vec3 panePos;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec3 eye=normalize(vViewPosition);
      vec3 dir=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
      vec3 sky=texture2D(townSky,equirectUv(dir)).rgb;
      vec3 reflected=sky*smoothstep(-.16,.30,dir.y);
      for(int i=1;i<=18;i++){
       vec3 pt=panePos+dir*(.09+.105*float(i));
       if(min(pt.x,pt.z)<0.||max(pt.x,pt.z)>sideLength||pt.y<0.)break;
       vec4 block=texture2D(blocks,pt.xz/sideLength);
       if(block.a*2.>pt.y){
        float band=smoothstep(.25,.3,fract(pt.y*4.))*(1.-smoothstep(.85,.9,fract(pt.y*4.)));
        reflected=block.rgb*(.77-.47*band)+vec3(.025,.03,.04);break;
       }
      }
      float glint=pow(max(0.,1.-abs(dot(normal,eye))),3.);
      // Offset the curtains behind the glass according to viewing angle.
      vec3 view=inverseTransformDirection(eye,viewMatrix);
      vec3 n=inverseTransformDirection(normal,viewMatrix);
      vec2 uv=pane.xy-.092*vec2(dot(view.xz,abs(n.zx)),view.y)/max(.34,abs(dot(eye,normal)));
      float edge=min(uv.x,1.-uv.x);
      float reveal=smoothstep(.0,.06,min(edge,min(uv.y,1.-uv.y)));
      float folds=.66+.24*sin(uv.x*57.)+.1*sin(uv.x*94.);
      float curtains=folds*(1.-smoothstep(.12,.15,edge-.17*pane.z));
      float blind=(.55+.18*sin(uv.y*114.))*smoothstep(pane.z-.02,pane.z,uv.y);
      float cloth=pane.z<0.?0.:pane.z<.45?blind:curtains;
      diffuseColor.rgb*=.27+.24*reveal;
      totalEmissiveRadiance+=reflected*(.22+.47*glint)+vec3(.22,.195,.16)*cloth*reveal*(1.-glint);`);
    };
   }
   return m;
  }
  if(kind==='ashlar'||kind==='fired'||kind==='render'){
   const plaster=kind==='render';
   m.bumpScale=kind==='ashlar'?.0035:.0016;
   if(plaster){
    m.bumpMap=null;
    m.customProgramCacheKey=()=> 'town-render';
   }
   // A neighbouring wall cuts out cool skylight and returns some of its
   // colour. Sample along three outward rays, keeping direct sun separate.
   m.onBeforeCompile=shader=>{
    streetBlocks(shader,w);
    shader.vertexShader='attribute vec3 grCover;varying vec3 wallSize;varying vec3 facade;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n facade=position;wallSize=grCover;');
    shader.fragmentShader=hillNoise+'uniform sampler2D blocks;uniform float sideLength;varying vec3 wallSize;varying vec3 facade;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     vec2 p=vec2(facade.x+facade.z,facade.y);
     float damp=hillNoise(p*vec2(12.,2.4))*.6+hillNoise(p*vec2(41.,7.))*.4;
     float foot=smoothstep(.01,.18,p.y+.09*(damp-.5));
     diffuseColor.rgb*=mix(.48,1.,foot)*(.70+.50*damp+.12*hillNoise(p*120.));
     if(wallSize.y>0.){
      float top=wallSize.z;
      float pitch=(top-.12)/max(1.,floor(top/.26));
      float sill=.101+pitch*max(0.,floor((p.y-.101)/pitch+.5));
      float dx=max(abs(abs(wallSize.x)-wallSize.y*.48)-wallSize.y*.22,0.);
      float dy=max(0.,sill-p.y);
      float shade=1.-smoothstep(.0,.051,length(vec2(dx,dy)));
      diffuseColor.rgb*=1.-.45*shade*(1.-smoothstep(sill,sill+.01,p.y));
      diffuseColor.rgb*=.58+.42*smoothstep(0.,.065,abs(p.y-top));
     }
     totalEmissiveRadiance+=diffuseColor.rgb*.034;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
     vec2 outward=inverseTransformDirection(normal,viewMatrix).xz;
    `).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
     vec3 fill=vec3(0.);
     for(int i=-1;i<=1;i++){
      vec2 ray=outward+float(i)*.76*vec2(-outward.y,outward.x);
      float covered=0.;
      for(int j=0;j<4;j++){
       float dist=.105+.105*float(j*j);
       vec2 at=(facade.xz+ray*dist)/sideLength;
       if(min(at.x,at.y)<0.||max(at.x,at.y)>1.)break;
       vec4 hit=texture2D(blocks,at);
       float amount=smoothstep(0.,.07+dist*1.28,hit.a*2.-facade.y);
       fill+=max(0.,amount-covered)*(hit.rgb*.48-vec3(.63));
       covered=max(covered,amount);
      }
     }
     reflectedLight.indirectDiffuse*=1.+fill/3.;
     reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.085,.067,.046)*exp(-4.*facade.y);
    `);
    if(plaster)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
     vec2 stoneUV=vec2(facade.x+facade.z,facade.y);
     float grit=hillNoise(stoneUV*192.);
     diffuseColor.rgb*=vec3(.73+.16*grit+.08*hillNoise(stoneUV*7.));`);

   };
   return m;
  }
  const stone=kind==='rock';
  if(stone){
   // The original tangent basis changes at every facet. Derive relief from
   // the blended colour instead, so the seams don't reappear in highlights.
   m.normalMap=null;m.roughnessMap=null;m.bumpMap=null;m.roughness=.88;
  }
  m.onBeforeCompile=shader=>{
   shader.uniforms.airless={value:w.type==='moon'};
   const vary='varying vec3 hillPos,hillNormal;\n';
   shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n hillPos=position;hillNormal=normal;');
   shader.fragmentShader='uniform bool airless;\n'+vary+shader.fragmentShader;
   if(stone){
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
     vec3 coord=hillPos*2.65;
     vec3 weights=pow(abs(normalize(hillNormal)),vec3(3.));
     weights/=max(.001,weights.x+weights.y+weights.z);
     vec3 mineral=texture2D(map,coord.zy).rgb*weights.x+
       texture2D(map,coord.xz).rgb*weights.y+texture2D(map,coord.xy).rgb*weights.z;
     float relief=dot(mineral,vec3(.213,.715,.072));
     float moss=smoothstep(.23,.65,texture2D(map,hillPos.xz*.83).g)*smoothstep(.15,.85,hillNormal.y);
     if(airless){moss=0.;mineral=vec3(relief);}
     diffuseColor.rgb*=mineral*mix(vec3(1.),vec3(.81,.95,.48),moss*.72);`)
     .replace('#include <normal_fragment_maps>',`
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 sx=cross(dy,normal),sy=cross(normal,dx);
      float det=dot(dx,sx);
      vec3 grad=(sx*dFdx(relief)+sy*dFdy(relief))*sign(det);
      normal=normalize(normal-.002*grad/max(abs(det),1.e-9));`);
   }else{
    shader.fragmentShader=hillNoise+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
     vec2 st=vec2(hillPos.x+hillPos.z,hillPos.y);
     float stains=texture2D(map,st*vec2(1.41,.42)).g;
     float flecks=texture2D(map,st*vec2(2.37,1.6)).g;
     float rain=hillNoise(st*vec2(26.,2.5))*.7+hillNoise(st*vec2(80.,8.))*.3;
     float grime=smoothstep(.46,.88,rain)*(.58+.42*hillNoise(st*5.));
     diffuseColor.rgb*=mix(vec3(1.),vec3(.60,.64,.48),grime)*(.79+.22*stains+.13*flecks);`);
   }
  };
  m.customProgramCacheKey=()=> 'upland-'+kind;
  return m;
 }
 function build(w){
  for(const m of root.children.slice()){root.remove(m);m.geometry.dispose();if(m.isInstancedMesh||m.userData.localMaterial){m.material.dispose();m.dispose?.()}}
  townLight?.dispose();townLight=lab&&w.type==='urban'?groundLight(w):null;
  townBlocks?.dispose();townBlocks=townLight?blockMap(w):null;
  nearDetail=null;let groups=new Map(),ids=new Map(w.objects.concat(w.features||[]).map(o=>[o.id,o])),climate=atmosphere(w);
  const finishes=new Map();
  if(lab&&w.type==='hills')for(const o of w.objects){
   const r=seeded(w.seed+'/finish/'+o.id)();
   if(o.t==='cabin')finishes.set(o.id,r<.6?'timber':'limewash');
   if(o.t==='windmill'&&r<.55)finishes.set(o.id,'limewash');
   if(o.t==='tower'&&r<.34)finishes.set(o.id,'limewash');
  }
  if(townLight)for(const o of w.objects){
   if(['gable','flat'].includes(o.t)&&seeded(w.seed+'/render/'+o.id)()<.37)finishes.set(o.id,'render');
  }
  for(const f of visualFaces(w,ids)){
   const o=ids.get(f.id),col=new T.Color(f.c).multiplyScalar(f.detailShade||1);if(f.kind==='terrain'){col.lerp(new T.Color(w.ground),.72);}
   for(let j=1;j<f.v.length-1;j++){
    let a=f.v[0],b=f.v[j],c=f.v[j+1];
    if(o&&(o.t==='tree'||o.t==='pine')&&classify(w,f,o,{y:0})==='leaves'){
     if(bareTree(w,o))continue;
     const crown=w.type==='forest'?.88:lab&&w.type==='hills'?.36:.70;
     const taper=v=>{
      const x=v[0]-o.x,z=v[2]-o.z;
      let scale=crown;
      if(lab&&w.type==='forest'){
       // Shared vertices get the same offset, leaving the branch tips intact.
       const phase=o.id*2.4+v[1]*14;
       scale*=.94+.10*Math.sin(3*Math.atan2(z,x)+phase);
      }
      return [o.x+x*scale,v[1],o.z+z*scale];
     };a=taper(a);b=taper(b);c=taper(c);
    }
    let n=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).cross(new T.Vector3(c[0]-a[0],c[1]-a[1],c[2]-a[2]));
    if(n.lengthSq()<1e-14)continue;n.normalize();
    // Upward ground normals prevent inverted ground lighting. Double-sided materials handle walls.
    let flip=!o&&n.y<0;if(flip){n.negate();[b,c]=[c,b]}
    const source=classify(w,f,o,n);
    // Only the tapered shell has a ring of vertices at each of these radii.
    // Preserve the cap, axle, door and sails when applying a wall finish.
    const mill=lab&&o?.t==='windmill'&&!w.classic&&source==='brick'&&
     f.v.every(p=>[1.04,.88,.70].some(r=>Math.abs(Math.hypot(p[0]-o.x,p[2]-o.z)-o.a*r)<.00001));
    const finish=source==='brick'&&(o?.t!=='windmill'||mill)&&finishes.get(f.id);
    // Suppress the original narrow masonry bands on boarded/plastered walls.
    if(finish&&finish!=='render'&&o.t!=='windmill'&&f.v.length===4&&
     Math.abs(Math.abs(f.v[2][1]-f.v[0][1])-.004)<1e-6)continue;
    const door=lab&&o?.t==='windmill'&&!w.classic&&f.c==='#51483c';
    const sail=lab&&o?.t==='windmill'&&!w.classic&&f.c==='#eee4cb';
    const wall=lab&&w.type==='urban'&&o&&source==='brick'&&(o.t==='church'?'ashlar':finish||'fired');
    // The procedural courses already supply the joints on these walls.
    if(wall&&f.v.length===4&&Math.abs(Math.max(...f.v.map(p=>p[1]))-Math.min(...f.v.map(p=>p[1]))-.004)<1e-6)continue;
    const kind=wall||(door?'millDoor':sail?'sail':lab&&f.kind==='stream'?'channel':finish||source),land=f.kind==='terrain'||f.kind==='grass',track=f.kind==='track'||f.kind==='road',key=kind+(o?'|object':land?'|land':track?'|track':'|ground');
    let g=groups.get(key);if(!g){g={kind,object:!!o,land,track,p:[],n:[],c:[],uv:[],cover:[],ids:[]};groups.set(key,g)}
    const scale=kind==='limewash'?3.2:lab&&kind==='timber'?7.5:scales[kind]||1;
    // Align wall UVs with the actual face rather than with an arbitrary global axis.
    let tangent=new T.Vector3(n.z,0,-n.x);if(tangent.lengthSq()<.01)tangent.set(1,0,0);tangent.normalize();
    for(let v of [a,b,c]){
     if(door&&f.v.indexOf(v)<2){
      // Follow the flare of the masonry at the base, leaving the top fixed.
      g.p.push(v[0]+.025*o.b*Math.sin(o.ang),v[1],v[2]-.025*o.b*Math.cos(o.ang));
     }else g.p.push(...v);
     g.ids.push(f.id||0);if(f.kind==='terrain'){const e=.025,nn=new T.Vector3(w.H(v[0]-e,v[2])-w.H(v[0]+e,v[2]),2*e,w.H(v[0],v[2]-e)-w.H(v[0],v[2]+e)).normalize();g.n.push(nn.x,nn.y,nn.z)}else g.n.push(n.x,n.y,n.z);// Photographs already contain calibrated colour; avoid multiplying by the full original tint. Keep some landmark colour and face shading.
     let shade=usePhoto&&photoTextures.get(kind)?col.clone().lerp(new T.Color(0xffffff),o?.t==='rock'?.55:.86):col.clone();
     if(land){const ctx=terrainContext(w,v[0],v[2]);g.cover.push(ctx.green,ctx.wear,ctx.rock);
      if(w.type!=='moon'&&!(usePhoto&&photoTextures.get(kind))){const grass=new T.Color(w.type==='forest'?'#657d4d':w.type==='urban'?'#76974d':'#83934e'),earth=new T.Color(w.type==='forest'?'#80725b':'#a79a75');shade.lerp(earth,.24*(1-ctx.green)).lerp(grass,ctx.green*.43)}
     }
     if(w.enhanced&&land&&w.type!=='moon'){
      const s=climate.season;if(s==='autumn'||s==='winter')shade.lerp(new T.Color(s==='autumn'?'#a29665':'#a5aa91'),s==='autumn'?.16:.23);
     }
     if(w.enhanced&&kind==='leaves'&&o?.t==='tree'&&(climate.season==='autumn'||climate.season==='winter'))shade.lerp(new T.Color(climate.season==='autumn'?'#ac8d4c':'#8d9774'),climate.season==='autumn'?.36:.24);
     if(townLight&&kind==='glass'&&o){
      const corner=f.v.indexOf(v),p=f.v[0];
      g.cover.push(corner===1||corner===2?1:0,corner>=2?1:0,
       o.t==='church'||o.t==='office'||o.front==='shop'&&p[1]<.28?-1:Math.abs(Math.sin(p[0]*73+p[1]*47+p[2]*31+o.id)));
     }
     if(wall&&o){
      // Interpolate distance along the wall to place the soft penumbra
      // under each actual sill, including the rotated terraces.
      const across=Math.abs(n.x)>Math.abs(n.z);
      const span=(across!==!!o.ang)?o.b:o.a;
      const regular=['flat','gable','tower'].includes(o.t);
      g.cover.push(across?v[2]-o.z:v[0]-o.x,regular?span:0,o.h);
      // Map paint is a clue. Preserve hue on the shaded sides and keep
      // tonal variation from the masonry rather than adding a brown wash.
      const paint=new T.Color(o.c);
      const grey=(paint.r+paint.g+paint.b)/3;
      paint.lerp(new T.Color(grey,grey,grey),-.24);
      shade.lerp(paint,.72).multiplyScalar(1.20+.26*smoothstep(0,.15,v[1]));
     }
     if(kind==='limewash')shade.lerp(new T.Color('#e2ddca'),.47);
     if(lab&&kind==='timber'&&w.type==='hills')shade.lerp(new T.Color('#8d6345'),.45);
     if(lab&&w.type!=='urban'&&o&&['windmill','tower','cabin'].includes(o.t)&&source==='brick'){
      const height=v[1]-w.H(o.x,o.z);
      shade.multiplyScalar(.62+.38*smoothstep(-.03,.19,height));
     }
     if(track)shade=trackColor(w).multiplyScalar(.94+.06*Math.sin(v[0]*13.1+v[2]*9.7));
     else if(o&&w.type==='forest'&&(o.t==='cabin'||o.t==='tower')&&(kind==='timber'||kind==='timbervertical'))shade.lerp(new T.Color(o.t==='tower'?'#887354':'#997454'),lab?.08:.27);
     g.c.push(shade.r,shade.g,shade.b);
     // Join the brick courses around the round shell using an integral
     // number of repeats. Unwrap each triangle across the angle seam.
     if(sail||door){
      const corner=f.v.indexOf(v);
      g.uv.push(corner===1||corner===2?1:0,corner>=2?1:0);
     }else if(mill&&kind==='brick'){
      const turn=p=>Math.atan2(p[2]-o.z,p[0]-o.x)/(2*Math.PI),u=turn(v);
      g.uv.push((u+Math.round(turn(a)-u))*7,(v[1]-w.H(o.x,o.z))*5.6);
     }else if(f.kind==='terrain'||f.kind==='grass'||f.kind==='track'||Math.abs(n.y)>.65)g.uv.push(v[0]*scale,v[2]*scale);else g.uv.push((v[0]*tangent.x+v[2]*tangent.z)*scale,v[1]*scale);
    }
   }
  }
  for(let g of groups.values()){
   // Partially average adjacent stone normals, retaining the larger fractures.
   if(lab&&g.kind==='rock'&&g.object){
    const sums=new Map(),keys=[];
    for(let i=0;i<g.p.length;i+=3){
     const key=g.ids[i/3]+'/'+g.p.slice(i,i+3).join(',');
     keys.push(key);
     if(!sums.has(key))sums.set(key,new T.Vector3());
     sums.get(key).add(new T.Vector3().fromArray(g.n,i));
    }
    for(const n of sums.values())n.normalize();
    keys.forEach((key,j)=>new T.Vector3().fromArray(g.n,j*3).lerp(sums.get(key),.74).normalize().toArray(g.n,j*3));
   }
   let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(g.p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(g.n,3));geo.setAttribute('color',new T.Float32BufferAttribute(g.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(g.uv,2));geo.setAttribute('grId',new T.Float32BufferAttribute(g.ids,1));geo.computeBoundingSphere();
   if(g.land||(townLight&&g.kind==='glass'&&g.object)||g.kind==='fired'||g.kind==='ashlar'||g.kind==='render')geo.setAttribute('grCover',new T.Float32BufferAttribute(g.cover,3));
   const weathered=lab&&g.object&&['rock','brick','glass','roof','limewash','timber','fired','ashlar','render'].includes(g.kind);
   const surface=['channel','sail','millDoor'].includes(g.kind);
   const paving=townLight&&g.kind==='paving';
   const material=paving?flagstones(w):g.kind==='millDoor'?millDoorMaterial():g.kind==='channel'?streamMaterial(w):g.kind==='sail'?sailMaterial():g.land?terrainMaterial(g.kind,w):g.track?trackMaterial(g.kind,w):weathered?uplandMaterial(g.kind,w):mat(g.kind);
   let m=new T.Mesh(geo,material);if(paving||g.land||g.track||weathered||surface)m.userData.localMaterial=true;m.castShadow=g.object;m.receiveShadow=true;root.add(m);
  }
  buildHorizon(w);foliage(w);architecturalDetail(w);roofDetail(w);if(!lab||w.type==='moon')contactShadows(w);smallGroundDetail(w);understory(w);biomeDetails(w);const sky=landscapeSky(w);scene.background=sky.tex;scene.environment=sky.env.texture;scene.backgroundIntensity=1;scene.environmentIntensity=.75;
  const extent=w.n*.79+1.5;sun.position.set(w.n/2-extent*.7,extent*.95,w.n/2+extent*.45);sun.target.position.set(w.n/2,0,w.n/2);
  // Include the tallest roofs at any sun bearing, even on a six-cell map.
  const span=townLight?Math.hypot(w.n*Math.SQRT1_2,1.8)+.05:extent;
  Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:extent*4});sun.shadow.camera.updateProjectionMatrix();
  hemi.color.setHex(townLight?0xc6deff:0xd9e9ff);
  hemi.groundColor.setHex(townLight?0xb69b80:0x9b8c71);
  sun.shadow.normalBias=townLight?.0035:.006;
  hemi.intensity=climate.hemi;sun.intensity=climate.sun;sun.color.setHex(climate.light);
  scene.fog=w.type==='moon'?null:new T.FogExp2(0xc0d1db,climate.fog);
  // PCFSoft has a fixed kernel in Three r180. PCF honours the light
  // radius, giving the softer sky light a broader edge than direct sun.
  const shadowType=lab?T.PCFShadowMap:T.PCFSoftShadowMap;
  if(renderer.shadowMap.type!==shadowType){
   renderer.shadowMap.type=shadowType;
   for(const material of materials.values())material.needsUpdate=true;
  }
  sun.shadow.radius=lab?(climate.overcast?3.4:1.85):2;
  sun.shadow.intensity=lab?(climate.overcast?.58:.88):1;
  renderer.toneMappingExposure=lab?.95:1.13;
  if(lab&&w.type==='moon'){
   // No haze, vegetation or amber sunlight. Preserve contrast in deep shadows.
   sun.color.setHex(0xfffdf8);sun.position.y=extent*.67;
   sun.intensity=3.65;hemi.intensity=.54;scene.environmentIntensity=.95;
   sun.shadow.radius=.78;sun.shadow.intensity=1;
  }else if(lab){
   const grey=climate.overcast;
   // Keep foreground contrast while cooling distant ridges and buildings.
   scene.fog=new T.FogExp2(grey?0xcad2d4:0xb6cadd,grey?.091:.071);
   hemi.intensity=grey?1.53:.97;sun.intensity=grey?.75:2.98;
   if(!climate.time)sun.position.y=extent*.72;
   scene.environmentIntensity=grey?.86:.59;
   if(w.type==='forest'){
    scene.fog=new T.FogExp2(0xbacac6,grey?.11:.080);
    hemi.intensity=grey?1.46:1.12;sun.intensity=grey?.9:2.55;
   }else if(w.type==='urban'){
    scene.fog=new T.FogExp2(grey?0xc3cfd5:0xb3c9e1,grey?.123:.093);
    sun.color.setHex(grey?0xfff6e9:0xffe2be);
    sun.shadow.radius=grey?3.8:1.55;
    hemi.intensity=grey?1.04:.96;
    sun.intensity=grey?2.66:4.34;sun.shadow.intensity=grey?.94:.98;
    if(!climate.time)sun.position.y=extent*.66;
    scene.environmentIntensity=grey?.46:.34;
   }
  }
  if(lab&&climate.time){
   const early=climate.time==='morning',low=climate.time!=='midday';
   const {x,y,z}=solarDirection(climate);
   sun.position.set(x,y,z).multiplyScalar(extent).add(sun.target.position);
   if(low){
    if(!climate.overcast)sun.color.setHex(early?0xffdfb9:0xffc28b);
   }
   if(climate.weather==='broken cloud'){sun.intensity*=.81;sun.shadow.radius=2.45}
   if(climate.overcast){
    sun.intensity*=.66;hemi.intensity*=1.18;
    sun.color.setHex(0xe5edff);
    scene.fog=new T.FogExp2(0xc7d1d5,climate.weather==='mist'?.188:climate.weather==='snow'?.15:.115);
   }else if(low)scene.fog=new T.FogExp2(early?0xe0dbcc:0xf0c8aa,.103);
  }
  current=w;auditCache.delete(w);renderer.shadowMap.needsUpdate=true;
 }
 function render(w,p,dst,photographic=false,enhancedPhoto=photographic){
  usePhoto=photographic;
  lab=enhancedPhoto&&photographic;
  if(lost||renderer.getContext().isContextLost())throw Error('Three.js context lost');
  // Render at the actual displayed pixel density, rather than enlarging a 720px image.
  const gl=renderer.getContext(),limit=Math.min(1920,renderer.capabilities.maxTextureSize,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  // Two device pixels per CSS pixel is visually indistinguishable on phones at this size and far cheaper than three.
     const css=dst.getBoundingClientRect().width||720,dpr=Math.min(2,window.devicePixelRatio||1);
  const W=Math.max(12,Math.floor(Math.min(limit,Math.max(720,css*dpr))/12)*12),H=W*7/12;
  // The depth post-pass renders into a single-sample target. Downsample
  // small Urban views to smooth long edges, within the existing pixel cap.
  const width=lab&&w.type==='urban'?Math.min(Math.floor(limit/12)*12,Math.max(W,1260)):W;
  if(canvas.width!==width||canvas.height!==width*7/12)renderer.setSize(width,width*7/12,false);
  if(builtLab!==lab||current!==w||builtPhoto!==usePhoto||(usePhoto&&builtPhotoRevision!==photoRevision)){build(w);builtLab=lab;builtPhotoRevision=photoRevision;builtPhoto=usePhoto;}
  if(nearDetail){root.remove(nearDetail);nearDetail.geometry.dispose();nearDetail.material.dispose();nearDetail.dispose?.();}
  nearDetail=smallGroundDetail(w,p)||null;
  let [dx,dz]=Number.isInteger(p.dir)?[[0,-1],[1,0],[0,1],[-1,0]][p.dir]:[Math.sin(p.dir*Math.PI/2),-Math.cos(p.dir*Math.PI/2)],y=w.H(p.px,p.pz)+(w.type==='urban'?.23:.25);
  camera.position.set(p.px,y,p.pz);camera.lookAt(p.px+dx,y,p.pz+dz);camera.updateMatrixWorld();
  renderWithAO(w,canvas.width,canvas.height);if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Three.js draw failed');
  // The photograph is a still. Draw a sparse, repeatable foreground
  // exposure after the depth pass without introducing new landmark IDs.
  const weather=lab&&atmosphere(w).weather;
  return {canvas,W,H,weather,view:p.dir};
 }
 function dispose(){disposed=true;for(let pair of photoTextures.values())if(pair)for(let tex of Object.values(pair))tex.dispose();for(let m of root.children){m.geometry.dispose();if(m.isInstancedMesh||m.userData.localMaterial){m.material.dispose();m.dispose?.()}}for(let m of materials.values())m.dispose();for(let pair of textures.values())for(let t of Object.values(pair))t.dispose();for(let e of envs.values()){e.tex.dispose();e.env.dispose()}townBlocks?.dispose();townLight?.dispose();contactTexture?.dispose();auditTarget?.dispose();auditMaterial?.dispose();aoTarget?.dispose();aoMaterial?.dispose();aoMesh?.geometry.dispose();sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss();}
 return {render,dispose,prepare,auditView,atmosphereLabel(w){const a=atmosphere(w);return [a.season,a.weather,lab?a.time:''].filter(Boolean).join(' · ')},photoInfo(w){
  const wanted=photoWanted(w),used=wanted.filter(k=>photoTextures.get(k)&&root.children.some(m=>!m.isInstancedMesh&&m.material.map===photoTextures.get(k).map));
  return {count:used.length,total:wanted.length,errors:[...photoErrors].filter(([k])=>wanted.some(x=>k.startsWith(x+'-'))).map(([k,v])=>k+': '+v).join('; ')};
 }};
}
function composite(dst,w,{canvas,W,H,weather,view}){
 // Preserve the GPU output resolution through to the visible canvas.
 dst.width=W;dst.height=H;
 const c=dst.getContext('2d'),hor=H*.43;
 let sky=c.createLinearGradient(0,0,0,H*.67);sky.addColorStop(0,w.sky);sky.addColorStop(1,w.type==='moon'?'#101523':'#e8e7d6');c.fillStyle=sky;c.fillRect(0,0,W,H);c.fillStyle=w.ground;c.fillRect(0,hor,W,H-hor);
 c.imageSmoothingQuality='high';c.drawImage(canvas,0,0,W,H);
 if(weather==='rain'||weather==='snow'){
  const snow=weather==='snow',r=seeded(w.seed+'/precip/'+view);
  c.save();c.scale(W/720,H/420);
  for(let i=0;i<440;i++){
   const x=r()*720,y=r()*420,d=r()**3;
   c.beginPath();
   if(snow){c.fillStyle='rgba(250,252,255,'+(.2+d*.58)+')';c.arc(x,y,.42+1.68*d,0,Math.PI*2);c.fill()}
   else{c.strokeStyle='rgba(224,237,249,'+(.09+.21*d)+')';c.lineWidth=.48+d*.65;c.moveTo(x,y);c.lineTo(x-1-d*3,y+4+d*12);c.stroke()}
  }
  c.restore();
 }
}
window.GridReferenceThree={
 solarDirection,
 async render(dst,w,p,valid=()=>true,photographic=false,enhancedPhoto=photographic){
  try{
   const T=await timeout(load(),8000);
   if(!valid())return false;
   if(!engine)engine=makeEngine(T);
   const e=engine;if(photographic)await e.prepare(w);if(!valid()||engine!==e)return false;
   const image=e.render(w,p,dst,photographic,enhancedPhoto);
   if(!valid())return false;
   composite(dst,w,image);const audit=e.auditView(w,p);dst.dataset.landmarkAudit=audit?JSON.stringify(audit):'';const climate=e.atmosphereLabel(w);dst.dataset.climate=climate;const info=photographic?e.photoInfo(w):{count:0,total:0,errors:''};dst.dataset.photoMaterials=String(info.count);dst.dataset.photoExpected=String(info.total);dst.dataset.photoErrors=info.errors;return true;
  }catch(e){console.warn('Grid Reference: Three.js unavailable',e);if(engine){try{engine.dispose()}catch{}engine=null}return false}
 }
};
})();