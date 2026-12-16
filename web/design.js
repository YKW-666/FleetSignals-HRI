'use strict'
;(()=>{
const states=['request','yield','blocked','ready']
const views=['whole','middle_eight','middle_hidden']
function latin(n,row){
 return Array.from({length:n},(_,i)=>(row+(i%2?(i+1)/2:n-i/2))%n)
}
function schedule(exp,slot){
 if(!Number.isInteger(slot)||slot<1||slot>36)throw Error('Slot outside 1–36')
 const k=slot-1
 if(exp===1){
   return latin(12,k).flatMap((c,b)=>latin(4,Math.floor(k/12)+[2,0,1,2,3,0,2,0,3,0,1,2][b]+k).map(t=>({
     arm:c%2?'B':'A',screen:c%4<2?'off':'on',view:views[Math.floor(c/4)],truth:states[t]
   })))
 }
 const swap=Math.floor(k/2)%2
 return [k%2,1-k%2].flatMap((arm,b)=>latin(12,k+6*b).map(j=>({
    arm:arm?'B':'A',item:BANK.pairs[j][(j+arm+swap)%2]
 })))
}
function practice(exp){
 if(exp===1)return states.map((truth,i)=>({arm:i%2?'B':'A',truth,screen:i<2?'on':'off',view:views[i%3]}))
 return BANK.practice.map((item,i)=>({arm:i?'B':'A',item}))
}
function score(q,answer){
 if(!q.item)return {arm:q.arm,screen:q.screen,view:q.view,truth:q.truth,answer,correct:+(q.truth===answer)}
 const t=q.item,i='ABC'.indexOf(answer),o=t.outcomes[i],best=Math.min(...t.outcomes.map(x=>x.extra))
 return {arm:q.arm,event:t.id,map:t.map+1,difficulty:t.difficulty,result:t.result,
   ai:'ABC'[t.ai],ai_wrong:t.wrong,answer,correct:+(o.extra===best),
   extra:o.extra,regret:o.extra-best,max_wait:o.wait,adopted_wrong:t.wrong?+(t.ai===i):''}
}
function project(frame,view){
 return {...frame,mask:frame.mask.map((on,i)=>on&&(
   view==='whole'||view==='middle_eight'&&i>=8&&i<16||view==='middle_hidden'&&(i<8||i>=16)||
   view==='left_half'&&i<12||view==='right_half'&&i>=12)?1:0)}
}
globalThis.Design={states,views,latin,schedule,practice,score,project}
})()
