import * as T from 'three'
const vec=(...v)=>new T.Vector3(...v)
const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const trees=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,18,19,27,28]
const shrubs=[18,19,20,21,22,23,24,25,26]
function pick(list,rng){return list[Math.floor(rng()*list.length)]}
const up=vec(0,1,0)
const m=new T.Matrix4()
const color=new T.Color()
const q=new T.Quaternion()
const size=vec()
const local=vec()

// One instanced pair of crossed cards per distant tree. The atlas is rendered
// from the same models, with roots at 2% of each cell's height.
function impostors(texture,capacity){
 const geo=new T.BufferGeometry()
 const positions=[],uv=[],indices=[]
 for(let i=0;i<2;i++){
   const x=i?0:.5,z=i?.5:0
   positions.push(-x,-.02,-z,x,-.02,z,x,.98,z,-x,.98,-z)
   uv.push(.008,.008,.992,.008,.992,.992,.008,.992)
   const n=4*i
   indices.push(n,n+1,n+2,n,n+2,n+3)
 }
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(indices)
 geo.computeVertexNormals()
 const cell=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2)
 geo.setAttribute('cell',cell)
 const material=new T.MeshLambertMaterial({map:texture,side:T.DoubleSide,alphaTest:.34})
 material.onBeforeCompile=s=>{
   s.vertexShader='attribute vec2 cell;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv = (vMapUv + cell) / vec2(8.,4.);')
   s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal = vec3(0.,1.,0.);')
   s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;')
 }
 return batch(geo,material,capacity)
}
function batch(geo,mat,max){
 const mesh=new T.InstancedMesh(geo,mat,max)
 mesh.count=0
 mesh.frustumCulled=false
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
 return mesh
}
function add(mesh,shade){
 if(mesh.count>=mesh.instanceMatrix.count)return
 mesh.setMatrixAt(mesh.count,m)
 mesh.setColorAt(mesh.count++,color.setRGB(shade*.88,shade,shade*.85))
}
export class Vegetation{
 constructor(scene,models,canopy,grass,route,track){
   this.route=route
   this.origin=vec(Infinity,0,0)
   this.group=new T.Group()
   scene.add(this.group)
   this.ground=grass
   grass.colorSpace=canopy.colorSpace=T.SRGBColorSpace
   grass.wrapS=grass.wrapT=T.RepeatWrapping
   grass.anisotropy=4
   this.far=impostors(canopy,15000)
   this.group.add(this.far)
   this.plants=models.children.map((obj,i)=>{
     const meshes=[]
     obj.traverse(n=>{
       if(!n.isMesh)return
       const mat=new T.MeshLambertMaterial({map:n.material.map,side:n.material.side,vertexColors:!!n.geometry.attributes.color,alphaTest:n.material.alphaTest})
       const part=batch(n.geometry,mat,i>=29?2600:120)
       meshes.push(part)
       this.group.add(part)
     })
     return {meshes,span:Math.max(...obj.userData.size)*1.09}
   })
   this.grid=new Map()
   for(const [,x,,z] of track){
     const key=Math.floor(x/100)*100000+Math.floor(z/100)
     if(!this.grid.has(key))this.grid.set(key,[])
     this.grid.get(key).push(x,z)
   }
 }
 closeToLine(x,z){
   const cell=Math.floor(x/100)*100000+Math.floor(z/100)
   for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
     const line=this.grid.get(cell+i*100000+j)
     if(!line)continue
     for(let t=0;t<line.length;t+=2)if((line[t]-x)**2+(line[t+1]-z)**2<76**2)return true
   }
   return false
 }
 populate(key,scene,slot){
   const match=key.match(/^land\/([rc])(\d+)$/)
   if(!match)return
   const i=+match[2],chunk=this.route.chunks[i],rng=random(i+719)
   const plants=slot.plants=[]
   const put=(x,y,z,id,scale=1)=>{
     const yaw=rng()*Math.PI*2,brightness=.7+rng()*.46
     plants.push({x,y,z,id,yaw,scale,brightness})
   }
   if(match[1]==='c'){
     const a=scene.userData.positionsCm||[]
     for(let n=0;n<a.length;n+=3){
       const x=slot.p.x+a[n]/100,z=slot.p.z+a[n+2]/100
       if(this.closeToLine(x,z)||this.route.stations.some(s=>(x-s.p[0])**2+(z-s.p[2])**2<135**2))continue
       const id=rng()<.025?15+Math.floor(rng()*3):pick(trees,rng)
       put(x,slot.p.y+a[n+1]/100-.32,z,id,.7+rng()*.76)
     }
     delete scene.userData.positionsCm
     return
   }
   scene.traverse(n=>{
     if(n.material?.name!=='ground')return
     const pos=n.geometry.attributes.position
     if(pos.count%19)return
     // The surveyed terrain grid has 19 columns. Project the meadow
     // texture in map coordinates so adjacent tiles have the same phase.
     const uv=new Float32Array(pos.count*2)
     for(let j=0;j<pos.count;j++){
       uv[j*2]=((slot.p.x%11)+pos.getX(j))/11
       uv[j*2+1]=((slot.p.z%11)+pos.getZ(j))/11
     }
     n.geometry.setAttribute('uv',new T.BufferAttribute(uv,2))
     const mat=n.material
     mat.map=this.ground
     mat.normalMap=null
     mat.color.setRGB(1.9,1.8,1.7)
     mat.needsUpdate=true
     const rows=pos.count/19,cell=(r,c)=>vec().fromBufferAttribute(pos,r*19+c).add(slot.p)
     let distance=chunk.a
     for(let j=0;j<rows-1;j++){
       const a=cell(j,9),b=cell(j+1,9)
       const len=Math.hypot(b.x-a.x,b.z-a.z)
       const s=distance+len/2
       distance+=len
       if(this.route.tunnels.some(([l,h])=>s>=l-10&&s<h+10))continue
       const bridge=this.route.bridges.some(([l,h])=>s>l&&s<h)
       const stop=this.route.stations.find(st=>Math.abs(st.s-s)<174)
       for(const side of [-1,1]){
         // Interpolate on the exported embankment rather than on rail height.
         const row=[0,1,2,3,4,5,6,7,8,9].map(k=>[cell(j,9+side*k),cell(j+1,9+side*k)])
         const place=(band,t,across,id,scale)=>{
           const [l,r]=row[band],[l2,r2]=row[band+1]
           const p=l.clone().lerp(r,t).lerp(l2.clone().lerp(r2,t),across)
           put(p.x,p.y-(id>=29?.045:.18),p.z,id,scale)
         }
         const platform=stop&&stop.side===side
         const boundary=stop?(platform||stop.id==='ST16'?8:stop.id==='ST01'?6:5):3
         for(let k=boundary;k<7;k++){
           const number=Math.ceil(len/(k===3?8:5))
           for(let u=0;u<number;u++){
             if(rng()<.27)continue
             const id=k===3?(rng()<.6?pick(shrubs,rng):27+Math.floor(rng()*2)):pick(trees,rng)
             place(k,(u+rng())/number,.1+rng()*.8,id,.7+rng()*.6)
           }
         }
         if(stop){
           // Keep new verge planting on the opposite bank, away from platforms
           // and the parallel tracks at Gombak. Leave a gap under the station roofs.
           if(!platform&&!bridge&&i!==0&&stop.id!=='ST16'){
             const edge=stop.id==='ST01'?6:stop.id>='ST12'&&stop.id<='ST15'?5:3
             for(let u=0;u<len/3;u++){
               const t=(u+.4)/Math.ceil(len/3)
               place(edge,t,.16+rng()*.69,pick(shrubs,rng),.45+rng()*.36)
               if(rng()<.43)place(edge+1,t,.2+rng()*.55,27+Math.floor(rng()*2),.72+rng()*.4)
               if(edge===3)place(2,t,.2+rng()*.65,31,1.15)
             }
           }
           continue
         }
         if(bridge)continue
         for(let u=0;u<len*1.8;u++){
           const t=(u+rng())/Math.ceil(len*1.8)
           place(1,t,.08+rng()*.83,31,.75+rng()*.8)
           place(2,t,rng(),29+Math.floor(rng()*2),.7+rng()*.74)
           if(rng()<.14)place(2,t,.72+rng()*.28,pick(shrubs,rng),.4+rng()*.45)
         }
       }
     }
   })
 }
 update(eye,slots,quality){
   const low=quality==='low',high=quality==='high'
   const count=Array.from(slots.values()).reduce((n,s)=>n+(s.plants?.length||0),0)
   if(this.origin.distanceToSquared(eye)<12**2&&this.total===count&&quality===this.quality){
     this.group.position.copy(this.origin).sub(eye)
     return
   }
   this.origin.copy(eye)
   this.group.position.set(0,0,0)
   this.quality=quality
   this.total=count
   const far=this.far,cell=far.geometry.attributes.cell,cut=low?900:high?2250:1650
   for(const mesh of this.group.children)mesh.count=0
   for(const slot of slots.values())for(const p of slot.plants||[]){
     const dx=p.x-eye.x,dz=p.z-eye.z,d=dx*dx+dz*dz,grass=p.id>=29
     if(d>cut*cut||grass&&d>(low?130:high?330:215)**2)continue
     const model=this.plants[p.id]
     local.set(dx,p.y-eye.y,dz)
     q.setFromAxisAngle(up,p.yaw)
     if((grass&&d<(low?88:high?280:160)**2)||d<(low?48:high?148:88)**2){
       m.compose(local,q,size.setScalar(p.scale))
       for(const part of model.meshes)add(part,p.brightness)
     }else if(far.count<far.instanceMatrix.count){
       const span=model.span*p.scale
       m.compose(local,q,size.setScalar(span))
       cell.setXY(far.count,p.id%8,3-Math.floor(p.id/8))
       add(far,p.brightness)
     }
   }
   cell.needsUpdate=true
   for(const mesh of this.group.children){
     mesh.visible=mesh.count>0
     if(!mesh.visible)continue
     mesh.instanceMatrix.needsUpdate=true
     mesh.instanceColor.needsUpdate=true
   }
 }
}
