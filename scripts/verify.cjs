'use strict'

require('../web/code.js')
require('../web/source.js')
require('../web/states.js')
const C=globalThis.FOLD
function check(value,message){if(!value)throw Error(message)}
const views={whole:i=>true,left_half:i=>i<12,right_half:i=>i>=12,middle_eight:i=>i>=8&&i<16,
 middle_hidden:i=>i<8||i>=16,outer_eight:i=>i<4||i>=20,left_quarter:i=>i<6,right_quarter:i=>i>=18}
for(let j=0;j<=16;j++)views['window'+j]=i=>i>=j&&i<j+8
function scan(D,strict){
 const sets=D.TARGETS.map(s=>{
   const patterns=new Set()
   for(let t=0;t<1500;t++){
    const a=D.lit(s,t,'A'),b=D.lit(s,t,'B')
    for(const x of [a,b])check(x.mask.length===24&&x.mask.reduce((a,b)=>a+b)===6,'LED count')
    check(a.intensity===b.intensity,'Unequal intensity')
    if(t===1499)check(String(a.mask)===String(b.mask),'unmatched static pattern')
    patterns.add(b.mask.join(''))
   }
   return [...patterns]
 })
 const report={}
 for(const [name,keep] of Object.entries(views)){
   const cropped=sets.map(words=>words.map(w=>[...w].filter((_,i)=>keep(i)).join('')))
   const pairs=[]
   let min=24
   for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
     if(cropped[i].some(a=>cropped[j].includes(a)))pairs.push([D.TARGETS[i],D.TARGETS[j]])
     for(const a of cropped[i])for(const b of cropped[j])min=Math.min(min,[...a].filter((x,k)=>x!==b[k]).length)
   }
   if(strict)check(!pairs.length,name)
   report[name]={pairs,min}
 }
 return report
}
const current=scan(C,true)
for(let i=0;i<32;i++){
  const f={assigned:!!(i&16),processing:!!(i&8),yield:!!(i&4),occupied:!!(i&2),stale:!!(i&1)}
  check(C.resolve(f)===(f.stale?'unknown':f.assigned?'request':f.processing?'process':f.yield?'yield':f.occupied?'blocked':'ready'),'priority')
}
const base=C.prepared(C.scheduled(),'B')
for(const [t,x,y] of SOURCE.observed){
  const ms=t<18?(t-16)*1200:t<26?2400+(t-18)*1300/8:t<=42?3700+(t-26)*4400/16:t===43?9200:11950
  const v=C.frame(base,ms)
  check(v.x18===x&&v.x23===y,'observed position')
}
let preemptions=0,frames=0
for(const key of ['yield','occupied','stale'])for(let t=9200;t<=10700;t++){
 const run=C.prepared(C.scheduled('source',[[t,key,true],[t+360,key,false]]),'B')
 check(run.moveAt===t+1860&&C.frame(run,t).state===({yield:'yield',occupied:'blocked',stale:'unknown'})[key]&&
       C.frame(run,t+1859).state==='ready'&&C.frame(run,t+1860).state==='move','timer or priority')
 preemptions++
}
for(const preset of Object.keys(C.presets)){
 const run=C.prepared(C.scheduled(preset),'B')
 for(let ms=0;ms<=run.end;ms++){
   const v=C.frame(run,ms)
   check(v.state===(ms>=run.moveAt?'move':C.resolve(v.flags))&&v.mask.reduce((a,b)=>a+b)===6,'timeline')
   if(C.TARGETS.includes(v.state))check(String(v.mask)===String(C.isolated(v.state,'B',v.age).mask),'render mismatch')
   frames++
 }
}
const report={priority_inputs:32,observed:SOURCE.observed.length,step_ms:1,cycle_ms:1500,preemptions,frames,current}
report.legacy=scan(require('./legacy.cjs'),false)
check(report.legacy.middle_eight.pairs.length===2,'legacy fixture')
console.log(JSON.stringify(report))
