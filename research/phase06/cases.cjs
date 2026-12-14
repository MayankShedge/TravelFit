// Synthetic four-stop repair: anchor times, optional drops and five caps.
// integer minute offsets; no reordering, fixed travel times.
const assert=require('node:assert/strict')
const original=[0,60,120,240],caps=[1200,1300,1500,1750,1800]
function audit(plan,leg,shared){
  if(plan[0]!==0||plan[3]!==240) return 'anchor'
  let last=0
  for(let i=1;i<4;i++)if(plan[i]!=null){
    if(plan[i]<plan[last]+40+(last===0&&i===1?leg:20))return 'time'
    last=i
  }
  if(shared===null)return 'unknown'
  if(caps.some(cap=>shared/5+650>cap))return 'cost'
  return 'pass'
}
function repair(leg,shared){
  let best=null,rank=Infinity
  for(const b of [null,60,80,100,120,140,160,180])
    for(const c of [null,60,80,100,120,140,160,180]){
      const p=[0,b,c,240]
      if(audit(p,leg,shared)!=='pass')continue
      const score=p.reduce((v,t,i)=>v+(t===null?1000:Math.abs(t-original[i])),0)
      if(score<rank){rank=score;best=p}
    }
  return best
}
assert.equal(audit(original,20,3000),'cost')
assert.equal(audit(original,20,null),'unknown')
assert.equal(repair(20,3000),null)
assert.deepEqual(repair(40,2500),[0,80,140,240])
assert.deepEqual(repair(120,2500),[0,null,120,240])
assert.equal(audit([0,60,120,260],20,2500),'anchor')
console.log('repair and group checks passed')
