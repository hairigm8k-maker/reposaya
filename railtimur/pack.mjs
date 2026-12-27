// Usage: npm run assets -- <folder containing the original world, train and AUDIO>
import {readFileSync as read, writeFileSync as write, mkdirSync, readdirSync, copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import path from 'node:path'
import sharp from 'sharp'
import {execFileSync} from 'node:child_process'
const root=path.resolve(process.argv[2] || '../..')
const base=path.join(root,'ECRL_MALAYSIA_523KM_AAA_WORLD')
const from=f=>path.join(base,f)
const json=f=>JSON.parse(read(from(f),'utf8'))
const data=f=>json('01_WORLD_DATA/'+f+'.json')
const dest='assets/'
for(const dir of ['textures','land','station','tiles','audio']) mkdirSync(dest+dir,{recursive:true})
const textures=new Map()
const pad=n=>(n+3)&~3
// Retain the glTF node hierarchy and animations. Share identical images across all tiles.
async function glb(filename,out) {
 const b=read(filename), end=20+b.readUInt32LE(12)
 const doc=JSON.parse(b.toString('utf8',20,end)), bin=b.subarray(end+8)
 const skip=new Set()
 for(const image of doc.images||[]) {
   const id=image.bufferView,v=doc.bufferViews[id]
   skip.add(id)
   const bytes=bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)
   const hash=createHash('sha256').update(bytes).digest('hex').slice(0,20)
   if(!textures.has(hash)) {
     const filename='textures/'+hash+'.webp'
     await sharp(bytes).resize(1536,1536,{fit:'inside',withoutEnlargement:true}).webp({quality:90}).toFile(dest+filename)
     textures.set(hash,filename)
   }
   delete image.bufferView
   image.uri=textures.get(hash)
   image.mimeType='image/webp'
 }
 const chunks=[],remap=[]
 let size=0
 doc.bufferViews=doc.bufferViews.filter((v,i)=>{
   if(skip.has(i))return false
   const start=v.byteOffset||0
   remap[i]=chunks.length/2
   chunks.push(bin.subarray(start,start+v.byteLength),Buffer.alloc(pad(v.byteLength)-v.byteLength))
   v.byteOffset=size
   size+=pad(v.byteLength)
   return true
 })
 for(const a of doc.accessors) {
   if(a.bufferView!=null)a.bufferView=remap[a.bufferView]
   if(a.sparse) for(const v of [a.sparse.indices,a.sparse.values])v.bufferView=remap[v.bufferView]
 }
 doc.buffers[0].byteLength=size
 const text=Buffer.from(JSON.stringify(doc)), n=pad(text.length)
 const header=Buffer.alloc(20), block=Buffer.alloc(8)
 for(const [i,x] of [0x46546c67,2,28+n+size,n,0x4e4f534a].entries()) header.writeUInt32LE(x,4*i)
 block.writeUInt32LE(size); block.writeUInt32LE(0x004e4942,4)
 const packed=gzipSync(Buffer.concat([header,text,Buffer.alloc(n-text.length,32),block,...chunks]),{level:6})
 if(packed.length>=24*1024*1024)throw new Error(out)
 write(dest+out+'.bin',packed)
 return out
}
const point=({origin_ENH_m:[x,n,h]})=>[x,h,-n]
const stations=[],people=new Set()
await glb(path.join(root,'ECRL_150m_6Car_FullInterior.glb'),'train')
for(const [i,s] of data('StationCoordinates').entries()){
 const idx=data('StationIndex')[i], kit=json(idx.assembly), dir=path.dirname(idx.assembly)+'/'
 const a=json(dir+kit.anchors), layers=[]
 for(const f of kit.visual.filter(f=>!f.endsWith('Planting.glb')))layers.push(await glb(from(dir+f),'station/'+s.id+'-'+f.slice(8,-4)))
 const cast=i?a.cast.map(({asset,xyz,clip,phase01,yaw,file})=>{
   people.add(file)
   return {asset,xyz,clip,phase01,yaw}
 }):[]
 stations.push({id:s.id,name:s.name,state:s.state,s:s.s_m,p:point(s),yaw:s.yaw_Y_rad,side:Math.sign(a.train.edgeX),layers,cast})
}
for(const f of people)await glb(from(f),'station/'+path.basename(f,'.glb'))
await glb(from('10_TRAFFIC/Cars/Compact_Car.glb'),'car')
const landmarks=[],chunks=[],terrain=[]
for(const [i,l] of data('Landmarks').entries())landmarks.push({file:await glb(from(l.file),'land/feature'+i),a:l.sMin_m,b:l.sMax_m,p:point(l)})
const context=data('ContextIndex')
for(const [i,c] of data('ChunkIndex').entries()){
 const roads=c.traffic?json(c.traffic).roads.map(r=>r.path).filter(r=>r.length>=6).sort((a,b)=>b.length-a.length).slice(0,5):[]
 if(roads.length) write(dest+'land/roads'+i+'.json',JSON.stringify(roads))
 chunks.push({a:c.start_m,b:c.end_m,p:point(c),cp:point(context[i]),roads:!!roads.length})
 await glb(from(c.file),'land/r'+i)
 await glb(from(c.context),'land/c'+i)
}
for(const [i,t] of data('DistantTerrain').entries()){
 await glb(from(t.file),'tiles/t'+i)
 terrain.push(point(t))
}
const tunnels=json('06_BRIDGES_AND_TUNNELS/Structures.json').runs.filter(r=>r.type==='tunnel').map(r=>[r.start_m,r.end_m])
const spline=json('03_RAILWAY/RailwaySplines/Main.json').samples
write(dest+'track.bin',gzipSync(JSON.stringify(spline)))
write(dest+'route.json',JSON.stringify({stations,chunks,terrain,landmarks,tunnels}))
copyFileSync(from('13_DOCUMENTATION/SourceAttribution.txt'),dest+'credits.txt')
copyFileSync(from('01_WORLD_DATA/RailwayAlignment.json'),dest+'alignment.json')
const audio=path.join(root,'AUDIO')
for(const [key,prefix] of Object.entries({bell:'ANNOUCEMENT',close:'CLOSE_',kuantan:'DEPATURE_',emergency:'EMENGENCY',final:'FINAL_',ganu:'FROM_',arrival:'KOTABHARU',ride:'ON_TRAIN',reminder:'REMINDER',welcome:'WELCOME'})){
 const f=readdirSync(audio).find(x=>x.startsWith(prefix))
 copyFileSync(path.join(audio,f),dest+'audio/'+key+'.mp3')
}
copyFileSync(path.join(root,'trainriding(inside).mp3'),dest+'audio/interior.mp3')
copyFileSync(path.join(root,'bila, train sampai.mp3'),dest+'audio/platform.mp3')
const encode=(file,args,out)=>execFileSync(process.env.FFMPEG||'ffmpeg',['-loglevel','error','-i',file,...args,'-b:a','160k','-y',dest+'audio/'+out+'.mp3'])
encode(path.join(root,'horn.mp3'),['-af','atrim=start=3.04:end=6.35,asetpts=PTS-STARTPTS,afade=t=in:d=0.06,afade=t=out:st=2.96:d=0.34'],'horn')
encode(dest+'audio/final.mp3',['-ss','9.81','-t','13.92'],'approach')
await import('./plants-pack.mjs')
await import('./atlas.mjs')
await import('./terminal.mjs')
console.log({stations:stations.length,landmarks:landmarks.length,chunks:chunks.length,terrain:terrain.length,textures:textures.size})
