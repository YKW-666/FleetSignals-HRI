/* Browser execution model. The same file is tested in Node against every Python holdout. */
"use strict";
((target)=>{
const ORDERS=[[0,1,2],[1,0,2],[2,0,1]],REQUEST=[12,14,16],LETTERS="ABC";
function need(test,description){if(!test)throw new Error(description)}
function compile(bank,id){
 const spec=bank.plans[id],map=bank.maps[spec.map],deltas=[1,map.width,-1,-map.width]
 const encoded=atob(spec.raw),bytes=Uint8Array.from(encoded,z=>z.charCodeAt(0)),dv=new DataView(bytes.buffer);
 const cells=[],nominal=[],eid=[],queue=[]
 let offset=0
 for(let i=0;i<spec.size;i++){
  let pos=dv.getUint16(offset,true),len=dv.getUint16(offset+2,true),t=0
  offset+=4
  const route=[pos],clock=[0]
  queue.push([0,i,0,pos])
  for(let j=1;j<=len;j++){
   const b=bytes[offset++];t+=1+(b>>2);pos+=deltas[b&3]
   route.push(pos);clock.push(t);queue.push([t,i,j,pos])
  }
  cells.push(route);nominal.push(clock);eid.push(new Uint32Array(len+1))
 }
 need(offset===bytes.length,"Invalid route length")
 queue.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 queue.forEach((entry,k)=>eid[entry[1]][entry[2]]=k+1)
 const waits=new Map(),events=[]
 for(let k=0;k<queue.length;k++){
  const [t,i,j,cell]=queue[k],id=k+1
  const [pre,lag]=waits.get(cell)||[0,0]
  if(j)events.push([id,i,t,eid[i][j-1],pre,lag])
  const finish=j===cells[i].length-1
  waits.set(cell,[finish?id:eid[i][j+1],finish?2:1])
 }
 return {id,spec,map,cells,nominal,eid,events,entries:queue,total:queue.length,cleanMax:Math.max(...nominal.map(q=>q[q.length-1]))}
}
function branch(doc,trial,service,first){
 const order=ORDERS[first],count=doc.spec.size
 let end=18
 const ends=[0,0,0],starts=[0,0,0]
 for(const j of order){starts[j]=end;end+=service[j];ends[j]=end}
 need(end===42,'Work budget drift')
 const waits=starts.map((s,i)=>s-REQUEST[i]),req=new Int16Array(count),release=new Int16Array(count)
 for(let j=0;j<3;j++){req[trial.robots[j]]=REQUEST[j];release[trial.robots[j]]=ends[j]}
 const times=new Uint16Array(doc.total+1)
 for(const [k,i,free,prev,gate,lag] of doc.events){
  let next=Math.max(free,times[prev]+1,times[gate]+lag)
  if(next>req[i]&&next<=release[i])next=release[i]+1
  times[k]=next
 }
 const clocks=doc.eid.map(index=>Uint16Array.from(index,n=>times[n]))
 const finish=clocks.map(x=>x[x.length-1]),delay=finish.map((v,i)=>v-doc.nominal[i][clocks[i].length-1])
 const extra=delay.reduce((u,v)=>u+v,0),max=Math.max(...finish),others=extra-trial.robots.reduce((u,i)=>u+delay[i],0)
 return {first,order,starts,ends,waits,clocks,finish,delay,extra,others,max,times}
}
function stepIndex(sequence,tick){
 let lo=0,hi=sequence.length
 while(lo<hi){const m=(lo+hi)>>1;if(sequence[m]<=tick)lo=m+1;else hi=m}
 return lo-1
}
function frame(doc,run,tick){
 const states=[]
 let counted=0,unserved=0,delay=0,lateAlive=0,progressGap=0
 for(let id=0;id<doc.spec.size;id++){
  const route=doc.cells[id],clock=run.clocks[id],nominal=doc.nominal[id],nominalEnd=nominal[nominal.length-1],end=run.finish[id]
  const j=stepIndex(clock,tick),clean=stepIndex(nominal,tick),x=route[j]
  const ahead=clean-j
  const on=tick<=end
  if(on)counted++
  if(end>tick)unserved++
  const waitHere=j<route.length-1&&clock[j+1]>tick+1
  delay+=Math.max(0,Math.min(tick,end)-nominalEnd)
  if(tick>=nominalEnd&&end>tick)lateAlive++
  progressGap+=ahead
  states.push({id,j,x,on,ahead,end,waitHere})
 }
 return {states,counted,unserved,delay,lateAlive,progressGap,tick}
}
function trial(bank,key,uneven,doc){
 const row=bank.cases[key]
 need(row,"Incident unavailable")
 if(!doc||doc.id!==row.route_id)doc=compile(bank,row.route_id)
 const service=uneven?row.service:[8,8,8]
 const options=ORDERS.map((_,i)=>branch(doc,row,service,i)),limit=Math.max(...options.map(r=>r.max))
 const bestCost=Math.min(...options.map(z=>z.extra))
 const best=options.map((v,i)=>v.extra===bestCost?i:-1).filter(x=>x>=0)
 const current=frame(doc,options[0],18)
 for(const [j,id] of row.robots.entries())need(current.states[id].x===row.cells[j],"Position mismatch")
 return {doc,row,service,options,limit,best,bestCost,current}
}

function status(q,run,which,tick){
 const agent=q.row.robots[which]
 if(tick<REQUEST[which])return 'moving'
 if(tick<run.starts[which])return 'waiting'
 if(tick<run.ends[which])return 'serving'
 if(tick>=run.finish[agent])return 'done'
 return 'released'
}
function visitors(q,which,h=16){
 const cell=q.row.cells[which],ids=[]
 for(let n=0;n<q.doc.cells.length;n++){
  if(n===q.row.robots[which])continue
  const p=q.doc.cells[n],t=q.doc.nominal[n]
  for(let j=1;j<p.length;j++){
   if(t[j]>18+h)break
   if(t[j]>18&&p[j]===cell){ids.push(n);break}
  }
 }
 return ids
}
// Backtrack just one binding dependency path for an arrival that is later than in another branch.
function witness(q,a,b){
 const primary=q.options[a],contrast=q.options[b]
 const bad=primary.extra>=contrast.extra?primary:contrast,good=bad===primary?contrast:primary
 const gains=bad.finish.map((v,i)=>v-good.finish[i])
 const candidates=gains.map((d,k)=>k).filter(k=>!q.row.robots.includes(k)&&gains[k]>0).sort((i,j)=>gains[j]-gains[i]||i-j)
 const impact={slower:bad.first,faster:good.first,more:gains.filter(x=>x>0).length,less:gains.filter(x=>x<0).length,delta:bad.extra-good.extra}
 if(!candidates.length)return {...impact,edges:[]}
 const target=candidates[0],doc=q.doc,path=[]
 let id=doc.eid[target].at(-1),sharedCause=false
 for(let i=0;i<doc.total;i++){
  need(id>doc.spec.size&&bad.times[id]>good.times[id],'Invalid witness order')
  const [event,owner,nominal,previous,gate,lag]=doc.events[id-doc.spec.size-1]
  need(event===id,'Event indexing')
  const own=bad.times[previous]+1,external=bad.times[gate]+lag,raw=Math.max(nominal,own,external)
  if(bad.times[id]>raw){
    const source=q.row.robots.indexOf(owner)
    need(source>=0&&bad.ends[source]+1===bad.times[id]&&raw>REQUEST[source],'Invalid intervention source')
    return {...impact,source,sourceRobot:owner,release:bad.ends[source],otherRelease:good.ends[source],target,sourceEvent:id,
            later:bad.finish[target],earlier:good.finish[target],edges:path.reverse(),sharedCause}
  }
  const self=own===bad.times[id]&&bad.times[previous]>good.times[previous]
  const via=gate&&external===bad.times[id]&&bad.times[gate]>good.times[gate]
  if(self&&via)sharedCause=true
  if(via){
    const [,,j,cell]=doc.entries[id-1],prior=doc.entries[gate-1][1]
    if(prior!==owner){
      path.push({from:prior,to:owner,cell,j,event,gate,lag,
                 exit:bad.times[gate]+lag-1,earlierExit:good.times[gate]+lag-1,
                 arrive:bad.times[event],earlierArrive:good.times[event]})
    }
    id=gate
  }else{
    need(self,'No binding predecessor')
    id=previous
  }
 }
 throw Error('Dependency loop')
}
target.Fleet={compile,branch,frame,trial,status,stepIndex,visitors,witness,ORDERS,REQUEST,LETTERS}
})(typeof window==='undefined'?globalThis:window);
