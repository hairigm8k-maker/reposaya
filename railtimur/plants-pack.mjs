// Rebuild with node plants-pack.mjs <project root>. Never publish the source scenes.
import fs from 'node:fs'
import path from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {Matrix4,Vector3,Box3} from 'three'
import sharp from 'sharp'
const base=path.resolve(process.argv[2]||'../..')
const read=f=>fs.readFileSync(f)
const write=(f,b)=>fs.writeFileSync(f,b)
const pad=n=>(n+3)&~3
function unpack(b){
 const end=20+b.readUInt32LE(12)
 const doc=JSON.parse(b.toString('utf8',20,end)),bin=b.subarray(end+8)
 function values(id){
   const a=doc.accessors[id],view=doc.bufferViews[a.bufferView]
   const Type=({5126:Float32Array,5125:Uint32Array,5123:Uint16Array,5121:Uint8Array})[a.componentType]
   const size=({VEC3:3,VEC4:4,VEC2:2,SCALAR:1})[a.type]
   if(view.byteStride&&view.byteStride!==Type.BYTES_PER_ELEMENT*size)throw Error('Interleaved storage')
   return new Type(bin.buffer,bin.byteOffset+(view.byteOffset||0)+(a.byteOffset||0),size*a.count)
 }
 return {doc,bin,values}
}
function glb(doc,pieces){
 const data=Buffer.concat(pieces),size=pad(data.length)
 doc.buffers=[{byteLength:size}]
 const s=Buffer.from(JSON.stringify(doc)),len=pad(s.length)
 const head=Buffer.alloc(20),block=Buffer.alloc(8)
 ;[0x46546c67,2,28+len+size,len,0x4e4f534a].forEach((n,i)=>head.writeUInt32LE(n,i*4))
 block.writeUInt32LE(size)
 block.writeUInt32LE(0x004e4942,4)
 return gzipSync(Buffer.concat([head,s,Buffer.alloc(len-s.length,32),block,data,Buffer.alloc(size-data.length)]))
}
// Preserve OSM roads/buildings and planting coordinates only. Remove prior tree geometry,
// materials, and instance transforms, even in forest-only tiles.
function stripForest(i){
 const file='assets/land/c'+i+'.bin'
 const {doc,bin,values}=unpack(gunzipSync(read(file)))
 const trees=doc.nodes.find(n=>/TreeCover/.test(n.name))
 if(!trees)return
 const attr=trees.extensions.EXT_mesh_gpu_instancing.attributes
 const coords=Array.from(values(attr.TRANSLATION),v=>Math.round(v*100))
 const scene={name:'Context'+i,nodes:[],extras:{positionsCm:coords}}
 const next={asset:doc.asset,scene:0,scenes:[scene],nodes:[],meshes:[],accessors:[],bufferViews:[],materials:[]}
 const buffers=[]
 let offset=0
 function copy(id){
   const a=doc.accessors[id],v=doc.bufferViews[a.bufferView]
   const b=bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)
   buffers.push(b,Buffer.alloc(pad(b.length)-b.length))
   const idx=next.bufferViews.push({...v,byteOffset:offset})-1
   offset+=pad(b.length)
   return next.accessors.push({...a,bufferView:idx})-1
 }
 for(const n of doc.nodes){
   if(n===trees)continue
   const m=doc.meshes[n.mesh]
   const primitives=m.primitives.map(p=>({...p,indices:copy(p.indices),material:next.materials.push(doc.materials[p.material])-1,attributes:Object.fromEntries(Object.entries(p.attributes).map(([k,id])=>[k,copy(id)]))}))
   scene.nodes.push(next.nodes.length)
   next.nodes.push({...n,mesh:next.meshes.push({...m,primitives})-1})
 }
 if(!next.meshes.length){
   scene.nodes.push(0)
   next.nodes.push({name:'Forest'})
   for(const k of ['meshes','materials','accessors','bufferViews'])delete next[k]
   buffers.push(Buffer.alloc(4))
 }
 write(file,glb(next,buffers))
}
if(!process.argv.includes('--models-only')){
 const route=JSON.parse(read('assets/route.json'))
 for(let i=0;i<route.chunks.length;i++)stripForest(i)
 route.stations[0].layers=route.stations[0].layers.filter(k=>!k.endsWith('-Planting'))
 route.bridges=JSON.parse(read(path.join(base,'ECRL_MALAYSIA_523KM_AAA_WORLD/06_BRIDGES_AND_TUNNELS/Structures.json'))).runs.filter(x=>x.type==='bridge').map(x=>[x.start_m,x.end_m])
 write('assets/route.json',JSON.stringify(route))
}
const output={asset:{version:'2.0'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],textures:[],images:[]}
let offset=0
const chunks=[]
function add(array,type,range={}){
 const b=Buffer.from(array.buffer,array.byteOffset,array.byteLength)
 chunks.push(b,Buffer.alloc(pad(b.length)-b.length))
 const view=output.bufferViews.push({buffer:0,byteOffset:offset,byteLength:b.length})-1
 offset+=pad(b.length)
 return output.accessors.push({bufferView:view,type,count:array.length/(type==='SCALAR'?1:+type.at(-1)),componentType:type==='SCALAR'?5125:5126,...range})-1
}
const sources=[]
for(const source of ['tree','pokoktepi','realistic_grass']){
 const {doc,values,bin}=unpack(read(path.join(base,source+'.glb')))
 sources.push(doc.asset.extras)
 const materials=new Map()
 for(const [i,m] of doc.materials.entries()){
   if(source==='pokoktepi'&&!['Bark','Leaves','Grass_C'].includes(m.name))continue
   const item=m.pbrMetallicRoughness?.baseColorTexture
   if(!item)continue
   const img=doc.images[doc.textures[item.index].source]
   const v=doc.bufferViews[img.bufferView]
   const bytes=bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)
   const name='textures/foliage-'+m.name+'.webp'
   const cutout=!!m.alphaMode
   const size=cutout?768:512
   await sharp(bytes).resize(size,size,{fit:'inside',withoutEnlargement:true}).webp({quality:87,alphaQuality:92}).toFile('assets/'+name)
   const sourceId=output.images.push({uri:name,mimeType:'image/webp'})-1
   const index=output.textures.push({source:sourceId})-1
   materials.set(i,output.materials.push({name:m.name,pbrMetallicRoughness:{baseColorTexture:{index},metallicFactor:0,roughnessFactor:1},...(cutout?{alphaMode:'MASK',alphaCutoff:.37,doubleSided:true}:{})})-1)
 }
 const matrices=[]
 function walk(i,parent){
   const n=doc.nodes[i]
   const m=parent.clone().multiply(n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4())
   if(n.translation||n.rotation||n.scale)throw Error(n.name)
   matrices[i]=m
   for(const c of n.children||[])walk(c,m)
 }
 walk(0,new Matrix4())
 function species(id,name,kind){
   const bb=new Box3(),records=[]
   function part(i){
     const n=doc.nodes[i]
     if(n.mesh!=null){
       const p=doc.meshes[n.mesh].primitives[0]
       const xyz=values(p.attributes.POSITION),uv=values(p.attributes.TEXCOORD_0),normals=values(p.attributes.NORMAL),ids=values(p.indices)
       const v=new Vector3(),positions=[],normal=[],tex=[],indices=[],map=new Map(),colors=[]
       const rgb=p.attributes.COLOR_0==null?null:values(p.attributes.COLOR_0)
       // The original grass field spans 90 m. Use a small rooted patch of intact blade cards.
       const selected=kind==='grass'?[]:ids
       if(kind==='grass'){
         for(let k=0;k<ids.length;k+=3){
           v.fromArray(xyz,ids[k]*3).applyMatrix4(matrices[i])
           if(Math.abs(v.x-38)<3.6&&Math.abs(v.z+42)<3.6)selected.push(ids[k],ids[k+1],ids[k+2])
         }
       }
       for(const idx of selected){
         if(!map.has(idx)){
           map.set(idx,map.size)
           v.fromArray(xyz,idx*3).applyMatrix4(matrices[i])
           bb.expandByPoint(v)
           positions.push(...v.toArray())
           v.fromArray(normals,idx*3).transformDirection(matrices[i])
           normal.push(...v.toArray())
           tex.push(uv[idx*2],uv[idx*2+1])
           if(rgb)colors.push(rgb[idx*4]*.82,rgb[idx*4+1],rgb[idx*4+2]*.72)
         }
         indices.push(map.get(idx))
       }
       records.push({positions,normal,tex,indices,colors,material:materials.get(p.material)})
     }
     for(const child of n.children||[])part(child)
   }
   part(id)
   const center=bb.getCenter(new Vector3())
   center.y=bb.min.y
   const scale=kind==='grass'?.085:kind==='tuft'?.48:1
   const primitives=records.map(({positions,normal,tex,indices,colors,material})=>{
     const box=new Box3()
     for(let j=0;j<positions.length;j+=3){
       const v=new Vector3().fromArray(positions,j).sub(center).multiplyScalar(scale)
       v.toArray(positions,j)
       box.expandByPoint(v)
     }
     if(!positions.length||material==null)throw Error(name)
     const attributes={POSITION:add(new Float32Array(positions),'VEC3',{min:box.min.toArray(),max:box.max.toArray()}),NORMAL:add(new Float32Array(normal),'VEC3'),TEXCOORD_0:add(new Float32Array(tex),'VEC2')}
     if(colors.length)attributes.COLOR_0=add(new Float32Array(colors),'VEC3')
     return {material,attributes,indices:add(new Uint32Array(indices),'SCALAR')}
   })
   const size=bb.getSize(new Vector3()).multiplyScalar(scale).toArray()
   output.scenes[0].nodes.push(output.nodes.length)
   output.nodes.push({name,mesh:output.meshes.push({primitives})-1,extras:{kind,size}})
   console.log(name,size.map(n=>n.toFixed(1)).join('x'))
 }
 if(source==='tree'){
   const summer=doc.nodes.find(n=>n.name==='Summer_82')
   for(const i of summer.children)species(i,doc.nodes[i].name.split(' (')[0],'tree')
 }else if(source==='pokoktepi'){
   for(const [i,key] of ['Bark.001_2669','Bark_2671','Grass_B_Low_Small_1','Grass_B_Low_Dense_2'].entries())species(doc.nodes.findIndex(n=>n.name===key),'Verge_'+i,i<2?'road':'tuft')
 }else species(doc.nodes.findIndex(n=>n.mesh===4),'Meadow','grass')
}
write('assets/grove.bin',glb(output,chunks))
write('assets/plants.txt',sources.map(t=>[t.title,t.author,t.license,t.source].join('\n')).join('\n\n')+'\n\nAdapted for Railtimur. Summer foliage, roadside tree and tuft variants, ground texture and grass cards have been extracted, scaled, converted, recoloured and instanced.\n')
