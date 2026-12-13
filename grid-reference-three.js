/* On-demand Three.js renderer for Grid Reference.
   Same triangle geometry, camera and puzzle logic; no CDN request until selected. */
(()=>{
'use strict';
const URL='https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';
let library=null,pending=null,engine=null,retryAt=0;
function load(){
 if(library)return Promise.resolve(library);
 if(pending)return pending;
 if(Date.now()<retryAt)return Promise.reject(Error('Three.js temporarily unavailable'));
 // Timeout only the caller; a late successful import can still be reused.
 pending=import(URL).then(t=>{library=t;return t}).catch(e=>{retryAt=Date.now()+15000;throw e}).finally(()=>{pending=null});
 return pending;
}
function timeout(p,ms){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Three.js download timed out')),ms)})]).finally(()=>clearTimeout(timer))}
function makeEngine(T){
 const canvas=document.createElement('canvas');
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
 renderer.setPixelRatio(1);renderer.setSize(720,420,false);renderer.setClearColor(0,0);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(2*Math.atan(420/(720*.8))*180/Math.PI,720/420,.045,100);
 // Match the classic camera's asymmetric frustum: horizon at 43% of height.
 camera.setViewOffset(720,420,0,420*.07,720,420);
 const hemi=new T.HemisphereLight(0xe8efff,0xb2a28c,1.65),sun=new T.DirectionalLight(0xfff3dc,2.05);
 scene.add(hemi,sun,sun.target);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.bias=-.0003;sun.shadow.normalBias=.008;
 const root=new T.Group();scene.add(root);
 const textures=new Map(),materials=new Map();
 let current=null,lost=false;
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
 function texture(kind){
  if(textures.has(kind))return textures.get(kind);
  const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d'),im=ctx.createImageData(256,256);
  let seed=1234567;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const fields=Array.from({length:16*16},rand);
  function smooth(x,y){let xx=x/16,yy=y/16,i=Math.floor(xx),j=Math.floor(yy),u=xx-i,v=yy-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let g=(a,b)=>fields[(b%16)*16+(a%16)];return (g(i,j)*(1-u)+g(i+1,j)*u)*(1-v)+(g(i,j+1)*(1-u)+g(i+1,j+1)*u)*v}
  const bump=ctx.createImageData(256,256);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
   let n=rand(),s=smooth(x,y),v=205+35*s+18*(n-.5),h=135+70*s+50*(n-.5),q=(y*256+x)*4;
   if(kind==='brick'||kind==='roof'){
    let row=Math.floor(y/32),u=(x+(row%2)*32)%64,t=y%32,m=u<2||t<2||u>61||t>29;
    v=m?168:220+22*Math.sin(row*12.3+Math.floor((x+(row%2)*32)/64)*8.1)+14*(n-.5);
    h=m?60:200+20*(n-.5);
   }else if(kind==='bark'){v=155+65*smooth(x,Math.floor(y/8))+28*n;h=100+110*smooth(x,Math.floor(y/8));}
   else if(kind==='leaves'){v=155+75*s+36*n;h=100+80*s+60*n;}
   else if(kind==='ground'||kind==='rock'){v=155+78*s+25*n;h=80+100*s+50*n;}
   else if(kind==='road'){v=195+35*s+28*n;h=110+50*s+40*n;}
   else if(kind==='water'){v=220+20*Math.sin(x*.3+y*.07+s);h=140+50*Math.sin(x*.3+y*.07+s);}
   for(let k=0;k<3;k++){im.data[q+k]=Math.max(0,Math.min(255,v));bump.data[q+k]=Math.max(0,Math.min(255,h));}im.data[q+3]=bump.data[q+3]=255;
  }
  ctx.putImageData(im,0,0);const bc=document.createElement('canvas');bc.width=bc.height=256;bc.getContext('2d').putImageData(bump,0,0);
  function tex(canvas,srgb){const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());if(srgb)t.colorSpace=T.SRGBColorSpace;return t}
  const pair={map:tex(c,true),bumpMap:tex(bc,false)};textures.set(kind,pair);return pair;
 }
 function mat(kind){
  if(materials.has(kind))return materials.get(kind);
  const plain=kind==='plain'||kind==='glass'||kind==='metal',tx=plain?{}:texture(kind);
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,...tx,roughness:kind==='glass'?.26:kind==='water'?.3:kind==='metal'?.48:.91,metalness:kind==='metal'?.35:kind==='glass'?.14:0,bumpScale:kind==='brick'?.003:kind==='ground'?.013:kind==='leaves'?.009:.005});
  materials.set(kind,m);return m;
 }
 function classify(w,f,o,n){
  if(!o){let c=new T.Color(f.c),g=new T.Color(w.ground);return Math.max(Math.abs(c.r-g.r),Math.abs(c.g-g.g),Math.abs(c.b-g.b))<.17?'ground':'road'}
  if(o.t==='tree'||o.t==='pine'){const c=new T.Color(f.c);return f.c==='#795d45'||c.r>c.g*1.3?'bark':'leaves'}
  if(o.t==='rock'||o.t==='crater')return 'rock';
  if(o.t==='pond')return 'water';
  if(['solar','antenna','habitat','module'].includes(o.t))return 'metal';
  if(['#485f70','#374a65','#566b73','#4c6570'].includes(f.c))return 'glass';
  if(['#d2c6af','#a9b9bd','#6b5143','#eee4cb','#9b8c74','#554a3b','#625345'].includes(f.c))return 'plain';
  return Math.abs(n.y)>.35?'roof':'brick';
 }
 const scales={ground:8,road:11,brick:3.8,roof:5,leaves:8,bark:6,rock:7,water:5,plain:1,metal:1,glass:1};
 function build(w){
  for(const m of root.children.slice()){root.remove(m);m.geometry.dispose()}
  let groups=new Map(),ids=new Map(w.objects.map(o=>[o.id,o]));
  for(const f of w.faces){
   const o=ids.get(f.id),col=new T.Color(f.c);
   for(let j=1;j<f.v.length-1;j++){
    let a=f.v[0],b=f.v[j],c=f.v[j+1],n=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).cross(new T.Vector3(c[0]-a[0],c[1]-a[1],c[2]-a[2]));
    if(n.lengthSq()<1e-14)continue;n.normalize();
    // Upward ground normals prevent inverted ground lighting. Double-sided materials handle walls.
    let flip=!o&&n.y<0;if(flip){n.negate();[b,c]=[c,b]}
    const kind=classify(w,f,o,n),key=kind+(o?'|object':'|ground');
    let g=groups.get(key);if(!g){g={kind,object:!!o,p:[],n:[],c:[],uv:[]};groups.set(key,g)}
    const scale=scales[kind]||1;
    // Align wall UVs with the actual face rather than with an arbitrary global axis.
    let tangent=new T.Vector3(n.z,0,-n.x);if(tangent.lengthSq()<.01)tangent.set(1,0,0);tangent.normalize();
    for(let v of [a,b,c]){
     g.p.push(...v);g.n.push(n.x,n.y,n.z);g.c.push(col.r,col.g,col.b);
     if(Math.abs(n.y)>.65)g.uv.push(v[0]*scale,v[2]*scale);else g.uv.push((v[0]*tangent.x+v[2]*tangent.z)*scale,v[1]*scale);
    }
   }
  }
  for(let g of groups.values()){
   let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(g.p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(g.n,3));geo.setAttribute('color',new T.Float32BufferAttribute(g.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(g.uv,2));geo.computeBoundingSphere();
   let m=new T.Mesh(geo,mat(g.kind));m.castShadow=g.object;m.receiveShadow=true;root.add(m);
  }
  const extent=w.n*1.15+3;sun.position.set(w.n/2-extent*.6,extent*.9,w.n/2+extent*.4);sun.target.position.set(w.n/2,0,w.n/2);
  Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:.1,far:extent*4});sun.shadow.camera.updateProjectionMatrix();
  hemi.intensity=w.type==='moon'?.55:1.65;sun.intensity=w.type==='moon'?3.5:2.05;
  scene.fog=w.type==='moon'?null:new T.Fog(0xd6ddd6,Math.max(3,w.n*.55),w.n*2.2);
  current=w;renderer.shadowMap.needsUpdate=true;
 }
 function render(w,p){
  if(lost||renderer.getContext().isContextLost())throw Error('Three.js context lost');
  if(current!==w)build(w);
  let [dx,dz]=[[0,-1],[1,0],[0,1],[-1,0]][p.dir],y=w.H(p.px,p.pz)+(w.type==='urban'?.23:.25);
  camera.position.set(p.px,y,p.pz);camera.lookAt(p.px+dx,y,p.pz+dz);camera.updateMatrixWorld();
  renderer.render(scene,camera);const gl=renderer.getContext();if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Three.js draw failed');
  return canvas;
 }
 function dispose(){for(let m of root.children)m.geometry.dispose();for(let m of materials.values())m.dispose();for(let pair of textures.values())for(let t of Object.values(pair))t.dispose();sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss();}
 return {render,dispose};
}
function composite(dst,w,canvas){
 const c=dst.getContext('2d'),hor=420*.43;let sky=c.createLinearGradient(0,0,0,420*.67);sky.addColorStop(0,w.sky);sky.addColorStop(1,w.type==='moon'?'#101523':'#e8e7d6');c.fillStyle=sky;c.fillRect(0,0,720,420);c.fillStyle=w.ground;c.fillRect(0,hor,720,420-hor);
 if(w.type==='moon'){c.fillStyle='#d4d9df';for(let j=0;j<42;j++)c.fillRect((j*91.17+23)%720,(j*j*19.7+7)%(420*.42),1,1)}
 c.drawImage(canvas,0,0,720,420);
}
window.GridReferenceThree={
 async render(dst,w,p,valid=()=>true){
  try{
   const T=await timeout(load(),8000);
   if(!valid())return false;
   if(!engine)engine=makeEngine(T);
   const image=engine.render(w,p);
   if(!valid())return false;
   composite(dst,w,image);return true;
  }catch(e){console.warn('Grid Reference: Three.js unavailable',e);if(engine){try{engine.dispose()}catch{}engine=null}return false}
 }
};
})();