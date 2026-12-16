// Original lamp function for regression only. No browser import.
const {ease,LEAD,TARGETS}=globalThis.FOLD
function lit(state,age,style){
 const u=Math.max(0,age),a=Array(24).fill(0),p=(u%1500)/1500
 function pair(pos){for(let j=0;j<3;j++){a[pos+j]=1;a[23-pos-j]=1}}
 if(state==='request'||state==='yield'){
   // The two address lights stay fixed. The other four return along the same path.
   const req=state==='request',fixed=req?10:0
   a[fixed]=a[23-fixed]=1
   const allowed=[1,2,4,6,8,9,11]
   const phase=ease(Math.min(1,p*1.28))
   const lead=style==='A'?5:Math.round(phase*5)
   const offset=req?lead:5-lead
   for(const k of allowed.slice(offset,offset+2))a[k]=a[23-k]=1
 }else if(state==='blocked')pair(7)
 else if(state==='ready'){
   a[18]=a[20]=1
   const allowed=[1,2,3,4,5,6,8,9,11,12,14,15,17,19,21,22]
   const offset=style==='A'?12:Math.min(12,Math.floor(u/LEAD*14))
   for(const k of allowed.slice(offset,offset+4))a[k]=1
 }else if(state==='process')pair(5)
 else pair(3)
 return {mask:a,intensity:.68+.16*(.5-.5*Math.cos(p*2*Math.PI))}
}
module.exports={lit,TARGETS}
