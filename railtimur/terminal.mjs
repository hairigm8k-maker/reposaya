// Split the Kota Bharu end walls around the through track in station coordinates.
// The exterior has a -90 degree parent yaw and origin (-8.16,-9,4.05).
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
const file='assets/station/ST16-Exterior.bin'
const old=gunzipSync(readFileSync(file))
const at=20+old.readUInt32LE(12)
const doc=JSON.parse(old.toString('utf8',20,at))
const bin=old.subarray(at+8)
const pieces=[bin]
let offset=bin.length
const widths={VEC2:2,VEC3:3,VEC4:4,SCALAR:1}
function values(k){
 const a=doc.accessors[k],v=doc.bufferViews[a.bufferView]
 const Type={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType]
 return new Type(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*widths[a.type])
}
function update(k,items){
 const a=doc.accessors[k],data=a.type==='SCALAR'?new Uint32Array(items):new Float32Array(items)
 pieces.push(Buffer.from(data.buffer))
 a.bufferView=doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.byteLength})-1
 a.byteOffset=0
 a.count=items.length/widths[a.type]
 if(a.type==='SCALAR'){a.componentType=5125;delete a.min;delete a.max}
 offset+=data.byteLength
}
function split(poly,dist){
 const outside=[],inside=[]
 for(let i=0;i<poly.length;i++){
   const v=poly[i],w=poly[(i+1)%poly.length],a=dist(v),b=dist(w)
   ;(a>=0?inside:outside).push(v)
   if((a>=0)!==(b>=0)){
     const x=v.map((value,k)=>value+a/(a-b)*(w[k]-value))
     inside.push(x);outside.push(x)
   }
 }
 return {outside,inside}
}
if(!doc.asset.extras?.trackOpening){
 for(const p of doc.meshes.flatMap(m=>m.primitives)){
   const keys=Object.values(p.attributes)
   const ids=values(p.indices),attrs=keys.map(k=>Array.from(values(k))),dims=keys.map(k=>widths[doc.accessors[k].type])
   const output=[]
   function vertex(i){
     const v=attrs.flatMap((a,k)=>a.slice(i*dims[k],i*dims[k]+dims[k]))
     v.original=i
     return v
   }
   function write(poly){
     if(poly.length<3)return
     const idx=poly.map(v=>{
       if(v.original!=null)return v.original
       v.original=attrs[0].length/3
       let j=0
       for(let k=0;k<attrs.length;k++){attrs[k].push(...v.slice(j,j+dims[k]));j+=dims[k]}
       return v.original
     })
     for(let k=1;k+1<idx.length;k++)output.push(idx[0],idx[k],idx[k+1])
   }
   const planes=[v=>v[2]+12.15,v=>-4.17-v[2],v=>v[1]-8.2,v=>15.7-v[1]]
   let changed=false
   for(let i=0;i<ids.length;i+=3){
     let tri=[vertex(ids[i]),vertex(ids[i+1]),vertex(ids[i+2])]
     if(planes.some(fn=>tri.every(v=>fn(v)<0))){write(tri);continue}
     changed=true
     for(const plane of planes){
       const {outside,inside}=split(tri,plane)
       write(outside)
       tri=inside
       if(!tri.length)break
     }
   }
   if(changed){
     if(!output.length)throw Error('Removed entire mesh')
     keys.forEach((k,i)=>update(k,attrs[i]))
     update(p.indices,output)
   }
 }
 doc.asset.extras={...doc.asset.extras,trackOpening:true}
 doc.buffers[0].byteLength=offset
 const data=Buffer.from(JSON.stringify(doc)),len=(data.length+3)&~3
 const head=Buffer.from(old.subarray(0,20)),block=Buffer.from(old.subarray(at,at+8))
 head.writeUInt32LE(28+len+offset,8)
 head.writeUInt32LE(len,12)
 block.writeUInt32LE(offset)
 writeFileSync(file,gzipSync(Buffer.concat([head,data,Buffer.alloc(len-data.length,32),block,...pieces])))
}
