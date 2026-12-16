'use strict'
const $=id=>document.getElementById(id)
const scene=buildScene($('robot'))
let state='request',ms=0,prev=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
const words=['两侧灯点向内靠拢，单片抬起，等待确认工单。','灯点向两端散开，两片放低，为其他请求让行。','三组灯点停在原位，两片直立，前方位置仍被占用。','三组灯点依次向车头推进，翻片指示前行方向。']
for(const s of Design.states){
 const button=document.createElement('button')
 button.textContent=FOLD.STATES[s].cn
 button.onclick=()=>{state=s;ms=0;update()}
 $('states').append(button)
}
for(let i=0;i<24;i++)$('strip').append(document.createElement('i'))
function update(){
 const arm=$('arm').value
 const f=Design.project(FOLD.isolated(state,arm,ms),$('view').value)
 scene.apply(f,{camera:'study',mask:!$('show').checked})
 Array.from($('strip').children).forEach((e,i)=>e.className=f.mask[i]?'on':'')
 Array.from($('states').children).forEach((e,i)=>e.setAttribute('aria-pressed',String(Design.states[i]===state)))
 $('meaning').textContent=arm==='B'?words[Design.states.indexOf(state)]:'保持对应动态灯带的终点图案，两片翻片固定。'
 $('phase').value=ms
 $('time').textContent=Math.floor(ms)+' ms'
 $('play').textContent=playing?'暂停':'播放'
}
function loop(t){
 if(playing&&prev){ms=(ms+t-prev)%1500;update()}
 prev=t;requestAnimationFrame(loop)
}
$('play').onclick=()=>{playing=!playing;update()}
$('phase').oninput=e=>{playing=false;ms=Number(e.target.value);update()}
for(const id of ['show','view','arm'])$(id).onchange=update
update();requestAnimationFrame(loop)
