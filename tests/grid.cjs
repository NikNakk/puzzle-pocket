const assert=require('node:assert/strict');
// Canvas shim stores the real software renderer's RGBA buffers for visibility checks.
const fs=require('fs');
const noop=()=>{};
let els,dirs;
function elm(){let data;let ctx=new Proxy({createImageData(w,h){return {data:new Uint8ClampedArray(4*w*h)}},putImageData(a){data=a},getImageData(){return data}},{get:(o,k)=>o[k]||noop});return {getContext:()=>ctx,width:520,height:520,getBoundingClientRect:()=>({width:520,height:520,left:0,top:0}),querySelector:id=>els[id]??(els[id]=elm()),querySelectorAll:()=>dirs,parentElement:{querySelector:()=>({insertAdjacentHTML:noop})},replaceChildren:noop,append:noop,appendChild:noop,setAttribute:noop,classList:{toggle:noop},isConnected:true,dataset:{},style:{}}}
const document={createElement:elm,createTextNode:noop},window={},localStorage={getItem:()=>'classic'},setTimeout=f=>f();
const mount=new Function('window','document','localStorage','setTimeout',fs.readFileSync('grid-reference.js','utf8')+';return window.mountGridReference')(window,document,localStorage,setTimeout);
function test(l,date,mode='daily'){
const n=[6,8,10][l%3],seed='Puzzle Pocket/grid/v1/'+date+'/'+l,type=['urban','hills','forest','moon'][Math.floor(l/3)];
let last,answers=[];
els={};dirs=Array.from({length:8},(_,i)=>({dataset:{d:i/2},classList:{toggle:noop}}));
const $=id=>els['#g2-'+id];
const options={n,type,seed,mode,onProgress:p=>last=p,onError:e=>assert.fail(e)};
mount(elm(),options);
assert.equal($('lab').hidden,false);
assert.equal(typeof $('lab').onclick,'function');
assert.ok(last);
if(type==='urban')assert.equal(!!last.districts,mode==='random'||date>='2026-12-18');
if(type==='urban')assert.equal(!!last.town,mode==='random'||date>='2026-12-19');
let fresh=mode==='random'||date>='2026-12-17';
for(let i=0;i<(fresh?5:3);i++){
 if(i===1&&fresh){
  $('lookl').onclick();
  assert.ok($('confirm').disabled&&dirs.every(b=>b.disabled));
  if(l===0){
   const saved=structuredClone(last);
   mount(elm(),{...options,progress:saved});
   assert.equal(last.target,saved.target);
   assert.equal(last.districts,saved.districts);
   assert.equal(last.town,saved.town);
  }
  assert.ok($('lookl').disabled);
  $('lookf').onclick();
 }
 if(i===2&&fresh){$('lookl').onclick();$('lookr').onclick();$('lookf').onclick()}
 let [sq,b]=last.target.split('/'),x=sq.charCodeAt(0)-65,z=+sq.slice(1)-1;
 answers.push(last.target);
 $('map').onclick({clientX:30+460*(x+.5)/n,clientY:30+460*(z+.5)/n});
 dirs[(+b+(i===3?1:0))%4*2].onclick();
 $('confirm').onclick();assert.ok(last.locked);
 if(!(last.done||last.streak===3))$('next').onclick();
}
if(fresh){
 assert.equal(new Set(answers.map(a=>a.split('/')[0])).size,5);
 assert.equal(last.score,12);
 assert.equal(last.looks,2);
 assert.ok(last.done);
}else{
 assert.equal(last.streak,3);
 assert.equal(answers.join(','),archive[l]);
}
}
const archive={"0": "D4/2,B3/0,A2/1", "6": "E2/2,D4/0,E3/3", "8": "A4/1,E6/1,F7/2", "2": "D7/3,F4/2,D8/3", "5": "E5/0,G1/2,A1/2", "11": "D6/2,G2/3,B3/1", "1": "A6/1,D6/3,F3/2", "3": "B6/0,C4/3,B4/2", "4": "F7/0,F8/0,B7/2", "7": "D5/2,C5/0,E8/0", "9": "C5/3,B4/2,D3/0", "10": "E1/2,D3/0,D5/2"};
for(let l=0;l<12;l++){
 test(l,'2026-12-16');
 test(l,'2026-12-17');
}
// New street layouts at all three sizes.
for(let l=0;l<3;l++)test(l,'2026-12-18');
for(let l=0;l<3;l++)test(l,'2026-12-19');
for(let day of ['08','12','16'])test(9,'2027-01-'+day);
// Random maps are scored too (their seeds carry no date).
for(let l=0;l<12;l+=4)test(l,'random-'+l,'random');
console.log('Grid Reference checks passed');
