'use strict';
function seedRandom(key){let h=2166136261;for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619)>>>0;return ()=>{h=(h+0x6D2B79F5)>>>0;let t=h;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}

// A fresh stream for each attempt keeps the worker and offline fallback identical.
let alibiRandom=Math.random;
function alibiDraw(){return alibiRandom();}
function generateCase({n,k,date,key,previousTheme}){
 const random=key==null;
 for(let attempt=0;attempt<(random?1:8);attempt++){
  alibiRandom=random?Math.random:seedRandom('Puzzle Pocket/'+key+'/'+attempt);
  const themes=ALIBI_THEMES.map((_,i)=>i).filter(i=>!random||i!==previousTheme);
  const theme=themes[Math.floor(alibiDraw()*themes.length)];
  try{return alibiCase(n,k,theme,random||date>=ALIBI_LIE_CRUX_FROM,random||date>=ALIBI_ALIBIS_FROM);}
  catch(e){if(random||attempt===7)throw e;}
 }
}
if(typeof self!=='undefined'&&typeof document==='undefined'){
 self.onmessage=({data})=>self.postMessage(generateCase(data));
}
if(typeof module!=='undefined')module.exports={generateCase,alibiTruth,alibiPerm};
function alibiShuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){let j=Math.floor(alibiDraw()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function alibiPerm(n){let out=[];function go(p,used){if(p.length===n){out.push(p);return;}for(let i=0;i<n;i++)if(!(used&(1<<i)))go(p.concat(i),used|(1<<i));}go([],0);return out;}
function alibiTruth(c,p,n){
 let v=false;
 if(c.kind==='direct')v=p[c.a*n+c.i]===c.x;
 else if(c.kind==='pair'){for(let i=0;i<n;i++)if(p[c.a*n+i]===c.x){v=p[c.b*n+i]===c.y;break;}}
 else v=p[2*n+c.i]<p[2*n+c.j];
 return c.neg?!v:v;
}
const ALIBI_THEMES=[["Country house","Each guest visited a different room, carried a different object and arrived at a different time.",["Room","Object","Arrival"],[["the Hall","the Study","the Loft","the Den","the Lab","the Cellar","the Lounge","the Shed","the Library"],["a key","a map","a coin","a book","a lamp","a pen","a ring","a scarf"],["9:00","9:10","9:20","9:30","9:40"]],[["visited","did not visit","who visited"],["carried","did not carry","who carried"],["arrived at","did not arrive at","who arrived at"]],["arrived before","arrived after"]],["Garden show","Each entrant displayed a different flower in a different coloured pot and finished in a different position.",["Flower","Pot colour","Place"],[["roses","tulips","dahlias","irises","lilies","poppies","orchids","asters"],["red","blue","green","yellow","purple","white","orange"],["1st","2nd","3rd","4th","5th"]],[["displayed","did not display","who displayed"],["used a pot coloured","did not use a pot coloured","who used a pot coloured"],["finished","did not finish","who finished"]],["finished ahead of","finished behind"]],["Book club","Each member chose a different genre, brought a different snack and hosted on a different day of the same week.",["Genre","Snack","Day"],[["crime","fantasy","history","romance","poetry","biography","horror","sci-fi"],["cake","biscuits","crisps","nuts","fruit","cheese","muffins","popcorn"],["Monday","Tuesday","Wednesday","Thursday","Friday"]],[["chose","did not choose","who chose"],["brought","did not bring","who brought"],["hosted on","did not host on","who hosted on"]],["hosted earlier in the week than","hosted later in the week than"]],["Railway excursion","Each traveller took a train to a different city, chose a different drink and departed at a different time.",["City","Drink","Departure"],[["Bath","Bristol","Exeter","York","Oxford","Cardiff","London","Leeds"],["tea","coffee","water","juice","cola","cocoa","lemonade","milk"],["10:00","10:15","10:30","10:45","11:00"]],[["travelled to","did not travel to","who travelled to"],["drank","did not drink","who drank"],["departed at","did not depart at","who departed at"]],["departed before","departed after"]],["Science fair","Each student presented a different project, wore a different badge colour and had a different judging slot.",["Project","Badge","Slot"],[["volcanoes","robots","rockets","magnets","plants","optics","batteries","bridges"],["red","blue","green","yellow","purple","orange","white","pink"],["13:00","13:10","13:20","13:30","13:40"]],[["presented a project on","did not present a project on","who presented a project on"],["wore a badge coloured","did not wear a badge coloured","who wore a badge coloured"],["was judged at","was not judged at","who was judged at"]],["was judged before","was judged after"]],["Baking contest","Each baker made a different bake, used a different main flavour and finished in a different position.",["Bake","Flavour","Place"],[["a tart","a loaf","a cake","a pie","a muffin","a biscuit","a scone","a brownie"],["lemon","vanilla","ginger","apple","chocolate","orange","almond","cinnamon"],["1st","2nd","3rd","4th","5th"]],[["made","did not make","who made"],["used","did not use","who used"],["finished","did not finish","who finished"]],["finished ahead of","finished behind"]],["Art auction","Each bidder bought a different artwork by a different artist and paid a different price.",["Artwork","Artist","Price"],[["a portrait","a landscape","a print","a sculpture","a textile","a sketch","a mosaic"],["Rowan","Blake","Ellis","Morgan","Reed","Taylor","Drew"],["£20","£40","£60","£80","£100"]],[["bought","did not buy","who bought"],["bought work by","did not buy work by","who bought work by"],["paid","did not pay","who paid"]],["paid less than","paid more than"]]];
const ALIBI_PAIRS=[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
// Daily cases before this date keep the original recipe so archive puzzles, saved progress and results stay valid.
const ALIBI_LIE_CRUX_FROM='2026-12-16';
// From this date, each suspect gives a first-person alibi, the liars are the culprits and the case ends with an accusation.
const ALIBI_ALIBIS_FROM='2026-12-17';
// [crime, accusation question, what the culprit did] for each theme in ALIBI_THEMES.
const ALIBI_CRIMES=[
 ["During the evening, the family's sapphire brooch disappeared.","Who took the brooch?","took the brooch"],
 ["Overnight, the judges' scorecards were tampered with.","Who tampered with the scorecards?","tampered with the scorecards"],
 ["Someone tore the last chapter out of the club's signed first edition.","Who tore out the chapter?","tore out the chapter"],
 ["The guard's cash box went missing from the platform office.","Who took the cash box?","took the cash box"],
 ["Someone sabotaged the leading project before the final judging.","Who sabotaged the project?","sabotaged the project"],
 ["Someone swapped the salt and sugar at the favourite's station.","Who swapped the salt and sugar?","swapped the salt and sugar"],
 ["A forged painting was slipped into the sale.","Who slipped in the forgery?","slipped in the forgery"]
];
function alibiCase(n,lies,themeIndex=0,lieCrux=true,alibis=false){
 const ps=alibiPerm(n),names=alibiShuffle(['Ada','Ben','Cleo','Dev','Eva','Finn','Gia','Hugo','Ivy','Jude','Kit','Lena','Milo','Nina','Owen','Pia','Quinn','Rosa','Sam','Tess']).slice(0,n);
 const theme=ALIBI_THEMES[themeIndex];
 const values=theme[3].map((v,i)=>(i===2?v.slice():alibiShuffle(v)).slice(0,n));
 const defs=[];
 for(let a=0;a<3;a++)for(let i=0;i<n;i++)for(let x=0;x<n;x++)defs.push({kind:'direct',a,i,x,key:'d'+a+':'+i+':'+x});
 for(let a=0;a<3;a++)for(let b=a+1;b<3;b++)for(let x=0;x<n;x++)for(let y=0;y<n;y++)defs.push({kind:'pair',a,b,x,y,key:'p'+a+':'+b+':'+x+':'+y});
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)defs.push({kind:'order',i,j,key:'o'+i+':'+j});
 for(let attempt=0;attempt<(alibis?400:lieCrux?100:25);attempt++){
  const target=[...alibiShuffle(ps)[0],...alibiShuffle(ps)[0],...alibiShuffle(ps)[0]];
  // Two independent clock-camera records bound the largest search to 86,400 hypotheses.
  const fixed=n===5?alibiShuffle([...Array(n).keys()]).slice(0,2).map(i=>({kind:'direct',a:2,i,x:target[2*n+i],key:'d2:'+i+':'+target[2*n+i],neg:false})):[];
  const known=new Set(fixed.map(c=>c.i));
  // Two verified links restrict the search before allocating assignments.
  // Each spans a different category pair, so neither gives a suspect away directly.
  const linked=alibis&&n===5;
  if(linked){
   for(let a=0;a<2;a++){
    const i=Math.floor(alibiDraw()*n),x=target[a*n+i],y=target[(a+1)*n+i];
    fixed.push({kind:'pair',a,b:a+1,x,y,key:'p'+a+':'+(a+1)+':'+x+':'+y,neg:false});
   }
  }
  const hypotheses=[];
  for(let time of ps){if(fixed.some(c=>c.kind==='direct'&&time[c.i]!==c.x))continue;
   if(!linked){for(let loc of ps)for(let obj of ps)hypotheses.push(loc.concat(obj,time));continue;}
   for(let obj of ps){
    if(linked&&time[obj.indexOf(fixed[3].x)]!==fixed[3].y)continue;
    for(let loc of ps){
     if(linked&&obj[loc.indexOf(fixed[2].x)]!==fixed[2].y)continue;
     hypotheses.push(loc.concat(obj,time));
    }
   }}
  const liarIndices=new Set(alibiShuffle([...Array(n).keys()]).slice(0,lies));
  const witnesses=[],used=new Set(fixed.map(c=>c.key));
  const available=defs.filter(c=>!(c.kind==='direct'&&c.a===2&&known.has(c.i))&&!(c.kind==='order'&&known.has(c.i)&&known.has(c.j)));
  for(let i=0;i<n;i++){
   const d=alibiShuffle(available.filter(c=>!used.has(c.key)&&(!alibis||(c.kind==='direct'?c.i===i:c.kind==='order'&&(c.i===i||c.j===i)))))[0];
   if(!d)break;
   used.add(d.key);
   const neg=alibiTruth(d,target,n)===liarIndices.has(i);
   witnesses.push({...d,neg,speaker:i});
  }
  if(witnesses.length!==n)continue;
  const lieMask=p=>{let mask=0,count=0;for(let i=0;i<n;i++)if(!alibiTruth(witnesses[i],p,n)){mask|=1<<i;count++;}return {mask,count};};
  let pool=hypotheses.filter(p=>lieMask(p).count===lies);
  if(pool.length<2)continue;
  const evidence=fixed.slice();
  let candidates=available.filter(d=>!used.has(d.key)).map(d=>({...d,neg:!alibiTruth(d,target,n)}));
  // Assignments allowed by the evidence alone, ignoring the witness rule. A clue is only usable if,
  // afterwards, no liar's statement is disproved by the evidence and at most one statement is settled.
  let evidencePool=hypotheses;
  const keepsLieCrux=ev=>{if(!lieCrux)return true;let settled=0;for(let i=0;i<n;i++){const w=witnesses[i],t=alibiTruth(w,ev[0],n);if(ev.every(p=>alibiTruth(w,p,n)===t)){if(liarIndices.has(i)||++settled>1)return false;}}return true;};
  // From 17 Dec (the alibis cases), the evidence must also rule out all assignments with too few lies,
  // including one-lie alternatives on Master.
  let low=alibis?evidencePool.filter(p=>lieMask(p).count<lies):[];
  while((pool.length>1||low.length)&&candidates.length){
   // Sample many possible true clues, favouring a substantial but not overwhelming reduction.
   const scored=[];
   for(let c of alibiShuffle(candidates).slice(0,36)){
    let count=0;for(let p of pool)if(alibiTruth(c,p,n))count++;
    if(!low.length){if(count===pool.length||!count)continue;scored.push({c,score:Math.abs(count/pool.length-.44)+(c.kind==='direct'&&!c.neg?.09:0)+alibiDraw()*.10});continue;}
    // Also favour clues that eliminate the assignments with too few lies.
    let cut=0;for(let p of low)if(!alibiTruth(c,p,n))cut++;
    if(pool.length>1?(count===pool.length||!count)&&!cut:!cut)continue;
    const share=pool.length>1&&count<pool.length?Math.abs(count/pool.length-.44):.6;
    scored.push({c,score:share-.5*cut/low.length+(c.kind==='direct'&&!c.neg?.09:0)+alibiDraw()*.10});
   }
   scored.sort((a,b)=>a.score-b.score);
   if(!scored.length)for(let c of candidates)if(pool.some(p=>!alibiTruth(c,p,n))||low.some(p=>!alibiTruth(c,p,n)))scored.push({c});
   let best=null,nextEvidencePool=null;
   for(const {c} of scored){const next=evidencePool.filter(p=>alibiTruth(c,p,n));if(keepsLieCrux(next)){best=c;nextEvidencePool=next;break;}}
   if(!best)break;
   evidence.push(best);evidencePool=nextEvidencePool;low=low.filter(p=>alibiTruth(best,p,n));pool=pool.filter(p=>alibiTruth(best,p,n));candidates=candidates.filter(c=>c.key!==best.key);
  }
  if(pool.length!==1||low.length)continue;
  // Remove any non-camera clue redundant given the witness rule.
  for(let j=evidence.length-1;j>=fixed.length;j--){
   const test=evidence.filter((_,k)=>k!==j);let count=0;
   for(let p of hypotheses){if(!test.every(c=>alibiTruth(c,p,n)))continue;const k=lieMask(p).count;if(alibis&&k<lies){count=2;break;}if(k===lies&&++count>1)break;}
   if(count===1)evidence.splice(j,1);
  }
  // The witness rule must actually matter: at least one different assignment survives verified evidence alone.
  let alternative=false;
  for(let p of hypotheses)if(evidence.every(c=>alibiTruth(c,p,n))&&lieMask(p).count!==lies){alternative=true;break;}
  if(!alternative)continue;
  // Removing redundant clues can only unsettle statements, but check the final evidence anyway.
  if(lieCrux&&!keepsLieCrux(hypotheses.filter(p=>evidence.every(c=>alibiTruth(c,p,n)))))continue;
  const solution=Array(3*n*n+n).fill(2);
  for(let a=0;a<3;a++)for(let i=0;i<n;i++)solution[a*n*n+i*n+target[a*n+i]]=1;
  for(let i=0;i<n;i++)solution[3*n*n+i]=liarIndices.has(i)?1:2;
  return {names,values,evidence,witnesses,target,solution,lies,theme,crime:alibis?ALIBI_CRIMES[themeIndex]:null};
 }
 throw Error('Could not generate a unique case');
}
