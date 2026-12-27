import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createRun,door,tick,setPower,emergency,retry,skipApproach} from './sim.mjs'
const {stations,chunks,terrain,landmarks}=JSON.parse(fs.readFileSync('assets/route.json'))
const spline=JSON.parse(gunzipSync(fs.readFileSync('assets/track.bin')))
const setup=(from=0,to=15,weather='clear',mode='journey')=>createRun({from,to,weather,mode,hour:8},stations)
for(const [from,to,weather] of [[0,15,'clear'],[15,0,'rain']]){
 test('All 15 stops under driver assist in '+weather+' from '+from,()=>{
   const r=setup(from,to,weather)
   let i=0
   r.assist=true
   for(let n=0;n<600000;n++){
     if(r.phase==='boarding'&&r.open)door(r)
     while(i<spline.length-1&&spline[i][0]<r.s)i++
     while(i>0&&spline[i][0]>r.s)i--
     tick(r,stations,.05,spline[i][5]*r.dir)
     if(r.phase==='complete'||r.phase==='missed')break
   }
   assert.equal(r.phase,'complete','Stopped at '+r.s+' '+r.phase+' next '+r.next)
   assert.equal(r.stops,15)
   assert.equal(r.current,to)
 })
}
test('Door interlock, emergency and recovery',()=>{
 const r=setup()
 assert.equal(setPower(r,8),false)
 door(r)
 for(let i=0;i<40;i++)tick(r,stations,.05)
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
test('Route, scenery, layers and texture references',()=>{
 assert.equal(chunks.length,394)
 assert.equal(stations.length,16)
 assert.equal(terrain.length,609)
 const files=['train','car',...stations.flatMap(s=>[...s.layers,...s.cast.map(c=>'station/'+c.asset)]),...landmarks.map(x=>x.file)]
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
   for(const a of doc.accessors)if(a.bufferView!=null)assert.ok(doc.bufferViews[a.bufferView],f)
 }
})
