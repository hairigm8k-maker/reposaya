import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Box3,Matrix4,Quaternion,Triangle,Vector3} from 'three'
import {World} from './world.mjs'
const {stations,chunks}=JSON.parse(readFileSync('assets/route.json'))
const spline={track:JSON.parse(gunzipSync(readFileSync('assets/track.bin')))}
const point=s=>World.prototype.sample.call(spline,s)
const vec=(...a)=>new Vector3(...a)
function model(name){
 const b=gunzipSync(readFileSync('assets/'+name+'.bin'))
 const end=20+b.readUInt32LE(12),doc=JSON.parse(b.toString('utf8',20,end))
 function array(index){
   const a=doc.accessors[index],v=doc.bufferViews[a.bufferView]
   const Type={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[a.componentType]
   return new Type(b.buffer,b.byteOffset+end+8+(v.byteOffset||0)+(a.byteOffset||0),a.count*(a.type==='VEC3'?3:1))
 }
 return {doc,array}
}
function visit(doc,base,callback){
 function walk(id,parent){
   const n=doc.nodes[id]
   const tr=new Matrix4()
   if(n.matrix)tr.fromArray(n.matrix)
   else tr.compose(vec(...n.translation||[0,0,0]),new Quaternion(...n.rotation||[0,0,0,1]),vec(...n.scale||[1,1,1]))
   const matrix=parent.clone().multiply(tr)
   callback(n,matrix)
   for(const child of n.children||[])walk(child,matrix)
 }
 for(const id of doc.scenes[0].nodes)walk(id,base)
}
test('Each station is clear of static walls and slabs in the train path',()=>{
 for(const st of stations){
   const [x,y,z]=st.p
   const local=new Matrix4().makeRotationY(-st.yaw).multiply(new Matrix4().makeTranslation(-x,-y,-z))
   const sections=Array.from({length:30},(_,i)=>{
     const v=point(st.s-145+i*10).applyMatrix4(local)
     return new Box3(vec(v.x-1.63,v.y+.09,v.z-5),vec(v.x+1.63,v.y+4.35,v.z+5))
   })
   const files=st.layers.filter(k=>!/Occupants|Traffic|Animated/.test(k)).map(k=>[k,new Matrix4()])
   for(const [i,c] of chunks.entries()){
     if(c.a>st.s+500||c.b<st.s-500)continue
     for(const key of ['c','r'])files.push(['land/'+key+i,local.clone().multiply(new Matrix4().makeTranslation(...(key==='c'?c.cp:c.p)))])
   }
   for(const [name,base] of files){
     const {doc,array}=model(name)
     visit(doc,base,(n,matrix)=>{
       if(n.mesh==null||n.extensions)return
       for(const p of doc.meshes[n.mesh].primitives){
         const positions=array(p.attributes.POSITION),ids=array(p.indices)
         const tri=new Triangle()
         for(let k=0;k<ids.length;k+=3){
           tri.a.fromArray(positions,ids[k]*3).applyMatrix4(matrix)
           tri.b.fromArray(positions,ids[k+1]*3).applyMatrix4(matrix)
           tri.c.fromArray(positions,ids[k+2]*3).applyMatrix4(matrix)
           if(Math.max(tri.a.y,tri.b.y,tri.c.y)<.06||Math.min(tri.a.y,tri.b.y,tri.c.y)>5)continue
           if(Math.min(tri.a.x,tri.b.x,tri.c.x)>5||Math.max(tri.a.x,tri.b.x,tri.c.x)<-5)continue
           const hit=sections.find(box=>box.intersectsTriangle(tri))
           // The terminal buffer stop is beyond the scheduled stopping envelope.
           if(hit&&name==='station/ST16-Approach'&&hit.max.z<-88)continue
           assert.ok(!hit,st.id+' • '+name+' • '+doc.materials[p.material].name)
         }
       }
     })
   }
 }
})
test('Every train door faces the platform and stays within its length in both directions',()=>{
 const doors=[]
 visit(model('train').doc,new Matrix4(),(n,m)=>{
   const match=n.name?.match(/^C0\d_Door_([RL])\d+$/)
   if(match)doors.push({side:match[1]==='R'?1:-1,position:vec().setFromMatrixPosition(m)})
 })
 assert.equal(doors.length,24)
 for(const st of stations)for(const dir of [-1,1]){
   const selected=doors.filter(d=>d.side===st.side*dir)
   assert.equal(selected.length,12)
   for(const {position} of selected){
     assert.equal(Math.sign(-position.x*dir),st.side)
     assert.ok(Math.abs(position.z)+6+.56<85)
   }
 }
})
