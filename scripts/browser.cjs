'use strict'
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path')
const {pathToFileURL}=require('node:url')
const root=path.resolve(__dirname,'..'),out=path.join(root,'output/playwright')
fs.mkdirSync(out,{recursive:true})
const need=(v,m)=>{if(!v)throw Error(m)}
async function probe(browser,width){
 const context=await browser.newContext({offline:true,viewport:{width,height:width===390?844:940},acceptDownloads:true})
 const page=await context.newPage(),errors=[],requests=[]
 page.setDefaultTimeout(10000)
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))requests.push(r.url())})
 page.on('requestfailed',r=>errors.push(r.url()))
 async function load(name){
  await page.goto(pathToFileURL(path.join(root,name)).href)
  if(errors.length)throw Error(errors.join('\n'))
 }
 async function shot(name){
  need(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow '+name)
  await page.screenshot({path:path.join(out,width+'-'+name+'.png'),fullPage:true})
 }
 await load('index.html')
 await page.locator('#play').click()
 await shot('preview')
 for(const button of await page.locator('#states button').all()){
  await button.click()
  for(const view of ['middle_hidden','middle_eight','whole','left_half','right_half']){
    await page.selectOption('#view',view)
    need(await page.evaluate(()=>scene.metrics().litCount===document.querySelectorAll('#strip .on').length),'3D LED mismatch')
  }
 }
 await page.uncheck('#show');await page.selectOption('#arm','A')
 // One unaccelerated trial exercises a live compositor, separate from the fast flow checks.
 await load('web/test.html')
 await page.fill('#slot','36');await page.check('#consent')
 await page.click('#start');await page.click('#continue')
 await page.waitForSelector('#answers:visible')
 await page.click('#answers button')
 const wall=await page.evaluate(()=>({exposure,frames,gap}))
 need(wall.exposure>=1000&&wall.frames>=1,'real clock')
 await page.clock.install({time:new Date('2026-01-01T00:00:00Z')})
 await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
 const counts=[]
 for(const exp of [1,2]){
   await load(exp===1?'web/test.html':'web/fleet.html')
   await shot('intro'+exp)
   const click=async sel=>page.locator(sel).first().dispatchEvent('click')
   need(await page.isDisabled('#start'),'consent')
   await page.fill('#slot',width===390?'2':'1')
   await page.locator('#consent').evaluate(e=>e.click())
   await click('#start')
   const n=exp===1?52:26
   for(let i=0;i<n;i++){
     need(await page.isVisible('#continue'),'gate '+i+': '+errors)
     await click('#continue')
     if(exp===1){
       await page.clock.fastForward(380)
       await page.clock.runFor(20)
       if(i===0)await shot('stimulus')
       if(i===4)await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
       if(i===5)await page.clock.runFor(1000)
       else await page.clock.fastForward(i===4?1250:1000)
       await page.clock.runFor(36)
       need(await page.isVisible('#answers'),'mask '+i)
       if(i===0)await shot('answers')
     }else{
       await page.clock.runFor(40)
       if(i===2||i===14)await shot('fleet'+i)
       need(await page.locator('.option button:enabled').count()===3,'buttons')
     }
     await page.clock.fastForward(500)
     await click(exp===1?'#answers button':'.option button')
   }
   const pending=page.waitForEvent('download')
   await click('#download')
   const file=await pending,target=path.join(out,file.suggestedFilename())
   await file.saveAs(target)
   const lines=fs.readFileSync(target,'utf8').trim().split(/\r?\n/)
   counts.push(lines.length-1)
   need(lines.length===(exp===1?49:25),'practice leakage')
   if(exp===1)need(lines[1].split(',').slice(-4,-2).join()==='1,1','blur and overrun missing')
   page.once('dialog',d=>d.accept())
   await Promise.all([page.waitForEvent('load'),click('#quit')])
   need(await page.isDisabled('#start'),'reset')
 }
 await context.close()
 need(!errors.length&&!requests.length,JSON.stringify({errors,requests}))
 return {width,errors,requests,counts,wall}
}
;(async()=>{
 const edge=path.join(process.env['ProgramFiles(x86)']||process.env.ProgramFiles||'', 'Microsoft','Edge','Application','msedge.exe')
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||(fs.existsSync(edge)?edge:undefined),headless:true,args:['--enable-unsafe-swiftshader']})
 try{
   const runs=[]
   for(const width of [1440,390])runs.push(await probe(browser,width))
   const report={browser:browser.version(),offline:true,accelerated_clock:true,runs}
   fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report))
   console.log(report)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
