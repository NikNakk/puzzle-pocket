'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {generateCase,alibiPerm}=require('../alibi.js');
const html=fs.readFileSync('index.html','utf8');
const ui=html.split('<script>')[1].split('</script>')[0];
new Function(ui);
const engine=fs.readFileSync('alibi.js','utf8');
const context=vm.createContext({self:{postMessage:c=>context.result=c}});
vm.runInContext(engine,context);
vm.runInContext(ui.slice(ui.indexOf('function alibiCulprits'),ui.indexOf('function checkAlibi'))+
  '\nlet current;function finish(){current.phase="won"}function render(){}function message(m){self.msg=m}',context);
function test(date,n,archiveHash){
 const k=n===5?2:1,input={date,n,k,key:'v1/'+date+'/alibi/'+(n-3)};
 context.self.onmessage({data:input});
 const c=context.result;
 if(archiveHash){
  assert.equal(require('crypto').createHash('sha1').update(JSON.stringify(c)).digest('hex').slice(0,10),archiveHash);
  return;
 }
 // Independently enumerate all assignments consistent with the verified times.
 function truth(e,p){
  const yes=e.kind==='direct'?p[e.a][e.i]===e.x:e.kind==='order'?p[2][e.i]<p[2][e.j]:p[e.a].indexOf(e.x)===p[e.b].indexOf(e.y);
  return e.neg?!yes:yes;
 }
 const ps=alibiPerm(n),seen=new Set();
 let answers=0,other;
 for(const t of ps){
  if(c.evidence.some(e=>e.kind==='direct'&&e.a===2&&!truth(e,[null,null,t])))continue;
  for(const a of ps)for(const b of ps){
   const p=[a,b,t];
   if(!c.evidence.every(e=>truth(e,p)))continue;
   const falseCount=c.witnesses.filter((w,i)=>{if(truth(w,p)){seen.add(i);return false;}return true;}).length;
   assert.ok(falseCount>=k);
   if(falseCount===k){answers++;assert.deepEqual(p.flat(),Array.from(c.target));}
   else other=p.flat();
  }
 }
 assert.equal(answers,1);assert.ok(other);assert.equal(seen.size,n);
 context.other=other;context.n=n;
 vm.runInContext(`
 {const c=result,sol=expandAlibi(c,n),liars=alibiCulprits(c);
 current={case:c,n,solution:sol,state:expandAlibi({...c,target:other},n),accused:liars};
 accuseAlibi();self.feedback=self.msg;
 current.state=sol.slice();current.state.fill(1,6*n*n);
 current.accused=liars.map((i,j)=>j?i:c.names.findIndex((_,x)=>!liars.includes(x)));
 accuseAlibi();self.wrong=self.msg;
 current.accused=liars;accuseAlibi();self.ok=current.phase==='won'&&String(current.state)===String(sol);}
 `,context);
 assert.match(context.self.feedback,/fits the evidence/);assert.match(context.self.wrong,/revise/);assert.ok(context.self.ok);
}
['e8185b1fcb','992138b9b6','92ceaefa5d'].forEach((hash,i)=>test('2026-12-16',i+3,hash));
for(let i=0;i<Number(process.env.DAYS||3);i++)
 for(let n=3;n<=5;n++)test(new Date(Date.UTC(2026,11,17+i)).toISOString().slice(0,10),n);
console.log('Alibi checks passed');
