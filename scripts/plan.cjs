require('../web/bank.js')
require('../web/design.js')
const plans={}
for(const exp of [1,2]){
 const answers=exp===1?[...Design.states,'unsure']:['A','B','C']
 plans[exp]=Array.from({length:36},(_,i)=>Design.schedule(exp,i+1).map(q=>answers.map(a=>Design.score(q,a))))
}
// Store each set of possible scores once for the independent Python reader.
const rows=[],index=new Map()
function ref(options){
 const key=JSON.stringify(options)
 if(!index.has(key)){index.set(key,rows.length);rows.push(options)}
 return index.get(key)
}
for(const exp of [1,2])plans[exp]=plans[exp].map(seq=>seq.map(ref))
const data=JSON.stringify({plans,rows})+'\n'
if(process.argv.includes('--write'))require('node:fs').writeFileSync(require('node:path').join(__dirname,'../data/scoring.json'),data)
else process.stdout.write(data)
