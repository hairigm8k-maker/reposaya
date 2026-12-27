import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createRun,door,tick,setPower,emergency,retry,skipApproach,departureClip,tunnelExposure} from './sim.mjs'
const {stations,chunks,terrain,landmarks,tunnels}=JSON.parse(fs.readFileSync('assets/route.json'))
const spline=JSON.parse(gunzipSync(fs.readFileSync('assets/track.bin')))
const setup=(from=0,to=15,weather='clear',mode='journey')=>createRun({from,to,weather,mode,hour:8},stations)
for(const [from,to,weather] of [[0,15,'clear'],[15,0,'rain']]){
 test('All 15 stops under driver assist in '+weather+' from '+from,()=>{
   const r=setup(from,to,weather)
   let i=0,dwell=0
   const events=[]
   function emit(e){
     if(e==='warning')return
     events.push(e)
     if(e==='approach')assert.ok(r.v>0)
     if(e==='arrive'||e==='terminal'){
       assert.equal(r.side,stations[r.current].side*r.dir)
       assert.equal(r.v,0)
       assert.equal(r.open,true)
       assert.equal(r.dwell,120)
     }
     if(e==='ready'){
       assert.ok(Math.abs(dwell-120)<1e-6)
       assert.equal(r.doors,0);assert.equal(r.open,false)
       dwell=0
     }
   }
   for(let n=0;n<600000;n++){
     if(r.phase==='boarding')dwell+=.05
     while(i<spline.length-1&&spline[i][0]<r.s)i++
     while(i>0&&spline[i][0]>r.s)i--
     tick(r,stations,.05,spline[i][5]*r.dir,emit)
     if(r.phase==='complete'||r.phase==='missed')break
   }
   assert.equal(r.phase,'complete','Stopped at '+r.s+' '+r.phase+' next '+r.next)
   assert.equal(r.stops,15)
   assert.equal(r.current,to)
   assert.equal(r.doors,1)
   assert.deepEqual(events,[...Array(14).fill(['closing','ready','approach','arrive']).flat(),'closing','ready','approach','terminal','finish'])
   for(let j=0;j<2401;j++)tick(r,stations,.05)
   assert.equal(r.phase,'complete')
   assert.equal(r.v,0)
 })
}
test('Door interlock, emergency and recovery',()=>{
 const r=setup()
 assert.equal(setPower(r,8),false)
 assert.equal(door(r),false)
 for(let i=0;i<2400;i++)tick(r,stations,.05)
 assert.equal(setPower(r,8),true)
 for(let i=0;i<200;i++)tick(r,stations,.05)
 assert.ok(r.v>6)
 assert.equal(door(r),false)
 assert.ok(emergency(r))
 assert.equal(emergency(r),false)
 for(let i=0;i<200;i++)tick(r,stations,.05)
 assert.equal(r.v,0)
 assert.ok(emergency(r))
 assert.ok(skipApproach(r,stations))
 r.s=stations[1].s+7
 tick(r,stations,.05)
 assert.equal(r.phase,'missed')
 retry(r,stations)
 assert.equal(r.phase,'drive')
 assert.equal(r.s,stations[1].s-850)
})
test('A stop persists across reload and emergency hold without early traction',()=>{
 let r=setup(2,4,'mist','challenge')
 const log=[]
 const advance=n=>{for(let j=0;j<n*20;j++)tick(r,stations,.05,0,e=>log.push(e))}
 advance(70)
 assert.deepEqual(log,['closing'])
 assert.equal(door(r),true)
 advance(3)
 assert.equal(r.doors,0)
 assert.equal(r.v,0)
 assert.equal(setPower(r,8),false)
 assert.equal(door(r),true)
 emergency(r)
 advance(60)
 assert.equal(r.phase,'boarding')
 assert.ok(Math.abs(r.dwell-47)<.001)
 r=JSON.parse(JSON.stringify(r))
 emergency(r)
 advance(46)
 assert.equal(r.phase,'boarding')
 assert.equal(r.doors,0)
 advance(2)
 assert.deepEqual(log,['closing','ready'])
 assert.equal(r.phase,'drive')
 assert.ok(r.v>0)
})
test('Departure announcements are selected by origin, direction and service',()=>{
 assert.equal(departureClip(setup()),'welcome')
 assert.equal(departureClip(setup(6,11)),'kuantan')
 assert.equal(departureClip(setup(11,15)),'ganu')
 assert.equal(departureClip(setup(1,15)),'arrival')
 assert.equal(departureClip(setup(15,0)),'ride')
})
test('Tunnel exposure is continuous on entry and exit for both directions',()=>{
 assert.equal(tunnels.length,35)
 for(const [a,b] of tunnels){
   for(const p of [a,b]){
     for(let x=p-80;x<p+80;x+=.5){
       const k=tunnelExposure(x,tunnels)
       assert.ok(k>=0&&k<=1)
       assert.ok(Math.abs(k-tunnelExposure(x+.5,tunnels))<.013)
     }
   }
   if(b-a>=100)assert.equal(tunnelExposure((a+b)/2,tunnels),1)
 }
})
test('Route, scenery, layers and texture references',()=>{
 assert.equal(chunks.length,394)
 assert.equal(stations.length,16)
 assert.equal(terrain.length,609)
 const files=['train','car','grove',...stations.flatMap(s=>[...s.layers,...s.cast.map(c=>'station/'+c.asset)]),...landmarks.map(x=>x.file)]
 let positions=0
 chunks.forEach((c,i)=>{
   assert.equal(c.a,i?chunks[i-1].b:0)
   files.push('land/r'+i,'land/c'+i)
   if(c.roads)assert.ok(fs.existsSync('assets/land/roads'+i+'.json'))
 })
 terrain.forEach((_,i)=>files.push('tiles/t'+i))
 for(const f of new Set(files)){
   const bytes=gunzipSync(fs.readFileSync('assets/'+f+'.bin'))
   assert.equal(bytes.readUInt32LE(8),bytes.length,f)
   const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
   for(const x of doc.images||[])assert.ok(fs.existsSync('assets/'+x.uri),x.uri)
   for(const a of doc.accessors||[])if(a.bufferView!=null)assert.ok(doc.bufferViews[a.bufferView],f)
   if(f.startsWith('land/c')){
     assert.ok(!doc.nodes.some(n=>n.name?.includes('TreeCover')))
     assert.ok(!doc.materials?.some(m=>['stem','crown'].includes(m.name)))
     positions+=(doc.scenes[0].extras?.positionsCm?.length||0)/3
   }
   if(f==='grove'){
     assert.equal(doc.nodes.filter(n=>n.extras.kind==='tree').length,27)
     assert.equal(doc.nodes.filter(n=>n.extras.kind==='road').length,2)
     assert.ok(doc.nodes.some(n=>n.extras.kind==='grass'))
   }
 }
 assert.equal(positions,494087)
 assert.ok(!files.some(name=>name.includes('Planting')))
 for(const name of ['approach','interior','horn','platform','close','reminder','final','bell','ride','welcome'])assert.ok(fs.statSync('assets/audio/'+name+'.mp3').size>10000)
})
