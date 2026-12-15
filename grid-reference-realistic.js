/* Grid Reference: optional WebGL2 still renderer. No external assets.
   Uses the exact triangles and camera projection of the classic renderer. */
(()=>{
'use strict';
let engine=null,unavailable=false;
const VERT=`#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in float aMaterial;
uniform vec3 uEye,uForward,uRight,uCenter,uSun,uLightRight,uLightUp;
uniform float uAspect,uExtent;
uniform bool uShadowPass;
out vec3 vPos,vNormal,vColor;
flat out int vMaterial;
void main(){
 vPos=aPos;vNormal=aNormal;vColor=aColor;vMaterial=int(aMaterial+0.5);
 vec3 d=aPos-uCenter;
 if(uShadowPass){gl_Position=vec4(dot(d,uLightRight)/uExtent,dot(d,uLightUp)/uExtent,-dot(d,uSun)/uExtent,1.0);return;}
 vec3 p=aPos-uEye;
 float z=dot(p,uForward);
 // Classic: focus=0.4*width, horizon=0.43*height, near=0.045.
 float near=0.045,far=100.0;
 gl_Position=vec4(.8*dot(p,uRight),.8*uAspect*p.y+.14*z,((far+near)/(far-near))*z-2.0*far*near/(far-near),z);
}`;
const FRAG=`#version 300 es
precision highp float;
in vec3 vPos,vNormal,vColor;
flat in int vMaterial;
uniform vec3 uEye,uForward,uCenter,uSun,uLightRight,uLightUp,uHaze;
uniform float uExtent,uMoon,uForest;
uniform bool uShadowPass;
uniform sampler2D uShadow;
out vec4 color;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){return .55*noise(p)+.28*noise(p*2.03+19.)+.12*noise(p*4.1+71.)+.05*noise(p*8.2);}
float shadow(vec3 p,vec3 n){
 vec3 d=p-uCenter;vec3 q=vec3(dot(d,uLightRight),dot(d,uLightUp),-dot(d,uSun))/uExtent*.5+.5;
 if(any(lessThan(q,vec3(0)))||any(greaterThan(q,vec3(1))))return 1.;
 float b=.00035+.0008*(1.-max(dot(n,uSun),0.)),s=0.;
 vec2 texel=1./vec2(textureSize(uShadow,0));
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=step(q.z-b,texture(uShadow,q.xy+vec2(float(x),float(y))*texel).r);
 return s/9.;
}
void main(){
 if(uShadowPass){color=vec4(1);return;}
 vec3 n=normalize(vNormal);if(dot(n,uEye-vPos)<0.)n=-n;
 vec2 uv=abs(n.y)>.65?vPos.xz:abs(n.x)>abs(n.z)?vPos.zy:vPos.xy;
 float grain=noise(uv*310.),mid=fbm(uv*38.),broad=fbm(uv*8.);
 float detail=1.;vec3 base=vColor;
 int m=vMaterial;
 if(m==1){ // ground: grass, leaf litter, lunar dust
  uv=vPos.xz;float micro=noise(uv*470.);float fine=fbm(uv*92.);detail=.77+.24*broad+.14*mid+.20*(fine-.5)+.13*(micro-.5);
  if(uMoon<.5){base*=mix(vec3(.88,.93,.78),vec3(1.15,1.04,.83),smoothstep(.35,.72,broad)*.5);if(uForest>.5)base=mix(base,vec3(.39,.32,.23),smoothstep(.52,.8,mid)*.45);}
 }else if(m==2){detail=.87+.16*mid+.14*(grain-.5);} // asphalt or dirt
 else if(m==3){ // masonry: staggered small bricks, narrow mortar, plaster variation
  vec2 p=uv*vec2(34.,74.);p.x+=mod(floor(p.y),2.)*.5;
  vec2 q=fract(p);float edge=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
  float mortar=1.-smoothstep(.035,.072,edge);
  detail=.86+.20*hash(floor(p))+.12*(mid-.5);
  base=mix(base,vec3(.65,.61,.54),mortar*.35);
 }else if(m==4){ // roof tile courses
  vec2 p=uv*vec2(34.,24.);p.x+=mod(floor(p.y),2.)*.5;
  vec2 q=fract(p);detail=.87+.18*hash(floor(p))-.17*(1.-smoothstep(.02,.085,min(q.y,min(q.x,1.-q.x))));
 }else if(m==5){ // foliage
  detail=.64+.54*mid+.26*grain;
  base=mix(base,base*vec3(1.19,1.10,.83),smoothstep(.55,.8,mid));
 }else if(m==6){detail=.66+.40*noise(vec2(uv.x*160.,uv.y*14.))+.18*mid;} // bark
 else if(m==7){detail=.8+.34*mid+.11*(grain-.5);} // rock
 else if(m==8){ // glass: reflected sky, subtle gradient
  base=mix(base,vec3(.56,.68,.76),.28+.20*max(0.,n.y));detail=.90+.12*mid;
 }else if(m==9){detail=.95+.09*noise(uv*145.);} // metal
 else if(m==10){detail=.91+.10*sin(uv.x*160.+noise(uv*20.)*2.)*sin(uv.y*115.);} // water
 else {detail=.94+.11*mid;}
 float sun=max(dot(n,uSun),0.),sh=shadow(vPos,n);
 float ambient=uMoon>.5?.27:.66;float light=ambient+.37*sun*sh;
 // Preserve colour-coded landmarks even in shade.
 vec3 c=base*detail*light;
 if(m==8||m==10){vec3 eye=normalize(uEye-vPos);float spec=pow(max(dot(reflect(-uSun,n),eye),0.),18.);c+=vec3(.25,.28,.30)*spec*sh;}
 float z=dot(vPos-uEye,uForward);float fog=uMoon>.5?0.:clamp((z-1.)*.026,0.,.26);
 c=mix(c,uHaze,fog);color=vec4(clamp(c,0.,1.),1.);
}`;
function rgb(c){return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);}
const unit=v=>{let m=Math.hypot(...v)||1;return v.map(x=>x/m)};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
function material(w,f,o,n){
 if(f.kind==='stream')return 10;if(f.kind==='streambank')return 2;if(f.kind==='wall')return 7;if(f.kind==='bridge'||f.kind==='fence')return 6;
 if(!o){
  if(f.kind==='terrain'||f.kind==='grass')return 1;if(f.kind==='road'||f.kind==='track'||f.kind==='paving')return 2;if(f.kind==='marking')return 0;
  if(f.c==='#626e71'||f.c==='#c8b68d'||f.c==='#aaa4a2'||f.c==='#c7c1ad')return 2;
  // Road/ground faces already carry their original colours; do not add new objects.
  const c=rgb(f.c),g=rgb(w.ground);
  return Math.max(...c.map((v,i)=>Math.abs(v-g[i])))<.15?1:2;
 }
 if(o.t==='tree'||o.t==='pine')return f.c==='#795d45'||rgb(f.c)[0]>rgb(f.c)[1]*1.15?6:5;
 if(o.t==='rock'||o.t==='crater')return 7;
 if(o.t==='pond')return 10;
 if(['solar','antenna','habitat','module'].includes(o.t))return 9;
 if(['#485f70','#374a65','#566b73','#4c6570'].includes(f.c))return 8;
 if(['#d2c6af','#a9b9bd','#6b5143','#eee4cb','#9b8c74','#554a3b','#625345'].includes(f.c))return 0;
 return Math.abs(n[1])>.35?4:3;
}
function mesh(w){
 const byId=new Map(w.objects.map(o=>[o.id,o])),out=[];
 for(const f of w.faces){
  const o=byId.get(f.id),c=rgb(f.c);
  for(let j=1;j<f.v.length-1;j++){
   let a=f.v[0],b=f.v[j],d=f.v[j+1],n=unit(cross(sub(b,a),sub(d,a)));
   if(!Number.isFinite(n[0])||Math.hypot(...n)<.5)continue;
   let m=material(w,f,o,n);
   for(let v of [a,b,d])out.push(...v,...n,...c,m);
  }
 }
 return new Float32Array(out);
}
function makeEngine(){
 const canvas=document.createElement('canvas');canvas.width=720;canvas.height=420;
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
 if(!gl)throw Error('WebGL 2 unavailable');
 let resources=[];
 function track(v,del){if(!v)throw Error('WebGL allocation failed');resources.push(()=>del.call(gl,v));return v}
 function shader(type,src){let s=track(gl.createShader(type),gl.deleteShader);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s)||'Shader failed');return s}
 try{
  let program=track(gl.createProgram(),gl.deleteProgram);gl.attachShader(program,shader(gl.VERTEX_SHADER,VERT));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Link failed');
  let vao=track(gl.createVertexArray(),gl.deleteVertexArray),buffer=track(gl.createBuffer(),gl.deleteBuffer);
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(let i=0;i<4;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,40,i*12)}
  const size=Math.min(1536,gl.getParameter(gl.MAX_TEXTURE_SIZE)),tex=track(gl.createTexture(),gl.deleteTexture),fb=track(gl.createFramebuffer(),gl.deleteFramebuffer);
  if(size<512)throw Error('Insufficient texture size');
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,size,size,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,tex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow buffer unavailable');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,null);
  let uniforms={};for(let key of ['uEye','uForward','uRight','uCenter','uSun','uLightRight','uLightUp','uAspect','uExtent','uShadowPass','uShadow','uHaze','uMoon','uForest'])uniforms[key]=gl.getUniformLocation(program,key);
  const v=(k,a)=>gl.uniform3fv(uniforms[k],a),f=(k,a)=>gl.uniform1f(uniforms[k],a),i=(k,a)=>gl.uniform1i(uniforms[k],a);
  let world=null,count=0;
  function render(w,p,dst){
   if(gl.isContextLost())throw Error('WebGL context lost');
   gl.useProgram(program);gl.bindVertexArray(vao);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.depthFunc(gl.LEQUAL);
   const forward=Number.isInteger(p.dir)?[[0,0,-1],[1,0,0],[0,0,1],[-1,0,0]][p.dir]:[Math.sin(p.dir*Math.PI/2),0,-Math.cos(p.dir*Math.PI/2)],right=[-forward[2],0,forward[0]];
   const eye=[p.px,w.H(p.px,p.pz)+(w.type==='urban'?.23:.25),p.pz],sun=unit([-.62,.83,.43]),lr=unit(cross([0,1,0],sun)),lu=unit(cross(sun,lr));
   v('uEye',eye);v('uForward',forward);v('uRight',right);v('uCenter',[w.n/2,0,w.n/2]);v('uSun',sun);v('uLightRight',lr);v('uLightUp',lu);v('uHaze',rgb(w.type==='moon'?'#929099':'#d6ddd6'));f('uAspect',720/420);f('uExtent',w.n*1.15+3);f('uMoon',w.type==='moon'?1:0);f('uForest',w.type==='forest'?1:0);
   if(world!==w){
    const data=mesh(w);count=data.length/10;if(!count)throw Error('Empty scene');gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,size,size);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);i('uShadowPass',1);gl.drawArrays(gl.TRIANGLES,0,count);world=w;
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,720,420);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);i('uShadowPass',0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);i('uShadow',0);gl.drawArrays(gl.TRIANGLES,0,count);
   gl.finish();if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('WebGL draw failed');
   // Composite the still into the existing 2D canvas; no second visible canvas, no animation loop.
   const c=dst.getContext('2d'),hor=420*.43;
   let sky=c.createLinearGradient(0,0,0,420*.67);sky.addColorStop(0,w.sky);sky.addColorStop(1,w.type==='moon'?'#101523':'#e8e7d6');
   c.fillStyle=sky;c.fillRect(0,0,720,420);c.fillStyle=w.ground;c.fillRect(0,hor,720,420-hor);
   if(w.type==='moon'){c.fillStyle='#d4d9df';for(let j=0;j<42;j++)c.fillRect((j*91.17+23)%720,(j*j*19.7+7)%(420*.42),1,1)}
   c.drawImage(canvas,0,0,720,420);
  }
  function dispose(){for(let del of resources.reverse())try{del()}catch{}resources=[];try{gl.getExtension('WEBGL_lose_context')?.loseContext()}catch{}}
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();unavailable=true;engine=null});
  return {render,dispose};
 }catch(e){for(let del of resources.reverse())try{del()}catch{}try{gl.getExtension('WEBGL_lose_context')?.loseContext()}catch{}throw e}
}
window.GridReferenceRealistic={
 render(canvas,world,view){
  if(unavailable)return false;
  try{if(!engine)engine=makeEngine();engine.render(world,view,canvas);return true}
  catch(e){console.warn('Grid Reference: realistic rendering unavailable; using Classic.',e);unavailable=true;engine?.dispose();engine=null;return false}
 }
};
})();