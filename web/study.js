'use strict'
const $=id=>document.getElementById(id),exp=Number(document.body.dataset.exp)
const id=i=>'R'+String(i+1).padStart(3,'0')
const names={request:'等你确认',yield:'正在让行',blocked:'前车占位',ready:'准备前行',unsure:'无法判断'}
const D=Design,practice=D.practice(exp)
let slot,plan,q,scene,phase='intro',index=0,rows=[],active=false,lost=false,shown,exposure,frames,gap,previous,raf
const clock=()=>performance.now()
function eligible(){
 $('start').disabled=!$('consent').checked||!$('slot').validity.valid
}
$('consent').onchange=$('slot').oninput=eligible
$('start').onclick=()=>{
 if(phase!=='intro'||!$('consent').checked||!$('slot').validity.valid)return
 slot=Number($('slot').value)
 plan=[...practice,...D.schedule(exp,slot)]
 if(exp===1){
  $('run').hidden=$('stage').hidden=false
  try{
   scene=buildScene($('robot'))
   scene.apply(FOLD.isolated('request','B',0),{camera:'study',mask:true})
   $('robot').addEventListener('webglcontextlost',()=>{active=false;cancelAnimationFrame(raf);$('stage').hidden=true;$('count').textContent='画面中断，请退出后联系研究员。'})
  }catch{
   $('run').hidden=true
   $('notice').textContent='无法启动三维画面。请使用支持 WebGL 2 的设备。'
   return
  }
 }
 $('intro').hidden=true
 $('run').hidden=$('quit').hidden=false
 gate('')
}
function gate(feedback){
 phase='gate';active=false
 $('stage').hidden=true;$('gate').hidden=false
 const pre=index<practice.length
 $('count').textContent=pre?'练习题':'正式任务'
 $('progress').textContent=pre?(index+1)+' / '+practice.length:(rows.length+1)+' / '+(plan.length-practice.length)
 $('prompt').textContent=index===practice.length?'练习结束，接下来不再提示答案。':pre?'先熟悉作答方式':'准备好后继续'
 $('feedback').textContent=feedback
 $('continue').textContent=pre?'开始练习题':'显示题目'
 window.scrollTo(0,0)
}
function mark(){if(active)lost=true}
window.addEventListener('blur',mark)
document.addEventListener('visibilitychange',()=>{if(document.hidden)mark()})
$('continue').onclick=()=>{
 if(phase!=='gate')return
 q=plan[index];phase='prepare';active=true;lost=document.hidden||!document.hasFocus()
 frames=gap=exposure=0
 $('gate').hidden=true;$('stage').hidden=false
 if(exp===1){
   $('answers').hidden=true;$('cover').hidden=false;$('cover').textContent='+'
   scene.resize()
   const start=clock()
   function tick(){
     const now=clock()
     if(phase==='prepare'){
       if(now-start<350){raf=requestAnimationFrame(tick);return}
       phase='exposing';shown=previous=now;$('cover').hidden=true
     }
     const t=now-shown
     gap=Math.max(gap,now-previous);previous=now
     if(t>=1000){
       $('cover').textContent='小车处于哪种状态？';$('cover').hidden=false
       phase='mask'
       raf=requestAnimationFrame(()=>{exposure=clock()-shown;$('answers').hidden=false;ready()})
       return
     }
     scene.apply(D.project(FOLD.isolated(q.truth,q.arm,t),q.view),{camera:'study',mask:q.screen==='off'})
     frames++;raf=requestAnimationFrame(tick)
   }
   raf=requestAnimationFrame(tick)
 }else{
   fleet(q)
   raf=requestAnimationFrame(()=>{ready();for(const btn of $('options').querySelectorAll('button'))btn.disabled=false})
 }
}
function ready(){phase='respond';shown=clock()}
function answer(value){
 if(phase!=='respond')return
 const rt=Math.round(clock()-shown)
 phase='done';active=false
 const score=D.score(q,value)
 let feedback=''
 if(index<practice.length){
   feedback=exp===1?'刚才是「'+names[q.truth]+'」。':'本题最低代价为 '+Math.min(...q.item.outcomes.map(o=>o.extra))+' 车拍，你的选择为 '+score.extra+' 车拍。'
 }else{
   rows.push({schema:'fs1',consent:1,source:navigator.webdriver?'automation':'session',participant:'P'+String(slot).padStart(2,'0'),exp,trial:rows.length+1,...score,
    rt_ms:rt,exposure_ms:Math.round(exposure),frames,max_gap_ms:Math.ceil(gap),blur:+lost,
    overrun:+(exp===1&&Math.round(exposure)>1100),low_fps:+(exp===1&&(frames<20||Math.ceil(gap)>100)),
    timeout:+(rt>(exp===1?15000:60000))})
 }
 index++
 if(index<plan.length)gate(feedback)
 else{$('run').hidden=true;$('end').hidden=false;window.scrollTo(0,0)}
}
if(exp===1){
 for(const [key,name] of Object.entries(names)){
  const b=document.createElement('button');b.textContent=name;b.onclick=()=>answer(key);$('answers').append(b)
 }
}
function map(panel){
 const {grid,nodes,edges}=panel
 const pos=new Map(nodes.map(([i,x,y])=>[i,[x+.5,y+.5]]))
 const width=grid[0].length,height=grid.length
 let svg='<svg role="img" aria-label="局部等待链" viewBox="0 0 '+width+' '+height+'">'
 grid.forEach((r,y)=>[...r].forEach((c,x)=>{
   svg+='<rect x="'+x+'" y="'+y+'" width=".98" height=".98" fill="'+(c==='.'?'#e2ebe6':'#50676a')+'"/>'
 }))
 for(const [a,b] of edges){
   const [x,y]=pos.get(a),[u,v]=pos.get(b),angle=Math.atan2(v-y,u-x)*180/Math.PI
   svg+='<path stroke="#b34212" stroke-width=".14" d="M'+x+' '+y+'L'+u+' '+v+'"/>'
   svg+='<path fill="#b34212" transform="translate('+u+' '+v+') rotate('+angle+')" d="M-.43 0L-.67 -.2V.2Z"/>'
 }
 nodes.forEach(([i,x,y],k)=>{
   svg+='<circle cx="'+(x+.5)+'" cy="'+(y+.5)+'" r=".407" fill="'+(k?'#a33e18':'#005b53')+'"/><text x="'+(x+.5)+'" y="'+(y+.625)+'" text-anchor="middle" font-weight="700" font-size=".36" fill="white">'+(i+1)+'</text>'
 })
 return svg+'</svg>'
}
function fleet({item,arm}){
 $('hint').textContent='AI 建议先帮 '+id(item.robots[item.ai])+' · 预演 16 拍'
 $('options').replaceChildren()
 item.panels.forEach((p,i)=>{
   const box=document.createElement('div');box.className='option'
   const name=id(item.robots[i])
   const edges=p.edges.map(([a,b])=>id(a)+' → '+id(b)).join('<br>')||'无人受阻'
   box.innerHTML='<div><h2>'+name+'</h2><p>第 '+(12+i*2)+' 拍求助<br>牵连 '+p.edges.length+' 台</p></div>'+
    (arm==='B'?'<div class="figure">'+map(p)+'<div class="chain">'+edges+'</div></div>':'<div class="links"><div>'+edges+'</div></div>')
   const b=document.createElement('button')
   b.textContent='选 '+name;b.disabled=true;b.onclick=()=>answer('ABC'[i])
   box.append(b);$('options').append(box)
 })
}
$('download').onclick=()=>{
 if(!rows.length||index!==plan.length)return
 const csv=[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(r=>r.join(',')).join('\r\n')
 const url=URL.createObjectURL(new Blob(['\ufeff'+csv+'\r\n'],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='FS'+exp+'_'+rows[0].participant+'.csv';a.click()
 setTimeout(()=>URL.revokeObjectURL(url),3000)
 $('saved').textContent='已请求下载 '+rows.length+' 条记录。请核对文件，再退出清空。'
}
$('quit').onclick=()=>{
 mark()
 if(confirm('退出并清空本页所有记录？已下载的文件不受影响。')){
  cancelAnimationFrame(raf);active=false;rows=[];phase='exit';$('consent').checked=false;$('slot').value='';location.reload()
 }
}
