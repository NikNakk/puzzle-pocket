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
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(2*Math.atan(420/(720*.8))*180/Math.PI,720/420,.045,100);
 // Match the classic camera's asymmetric frustum: horizon at 43% of height.
 camera.setViewOffset(720,420,0,420*.07,720,420);
 const hemi=new T.HemisphereLight(0xd9e9ff,0x9b8c71,1.25),sun=new T.DirectionalLight(0xffedcf,3.05);
 scene.add(hemi,sun,sun.target);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.bias=-.0003;sun.shadow.normalBias=.006;sun.shadow.radius=2;renderer.shadowMap.autoUpdate=false;
 const root=new T.Group();scene.add(root);
 const textures=new Map(),materials=new Map();
 let current=null,lost=false;const envs=new Map();
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
 function texture(kind){
  if(textures.has(kind))return textures.get(kind);
  const fine=['ground','moor','forestfloor','dust','road','rock'].includes(kind),size=fine?1024:256;
  const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d'),im=ctx.createImageData(size,size);
  let seed=1234567+Array.from(kind).reduce((a,b)=>Math.imul(a,31)+b.charCodeAt(0),0);const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const fields=Array.from({length:16*16},rand);
  function smooth(x,y){let xx=x/16,yy=y/16,i=Math.floor(xx),j=Math.floor(yy),u=xx-i,v=yy-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let g=(a,b)=>fields[(b%16)*16+(a%16)];return (g(i,j)*(1-u)+g(i+1,j)*u)*(1-v)+(g(i,j+1)*(1-u)+g(i+1,j+1)*u)*v}
  const bump=ctx.createImageData(size,size);
  for(let py=0;py<size;py++)for(let px=0;px<size;px++){
   let x=px*256/size,y=py*256/size,n=rand(),s=smooth(x,y),v=205+35*s+18*(n-.5),h=135+70*s+50*(n-.5),q=(py*size+px)*4;
   if(kind==='brick'){
    let row=Math.floor(y/32),u=(x+(row%2)*32)%64,t=y%32,m=u<2||t<2||u>61||t>29;
    v=m?148:218+23*Math.sin(row*12.3+Math.floor((x+(row%2)*32)/64)*8.1)+25*(n-.5)+18*(s-.5);h=m?60:190+35*(n-.5);
   }else if(kind==='roof'){
    let row=Math.floor(y/32),u=(x+(row%2)*16)%32,t=y%32;
    v=211+20*Math.sin(row*8.31+Math.floor(x/32)*4.7)+20*(n-.5)-45*Math.exp(-t*t/8)-23*Math.exp(-u*u/4);h=130+65*Math.sin(t/32*Math.PI)+18*n;
   }else if(kind==='dust'){let speck=smooth(x*4%256,y*4%256);v=173+43*s+25*speck+45*n;h=95+62*s+44*speck+55*n;}
   else if(kind==='paving'){let u=x%64,t=y%64;v=(u<2||t<2)?150:205+25*s+15*n;h=(u<2||t<2)?75:180+25*n;}
   else if(kind==='solar'){let u=x%32,t=y%64;v=(u<1||t<1)?235:170+34*s+18*n;h=150;}
   else if(kind==='wood'){v=165+65*smooth(Math.floor(x/7),y)+20*n;h=120+80*s;}
   else if(kind==='bark'){v=155+65*smooth(x,Math.floor(y/8))+28*n;h=100+110*smooth(x,Math.floor(y/8));}
   else if(kind==='leaves'){let vein=Math.sin(x*.9+y*.24)*Math.sin(y*.68-x*.14);v=162+58*s+22*n+20*vein;h=110+75*s+28*vein+30*n;}
   else if(kind==='ground'||kind==='rock'||kind==='moor'||kind==='forestfloor'){let m=smooth(x*4%256,y*4%256),f=smooth(x*12%256,y*12%256);v=151+36*s+28*m+24*f+28*n;h=75+40*s+38*m+42*f+52*n;}
   else if(kind==='road'){let m=smooth(x*8%256,y*8%256);v=178+26*s+28*m+33*n;h=93+45*s+37*m+50*n;}
   else if(kind==='water'){v=220+20*Math.sin(x*.3+y*.07+s);h=140+50*Math.sin(x*.3+y*.07+s);}
   let tint=kind==='forestfloor'?[1.04,.95,.82]:kind==='moor'?[1.04,1.0,.87]:kind==='ground'?[.96,1.02,.87]:kind==='leaves'?[.94,1.01,.88]:[1,1,1];for(let k=0;k<3;k++){im.data[q+k]=Math.max(0,Math.min(255,v*tint[k]));bump.data[q+k]=Math.max(0,Math.min(255,h));}im.data[q+3]=bump.data[q+3]=255;
  }
  ctx.putImageData(im,0,0);const bc=document.createElement('canvas');bc.width=bc.height=size;bc.getContext('2d').putImageData(bump,0,0);
  function tex(canvas,srgb){const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(12,renderer.capabilities.getMaxAnisotropy());if(srgb)t.colorSpace=T.SRGBColorSpace;return t}
  const pair={map:tex(c,true),bumpMap:tex(bc,false)};textures.set(kind,pair);return pair;
 }
 function mat(kind){
  if(materials.has(kind))return materials.get(kind);
  const plain=kind==='plain'||kind==='glass'||kind==='metal',tx=plain?{}:texture(kind);
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,...tx,roughness:kind==='glass'?.19:kind==='water'?.24:kind==='metal'?.39:kind==='solar'?.26:.9,metalness:kind==='metal'?.58:kind==='solar'?.45:kind==='glass'?.22:0,envMapIntensity:kind==='glass'?.95:kind==='metal'||kind==='solar'?.85:kind==='water'?.75:.22,bumpScale:kind==='brick'?.005:kind==='ground'||kind==='moor'||kind==='forestfloor'?.012:kind==='leaves'?.009:.006});
  materials.set(kind,m);return m;
 }
 function classify(w,f,o,n){
  if(!o){if(f.kind==='terrain'||f.kind==='grass')return w.type==='moon'?'dust':w.type==='forest'?'forestfloor':w.type==='hills'?'moor':'ground';if(f.kind==='track'||f.kind==='road')return w.type==='moon'?'dust':'road';if(f.kind==='paving')return 'paving';if(f.kind==='marking')return 'plain';let c=new T.Color(f.c),g=new T.Color(w.ground);if(w.type==='urban'){
   if(f.v.every(v=>Math.abs(v[1]-.043)<.001))return 'plain';
   if(f.v.every(v=>Math.abs(v[1]-.028)<.001))return 'road';
   if(f.v.every(v=>Math.abs(v[1]-.012)<.001)||f.v.every(v=>Math.abs(v[1]-.004)<.001))return 'paving';
  }
  if(f.c==='#c8b68d'||f.c==='#aaa4a2')return w.type==='moon'?'dust':'road';
  return Math.max(Math.abs(c.r-g.r),Math.abs(c.g-g.g),Math.abs(c.b-g.b))<.17?(w.type==='moon'?'dust':w.type==='forest'?'forestfloor':w.type==='hills'?'moor':'ground'):'road'}
 
  if(o.t==='tree'||o.t==='pine'){const c=new T.Color(f.c);return f.c==='#795d45'||c.r>c.g*1.3?'bark':'leaves'}
  if(o.t==='rock'||o.t==='crater')return 'rock';
  if(o.t==='pond')return 'water';
  if(o.t==='solar')return f.c===o.c?'solar':'metal';
  if(['antenna','habitat','module'].includes(o.t))return 'metal';
  if(['#485f70','#374a65','#566b73','#4c6570'].includes(f.c))return 'glass';
  if(['#d2c6af','#a9b9bd','#6b5143','#eee4cb','#9b8c74','#554a3b','#625345'].includes(f.c))return 'plain';
  return Math.abs(n.y)>.35?'roof':o.t==='cabin'&&w.type==='forest'?'wood':'brick';
 }
 const scales={ground:4,moor:4,forestfloor:4,dust:5,road:6,paving:4,brick:4.6,roof:5.5,leaves:9,bark:7,rock:5,water:4,wood:5,solar:4,plain:1,metal:1,glass:1};
 function seeded(seed){let h=2166136261;for(let c of seed)h=Math.imul(h^c.charCodeAt(0),16777619);return ()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296}}
 function landscapeSky(w){
  const key=w.type;if(envs.has(key))return envs.get(key);
  const c=document.createElement('canvas');c.width=512;c.height=256;const ctx=c.getContext('2d'),im=ctx.createImageData(512,256),r=seeded('sky/'+key),field=Array.from({length:32*16},r);
  const noise=(x,y)=>{let a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v);let g=(i,j)=>field[((j%16+16)%16)*32+((i%32+32)%32)];return (g(a,b)*(1-u)+g(a+1,b)*u)*(1-v)+(g(a,b+1)*(1-u)+g(a+1,b+1)*u)*v};
  for(let y=0;y<256;y++)for(let x=0;x<512;x++){
   let lat=Math.PI*(.5-y/255),e=Math.max(0,Math.sin(lat)),k=(y*512+x)*4,moon=key==='moon';
   let zen=moon?[7,10,19]:[69,125,181],horizon=moon?[12,15,23]:[201,218,225],land=moon?[78,75,78]:[110,109,94];
   let t=Math.pow(e,.55),cloud=moon?0:Math.max(0,Math.min(1,(.65*noise(x/22,y/10)+.25*noise(x/8,y/5)+.10*noise(x/3,y/2)-.51)*4.5))*Math.min(1,e*4)*(1-.25*e);
   for(let j=0;j<3;j++)im.data[k+j]=lat<0?land[j]:Math.round((horizon[j]*(1-t)+zen[j]*t)*(1-cloud*.8)+[241,243,242][j]*cloud*.8);
   im.data[k+3]=255;
  }
  ctx.putImageData(im,0,0);if(key==='moon'){ctx.fillStyle='#d9e5fc';for(let i=0;i<190;i++){let x=r()*512,y=r()*127;ctx.globalAlpha=.25+r()*.65;ctx.fillRect(x,y,1,1)}ctx.globalAlpha=1}
  let tex=new T.CanvasTexture(c);tex.mapping=T.EquirectangularReflectionMapping;tex.colorSpace=T.SRGBColorSpace;
  let pmrem=new T.PMREMGenerator(renderer),env=pmrem.fromEquirectangular(tex);pmrem.dispose();
  let result={tex,env};envs.set(key,result);return result;
 }
 function foliage(w){
  const trees=w.objects.filter(o=>o.t==='tree'||o.t==='pine');if(!trees.length)return;
  const lobes=[],branches=[],leaf=new T.IcosahedronGeometry(1,2),branch=new T.CylinderGeometry(.48,1,1,7),up=new T.Vector3(0,1,0);
  for(let o of trees){
   let r=seeded(w.seed+'/detail/'+o.id),base=w.H(o.x,o.z),pine=o.t==='pine',color=new T.Color(o.c),a=o.a,b=o.b,h=o.h;
   let tiers=pine?[[.28,.68],[.43,.58],[.58,.43],[.72,.27],[.84,.13]]:[[.48,.66],[.61,.74],[.73,.56],[.85,.31]];
   for(let [height,rad] of tiers){
    let count=pine?7:6,phase=r()*Math.PI*2;
    for(let j=0;j<count;j++){
     let q=phase+j*Math.PI*2/count+(r()-.5)*.25,rr=rad*(.82+r()*.13),x=o.x+Math.cos(q)*a*rr,z=o.z+Math.sin(q)*b*rr,y=base+h*(height+(r()-.5)*.035),l=pine?.22:.27;
     lobes.push({x,y,z,sx:a*l*(.8+r()*.4),sy:pine?h*.051:h*.086,sz:b*l*(.8+r()*.4),q,color:color.clone().multiplyScalar(.68+r()*.55)});
     if(height<.75){let start=new T.Vector3(o.x,base+h*(height-.06),o.z),end=new T.Vector3(x,y,z),d=end.clone().sub(start),mid=start.clone().addScaledVector(d,.5);branches.push({mid,rot:new T.Quaternion().setFromUnitVectors(up,d.clone().normalize()),len:d.length(),rad:a*(pine?.032:.049),color:new T.Color('#795d45').multiplyScalar(.74+r()*.36)});}
    }
   }
  }
  const obj=new T.Object3D(),make=(geo,rows,material,fn)=>{if(!rows.length){geo.dispose();material.dispose();return}let m=new T.InstancedMesh(geo,material,rows.length);rows.forEach((v,i)=>{fn(v,obj);obj.updateMatrix();m.setMatrixAt(i,obj.matrix);m.setColorAt(i,v.color)});m.castShadow=true;m.receiveShadow=true;root.add(m)};
  make(leaf,lobes,new T.MeshStandardMaterial({...texture('leaves'),roughness:.94,bumpScale:.007,envMapIntensity:.2}), (v,m)=>{m.position.set(v.x,v.y,v.z);m.rotation.set(.15,v.q,.24);m.scale.set(v.sx,v.sy,v.sz)});
  make(branch,branches,new T.MeshStandardMaterial({...texture('bark'),roughness:1,bumpScale:.003}), (v,m)=>{m.position.copy(v.mid);m.quaternion.copy(v.rot);m.scale.set(v.rad,v.len,v.rad)});
 }
 function smallGroundDetail(w){
  let r=seeded(w.seed+'/microground/v2'),n=w.n,rows=[],moon=w.type==='moon',urban=w.type==='urban',forest=w.type==='forest';
  const H=w.surfaceHeight||w.H;
  const segs=[];for(let rd of w.roads)for(let i=1;i<rd.points.length;i++){let a=rd.points[i-1],b=rd.points[i],dx=b[0]-a[0],dz=b[1]-a[1];segs.push({a,dx,dz,len:dx*dx+dz*dz||1,margin:rd.width/2+(urban?.11:.035)})}
  function clear(x,z){
   for(let s of segs){let u=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.len));if(Math.hypot(x-s.a[0]-s.dx*u,z-s.a[1]-s.dz*u)<s.margin)return false}
   if(w.objects.some(o=>Math.hypot(x-o.x,z-o.z)<o.radius+.02))return false;
   if(urban){let last=null;for(let a of w.surfaces)if(x>a.x0+.01&&x<a.x1-.01&&z>a.z0+.01&&z<a.z1-.01)last=a;if(!last)return false;let c=new T.Color(last.c);if(c.g<c.r*1.15)return false}
   return true;
  }
  let count=Math.min(22000,Math.round(n*n*(urban?300:moon?95:280)));
  for(let i=0;i<count;i++){
   let x=r()*n,z=r()*n,patch=.55+.28*Math.sin(x*5.1+Math.sin(z*3.3))*Math.cos(z*6.2);
   if(r()>patch||!clear(x,z))continue;
   let h=moon?.008+r()*.016:forest?.017+r()*.035:.021+r()*.037;
   let c=moon?(r()<.5?'#827d7b':'#a39d97'):forest?(r()<.38?'#91805c':r()<.5?'#53673a':'#788344'):(r()<.25?'#a89959':r()<.5?'#7d9046':'#59773b');
   rows.push({x,z,y:H(x,z)+(urban?.005:0)-.002,h,angle:r()*Math.PI*2,c:new T.Color(c).multiplyScalar(.75+r()*.48)});
  }
  if(!rows.length)return;
  let geo;
  if(moon){geo=new T.IcosahedronGeometry(1,0);geo.translate(0,.55,0)}
  else{
   // Curved tapered blades in several orientations, with dark bases and bright tips.
   const p=[],colors=[],idx=[];
   for(let i=0;i<5;i++){let a=i*2.39996,dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx,root=.08+(i%2)*.07,tip=.24+(i%3)*.08,height=.65+(i%3)*.17,offset=p.length/3;
    for(let [dist,y,width] of [[root,0,.09],[root+.08,height*.56,.065],[tip,height,0]])for(let side of [-1,1]){p.push(dx*dist+sx*width*side,y,dz*dist+sz*width*side);let k=.55+.45*y;colors.push(k,k,k)}
    idx.push(offset,offset+1,offset+2,offset+1,offset+3,offset+2,offset+2,offset+3,offset+4,offset+3,offset+5,offset+4);
   }
   geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(idx);geo.computeVertexNormals();
  }
  const mat=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:!moon,roughness:1,envMapIntensity:.12}),mesh=new T.InstancedMesh(geo,mat,rows.length),obj=new T.Object3D();
  rows.forEach((v,i)=>{obj.position.set(v.x,v.y,v.z);obj.rotation.y=v.angle;let size=moon?v.h*.8:v.h*.70;obj.scale.set(size,v.h,size);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,v.c)});mesh.receiveShadow=true;root.add(mesh);
 }

 function build(w){
  for(const m of root.children.slice()){root.remove(m);m.geometry.dispose();if(m.isInstancedMesh){m.material.dispose();m.dispose?.()}}
  let groups=new Map(),ids=new Map(w.objects.map(o=>[o.id,o]));
  for(const f of w.faces){
   const o=ids.get(f.id),col=new T.Color(f.c);if(f.kind==='terrain'){col.lerp(new T.Color(w.ground),.72);}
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
     g.p.push(...v);if(f.kind==='terrain'){const e=.025,nn=new T.Vector3(w.H(v[0]-e,v[2])-w.H(v[0]+e,v[2]),2*e,w.H(v[0],v[2]-e)-w.H(v[0],v[2]+e)).normalize();g.n.push(nn.x,nn.y,nn.z)}else g.n.push(n.x,n.y,n.z);g.c.push(col.r,col.g,col.b);
     if(f.kind==='terrain'||f.kind==='grass'||f.kind==='track'||Math.abs(n.y)>.65)g.uv.push(v[0]*scale,v[2]*scale);else g.uv.push((v[0]*tangent.x+v[2]*tangent.z)*scale,v[1]*scale);
    }
   }
  }
  for(let g of groups.values()){
   let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(g.p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(g.n,3));geo.setAttribute('color',new T.Float32BufferAttribute(g.c,3));geo.setAttribute('uv',new T.Float32BufferAttribute(g.uv,2));geo.computeBoundingSphere();
   let m=new T.Mesh(geo,mat(g.kind));m.castShadow=g.object;m.receiveShadow=true;root.add(m);
  }
  foliage(w);smallGroundDetail(w);const sky=landscapeSky(w);scene.background=sky.tex;scene.environment=sky.env.texture;scene.backgroundIntensity=1;scene.environmentIntensity=.75;
  const extent=w.n*.79+1.5;sun.position.set(w.n/2-extent*.7,extent*.95,w.n/2+extent*.45);sun.target.position.set(w.n/2,0,w.n/2);
  Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:.1,far:extent*4});sun.shadow.camera.updateProjectionMatrix();
  hemi.intensity=w.type==='moon'?.35:w.type==='forest'?1.05:1.25;sun.intensity=w.type==='moon'?4.1:w.type==='forest'?2.6:3.05;
  scene.fog=w.type==='moon'?null:new T.FogExp2(0xc0d1db,w.type==='forest'?.035:.023);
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
 function dispose(){for(let m of root.children){m.geometry.dispose();if(m.isInstancedMesh){m.material.dispose();m.dispose?.()}}for(let m of materials.values())m.dispose();for(let pair of textures.values())for(let t of Object.values(pair))t.dispose();for(let e of envs.values()){e.tex.dispose();e.env.dispose()}sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss();}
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