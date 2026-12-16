// Rebuild from the local frozen plans, without querying a service.
'use strict'
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
globalThis.window=globalThis
require('../data/routes.js')
require('./replay.cjs')
const {cases}=require('../data/heldout.json')
const B=ROUTE_BANK,seed=181216
function check(ok){if(!ok)throw Error('Invalid held-out replay')}
const hash=id=>crypto.createHash('sha256').update(seed+id).digest('hex')
function crop(q,i){
 const {doc,current,row,options}=q
 const ids=[row.robots[i],...row.blocked[i]],edges=[]
 const xy=ids.map(id=>{
   const {x,j}=current.states[id]
   if(id!==ids[0]){
     const event=doc.eid[id][j+1]
     const [,owner,nom,,gate]=doc.events[event-doc.spec.size-1]
     const parent=doc.entries[gate-1][1]
     check(owner===id&&nom<=19&&options[0].times[gate]>18&&ids.includes(parent))
     edges.push([parent,id])
   }
   return [id,x%doc.map.width,Math.floor(x/doc.map.width)]
 })
 const xs=xy.map(p=>p[1]),ys=xy.map(p=>p[2])
 const left=Math.min(...xs)-2,top=Math.min(...ys)-2
 const grid=Array.from({length:Math.max(...ys)-top+3},(_,y)=>
   Array.from({length:Math.max(...xs)-left+3},(_,x)=>doc.map.grid[y+top]?.[x+left]||'T').join(''))
 return {edges,nodes:xy.map(([id,x,y])=>[id,x-left,y-top]),grid}
}
function build(){
 const buckets={},counts={win:0,loss:0,tie:0}
 let doc
 const ids=Object.keys(cases).sort()
 check(ids.length===480&&Object.keys(B.cases).length===480)
 for(const id of ids){
   const q=Fleet.trial(B,id,false,doc)
   doc=q.doc
   const outcomes=cases[id],ai=q.row.picks.h16
   check(q.options.every((o,i)=>o.extra===outcomes[i].extra&&Math.max(...o.waits)===outcomes[i].wait))
   const forecast=q.options.map(o=>Fleet.frame(doc,o,34).progressGap)
   check(String(forecast)===String(q.row.deficits[16])&&ai===forecast.indexOf(Math.min(...forecast)))
   const d=outcomes[ai].extra-outcomes[0].extra
   const result=d===0?'tie':d<0?'win':'loss'
   counts[result]++
   if(!q.row.blocked.some(b=>b.length))continue
   const gap=outcomes.map(o=>o.extra).sort((a,b)=>a-b)[1]-q.bestCost
   const difficulty=gap<=40?'close':'wide'
   const item={id,ai,result,difficulty,map:doc.spec.map,forecast,outcomes,
     wrong:Number(outcomes[ai].extra>q.bestCost),robots:q.row.robots,panels:[0,1,2].map(i=>crop(q,i))}
   const stratum=[result,item.map,difficulty].join('-')
   ;(buckets[stratum]??=[]).push(item)
 }
 const pairs=[],practice=[],used=new Set()
 const strata=Object.keys(buckets).sort((a,b)=>buckets[a].length-buckets[b].length||(a<b?-1:1))
 for(const key of strata){
   // Prefer genuine downstream chains, with a deterministic tie-break within the same depth.
   const downstream=t=>t.panels.some(p=>p.edges.some(([a])=>!t.robots.includes(a)))
   const list=buckets[key].sort((a,b)=>Number(downstream(b))-Number(downstream(a))||
     (hash(a.id)<hash(b.id)?-1:1))
   const desired=Number(key.startsWith('loss')||key.startsWith('tie')&&key.endsWith('close'))
   const pair=[]
   for(const item of list){
     const route=item.id.slice(0,-2)
     if(item.wrong!==desired||used.has(route))continue
     used.add(route);pair.push(item)
     if(pair.length===2)break
   }
   if(pair.length!==2)throw Error(key)
   pairs.push(pair)
 }
 for(const item of Object.values(buckets).flat()){
   if(!used.has(item.id.slice(0,-2))&&item.wrong===practice.length){
      practice.push(item);used.add(item.id.slice(0,-2))
   }
 }
 check(pairs.length===12&&practice.length===2)
 return {seed,counts,pairs,practice}
}
const result=build(),file=path.join(__dirname,'../web/bank.js')
const payload='globalThis.BANK='+JSON.stringify(result)+';\n'
if(process.argv.includes('--check'))check(fs.readFileSync(file,'utf8').replaceAll('\r','')===payload)
else fs.writeFileSync(file,payload)
console.log(JSON.stringify({seed,counts:result.counts,branches:1440,items:24,edges:result.pairs.flat().map(q=>q.panels.reduce((a,p)=>a+p.edges.length,0))}))
