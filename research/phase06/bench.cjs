// Synthetic search kernel, not the product engine. Run one size per process.
const assert = require('node:assert/strict')
const n = Number(process.argv[2])
assert([6,10,16,24].includes(n))
const trials = 100
function fixture(seed) {
  const rand = m => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)>>>8)%m
  const stops = Array.from({length:n},(_,i)=>{
    const open=i ? rand(200) : 0
    return {x:rand(31),y:rand(31),duration:20+rand(41),fee:20+rand(131),
      reward:1+rand(10),open,close:i ? open+80+rand(180) : 400}
  })
  const home={x:15,y:15}
  const travel = (a,b)=>5+Math.abs(a.x-b.x)+Math.abs(a.y-b.y)
  // Independent ordered replay. First stop ID 0 is mandatory.
  function audit(path) {
    let t=0,cost=0,score=0,prev=home
    if(!path.includes(0)||new Set(path).size!==path.length) return -1
    for(const id of path) {
      const s=stops[id]
      t=Math.max(t+travel(prev,s),s.open)+s.duration
      if(t>s.close)return -1
      cost+=s.fee; score+=s.reward; prev=s
    }
    return cost<=500 && t+travel(prev,home)<=420 ? score : -1
  }
  function solve(method) {
    let best=-1,route=[],nodes=0,cut=false
    const path=[], memo=new Map()
    function dfs(mask,last,t,cost,score) {
      if(method==='bounded' && ++nodes>12000){cut=true;return}
      if(method==='dp'){
        const key=mask*n+last
        if(memo.get(key)<=t)return
        memo.set(key,t)
      }
      if(mask&1 && score>best){best=score;route=path.slice()}
      const next=[]
      for(let i=0;i<n;i++){
        if(mask&(1<<i))continue
        const s=stops[i], end=Math.max(t+travel(stops[last]??home,s),s.open)+s.duration
        if(cost+s.fee>500||end>s.close||end+travel(s,home)>420)continue
        next.push({i,end,priority:s.reward/(end-t)+(i===0?100:0)})
      }
      if(method==='bounded'||method==='greedy') next.sort((a,b)=>b.priority-a.priority)
      for(const {i,end} of next){
        path.push(i)
        dfs(mask|(1<<i),i,end,cost+stops[i].fee,score+stops[i].reward)
        path.pop()
        if(cut||method==='greedy')break
      }
    }
    dfs(0,-1,0,0,0)
    return {best,route,cut}
  }
  function brute(){
    let best=-1
    function walk(ids,remaining){
      best=Math.max(best,audit(ids))
      for(const i of remaining)walk([...ids,i],remaining.filter(x=>x!==i))
    }
    walk([],stops.map((_,i)=>i))
    return best
  }
  return {solve,audit,brute}
}
const data=Array.from({length:trials},(_,i)=>fixture(i+1))
const ref=n===6?data.map(x=>x.brute()):[]
let greedy,bounded
for(const m of ['greedy','bounded',...(n<=10?['dfs','dp']:[])]){
  const times=[],scores=[],checks=[]
  let cuts=0
  for(let j=-10;j<trials;j++){
    const x=data[(j+trials)%trials]
    const start=performance.now(),r=x.solve(m),end=performance.now()
    const v=x.audit(r.route)
    const done=performance.now()
    assert(v>0 && v===r.best)
    if(j<0)continue
    if(n===6||m==='dp')assert(v<=ref[j])
    if(m==='dfs'&&n===10)ref.push(v)
    if(m==='dp'||m==='dfs')assert.equal(v,ref[j])
    times.push(end-start);checks.push(done-end);scores.push(v);cuts+=Number(r.cut)
  }
  if(m==='greedy')greedy=scores
  if(m==='bounded')bounded=scores
  if(m==='dfs')assert.deepEqual(scores,bounded)
  const p95=a=>a.sort((a,b)=>a-b)[94].toFixed(5)
  console.log(n,m,'solve/audit p95 ms',p95(times),p95(checks),'total',scores.reduce((a,b)=>a+b),'cuts',cuts,'worse than greedy',scores.filter((v,j)=>v<greedy[j]).length)
}
console.log('peak RSS MiB',process.resourceUsage().maxRSS/1024)
