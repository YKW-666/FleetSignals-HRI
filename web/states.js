/* Pure event model. This file changes screen states only. It contains no device IO. */
"use strict";
(()=>{
const src=globalThis.SOURCE
const LEAD=1500,TRAVEL=1250,CELL=1.68
const TARGETS=['request','yield','blocked','ready']
const STATES={
 request:{cn:'等你确认',en:'Confirm job',icon:'call',voice:'请确认十八号工单。',notes:[733,922]},
 process:{cn:'确认处理中',en:'Review active',icon:'time',voice:'确认处理中。',notes:[513]},
 blocked:{cn:'前车占位',en:'Queue ahead',icon:'bars',voice:'已确认，等待前车。',notes:[334]},
 yield:{cn:'正在让行',en:'Yielding',icon:'yield',voice:'我正在让行。',notes:[622,466]},
 ready:{cn:'准备前行',en:'Starting soon',icon:'ready',voice:'我准备前行。',notes:[391,493,587]},
 move:{cn:'前行中',en:'Moving',icon:'move',voice:'前行中。',notes:[]},
 unknown:{cn:'状态待定',en:'Status pending',icon:'lost',voice:'状态待定。',notes:[292,292]},
}
const START=0,SERVICE=2400,CLEARED=3700,FRONT=8100,OPEN=9200
const presets={
 source:[],
 yield:[[6800,'yield',true],[10300,'yield',false]],
 interrupt:[[9800,'yield',true],[11700,'yield',false]],
 reblock:[[9800,'occupied',true],[11700,'occupied',false]],
 stale:[[9800,'stale',true],[11700,'stale',false]]
}
const boundaries=[
 [START,{assigned:true,processing:false,occupied:true,yield:false,stale:false},'assigned'],
 [SERVICE,{assigned:false,processing:true},'service'],
 [CLEARED,{processing:false},'accepted'],
 [OPEN,{occupied:false},'cell_open']
]
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const mix=(a,b,t)=>a+(b-a)*t
const ease=t=>{const p=clamp(t);return p*p*p*(10+p*(-15+6*p))}
function resolve(f){
 if(f.stale)return 'unknown'
 if(f.assigned)return 'request'
 if(f.processing)return 'process'
 if(f.yield)return 'yield'
 if(f.occupied)return 'blocked'
 return 'ready'
}
function scheduled(script='source',custom=[]){
 if(!Object.hasOwn(presets,script))throw Error("Unsupported clip")
 const seq=boundaries.map(([ms,flags,why])=>({ms,flags,why}))
 for(const [ms,k,on] of [...presets[script],...custom]){
  if(!Number.isFinite(ms)||ms<0||!['yield','occupied','stale'].includes(k)||typeof on!=='boolean')throw Error("Bad demonstration event")
  seq.push({ms,flags:{[k]:on},why:k+(on?'_start':'_end')})
 }
 seq.sort((a,b)=>a.ms-b.ms)
 let flags={},state='',at=0,out=[],events=[],readyUntil=Infinity,moveAt=Infinity
 function change(ms,value,why){
  if(value===state)return
  state=value;at=ms
  readyUntil=value==='ready'?ms+LEAD:Infinity
  if(value==='move')moveAt=ms
  out.push({ms,state:value,why,flags:{...flags}})
 }
 for(let i=0;i<seq.length;){
  const ms=seq[i].ms,why=[]
  if(readyUntil<ms){change(readyUntil,'move','lead_finished');break}
  // All simultaneous state inputs are merged before the timer is considered.
  while(i<seq.length&&seq[i].ms===ms){
    Object.assign(flags,seq[i].flags);why.push(seq[i].why);i++
  }
  change(ms,resolve(flags),why.join('+'))
  events.push({ms,flags:{...flags},why})
  if(readyUntil===ms){change(ms,'move','lead_finished');break}
 }
 if(Number.isFinite(readyUntil))change(readyUntil,'move','lead_finished')
 const end=Number.isFinite(moveAt)?moveAt+TRAVEL:Math.max(OPEN,at)+LEAD+TRAVEL
 for(let j=0;j<out.length;j++)out[j].until=j+1<out.length?out[j+1].ms:end
 return {script,custom,intervals:out,events,moveAt,end}
}
function angles(state,age,style){
 if(style==='A')return [21,21]
 const p=age/1000
 switch(state){
  case 'request':return [68+11*Math.sin(2*Math.PI*p/1.15),7]
  case 'process':return [34,34]
  case 'yield':return [3,3]
  case 'blocked':return [84,84]
  case 'ready':return [133-5*Math.sin(2*Math.PI*p/1.4),47+5*Math.sin(2*Math.PI*p/1.4)]
  case 'move':return [11,11]
  case 'unknown':return [21,21]
  default:throw Error('Unknown pose')
 }
}
function lit(state,age,style){
 const p=(Math.max(0,age)%LEAD)/LEAD, mask=Array(24).fill(0)
 const seq=globalThis.CODE.frames[state]
 if(seq){
   const last=seq.length-1
   const k=style==='A'?last:Math.min(last,Math.floor(p*1.5*seq.length))
   for(const i of seq[k]) mask[i]=1
 }else{
   const j=state==='process'?5:3
   for(let i=j;i<j+3;i++)mask[i]=mask[23-i]=1
 }
 return {mask,intensity:.68+.16*(.5-.5*Math.cos(p*2*Math.PI))}
}
function prepared(clip,style){
 let before=null,frames=[]
 for(const v of clip.intervals){
   const prior=before?angleAt(before,v.ms,style):[21,21]
   const obj={...v,prior}
   frames.push(obj);before=obj
 }
 return {...clip,style,intervals:frames}
}
function angleAt(item,ms,style){
 const age=ms-item.ms,goal=angles(item.state,age,style)
 const f=style==='A'?1:ease(age/435)
 return goal.map((v,i)=>mix(item.prior[i],v,f))
}
function frame(clip,ms){
 ms=clamp(ms,0,clip.end)
 const interval=clip.intervals.findLast(x=>x.ms<=ms),age=ms-interval.ms
 const state=interval.state
 const beforeOpen=ms<OPEN
 const travel=clamp((ms-clip.moveAt)/TRAVEL)
 const frontMove=clamp((ms-FRONT)/(OPEN-FRONT))
 const x18=23+ease(travel),x23=24+ease(frontMove)+ease(travel)
 const currentTick=ms<SERVICE?16+2*ms/SERVICE:ms<CLEARED?18+8*(ms-SERVICE)/(CLEARED-SERVICE):
  ms<FRONT?26+16*(ms-CLEARED)/(FRONT-CLEARED):beforeOpen?42+frontMove:43+travel
 return {ms,state,age,simulatedReservation:clip.script==='reblock'&&state==='blocked'&&ms>=OPEN,flags:clip.events.findLast(x=>x.ms<=ms)?.flags,angles:angleAt(interval,ms,clip.style),
    ...lit(state,age,clip.style),z:(x18-23)*CELL,aheadZ:(x23-23)*CELL,rawTick:currentTick,turning:travel,
    x18,x23,style:clip.style,entry:interval.ms,until:interval.until}
}
function isolated(state,style,ms){
 if(!TARGETS.includes(state)||!['A','B'].includes(style))throw Error('Unknown trial type')
 const item={state,prior:[21,21],ms:0}
 return {ms,state,age:ms,angles:angleAt(item,ms,style),...lit(state,ms,style),z:0,aheadZ:CELL,style}
}
globalThis.FOLD={STATES,TARGETS,LEAD,TRAVEL,CELL,SERVICE,CLEARED,FRONT,OPEN,presets,resolve,scheduled,prepared,frame,isolated,ease,lit,angles}
})();
