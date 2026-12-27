import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {clamp,dashboard,tunnelExposure} from './sim.mjs'
import {Vegetation} from './vegetation.mjs'
const V=(...a)=>new T.Vector3(...a)
const BASE='assets/'
const manager=new T.LoadingManager()
const loader=new GLTFLoader(manager)
const textures=new T.TextureLoader(manager)
T.Cache.enabled=true
const queue=[]
let active=0,retryAt=0
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function fetchAsset(url){
 if(active>=4)await new Promise(resolve=>queue.push(resolve))
 else active++
 try{
   for(let attempt=0;attempt<5;attempt++){
     if(retryAt>Date.now())await sleep(retryAt-Date.now()+Math.random()*240)
     let res
     try{
       res=await fetch(url,{signal:AbortSignal.timeout(65000)})
     }catch(error){
       if(attempt>=2)throw error
       await sleep(1000*2**attempt)
       continue
     }
     if(res.ok)return await res.arrayBuffer()
     if(![408,429,500,502,503,504].includes(res.status)||attempt===4)throw Error(url+' (HTTP '+res.status+')')
     await res.body?.cancel()
     const hint=res.headers.get('Retry-After')
     const delay=hint?(Number(hint)*1000||Date.parse(hint)-Date.now()):0
     retryAt=Math.max(retryAt,Date.now()+Math.max(delay||0,1500*2**attempt))
   }
 }finally{
   if(queue.length)queue.shift()()
   else active--
 }
}
let materialPromise
function loadMaterials(){
 if(!materialPromise)materialPromise=fetchAsset(BASE+'materials.bin').then(buffer=>{
   const len=new DataView(buffer).getUint32(0,true)
   const manifest=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,len)))
   const urls=new Map()
   let offset=4+len
   for(const [name,size] of manifest){
     urls.set(BASE+name,URL.createObjectURL(new Blob([new Uint8Array(buffer,offset,size)],{type:'image/webp'})))
     offset+=size
   }
   manager.setURLModifier(url=>urls.get(url)||url)
 }).catch(err=>{materialPromise=null;throw err})
 return materialPromise
}
export async function request(file){
 const rev=/^land\/c\d+\.bin$|^route\.json$|ST16-Exterior/.test(file)?'?v=1.1':''
 const data=await fetchAsset(BASE+file+rev)
 if(!file.endsWith('.bin'))return JSON.parse(new TextDecoder().decode(data))
 if(new Uint8Array(data)[0]!==31)return data
 return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
async function model(name){
 const [data]=await Promise.all([request(name+'.bin'),loadMaterials()])
 const pack=await loader.parseAsync(data,BASE)
 pack.scene.traverse(n=>{
   if(n.isLight)n.intensity=Math.min(n.intensity,5)
   if(n.material?.transparent)n.material.depthWrite=false
 })
 return pack
}
function release(node){
 const used=new Set()
 node.traverse(n=>{
   if(n.isInstancedMesh)n.dispose()
   if(n.isSkinnedMesh)n.skeleton?.dispose()
   if(n.geometry)used.add(n.geometry)
   if(n.material){
     used.add(n.material)
     for(const t of Object.values(n.material))if(t?.isTexture&&!t.userData.shared)used.add(t)
   }
 })
 used.forEach(x=>x.dispose())
 node.removeFromParent()
}
function clip(mixer,a){
 const action=mixer.clipAction(a)
 action.play()
 return action
}
function box(x,y,z,color){
 return new T.Mesh(new T.BoxGeometry(x,y,z),new T.MeshStandardMaterial({color}))
}
const up=V(0,1,0)
const black=new T.Color(0x0d1220),blue=new T.Color(0x4a9bd0),warm=new T.Color(0xffb678)
function makeSky(){
 const sky=new T.Mesh(new T.SphereGeometry(4800,40,24),new T.ShaderMaterial({
   side:T.BackSide,depthWrite:false,fog:false,
   uniforms:{zenith:{value:blue.clone()},horizon:{value:warm.clone()},sun:{value:V()},intensity:{value:1}},
   vertexShader:'varying vec3 ray; void main(){ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`
   varying vec3 ray;
   uniform vec3 zenith,horizon,sun;
   uniform float intensity;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){
     vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);
     return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
   }
   void main(){
     vec3 v=normalize(ray);
     float h=max(0.,v.y);
     vec3 c=mix(horizon,zenith,smoothstep(0.,.6,pow(h,.7)));
     vec2 p=v.xz/(h+.025)*1.7;
     float n=noise(p)*.52+noise(p*2.31)*.27+noise(p*5.1)*.14+noise(p*11.)*.07;
     c=mix(c,horizon*1.24,smoothstep(.46,.73,n)*smoothstep(.025,.18,h)*.8);
     float s=max(0.,dot(v,sun));
     c+=vec3(1.,.75,.44)*intensity*(.45*pow(s,32.)+pow(s,380.)*.8+smoothstep(.9998,.99994,s)*4.);
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`
 }))
 sky.renderOrder=-100
 return sky
}
export class World {
 constructor(canvas,route,onError){
   this.route=route
   this.canvas=canvas
   this.onError=onError
   this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
   this.renderer.toneMapping=T.ACESFilmicToneMapping
   this.renderer.toneMappingExposure=1.14
   this.scene=new T.Scene()
   this.scene.fog=new T.FogExp2(0xb2ccdc,.0006)
   this.cam=new T.PerspectiveCamera(64,1,.04,5500)
   this.sun=new T.DirectionalLight(0xffedd0,2)
   this.ambient=new T.HemisphereLight(0xe0f3ff,0x898b86,1.6)
   this.sky=makeSky()
   this.head=new T.SpotLight(0xfff2d9,460,240,.55,.95,1.52)
   this.cabLamp=new T.PointLight(0xfff2d6,0,3.5)
   this.scene.add(this.sun,this.ambient,this.sky,this.head,this.head.target,this.cabLamp)
   this.slots=new Map()
   this.retryAfter=new Map()
   this.persistent=new Map()
   this.eye=V()
   this.time=0
   this.lastStream=-1e6
   this.yaw=0
   this.pitch=0
   this.zoom=1
   this.quality='auto'
   this.dynamicScale=1
   this.makeRain()
   this.makeSignal()
 }
 makeRain(){
   const points=[]
   for(let i=0;i<950;i++){
     const x=Math.random()*50-25,y=Math.random()*35,z=Math.random()*50-25
     points.push(x,y,z,x-.04,y+.55,z+.07)
   }
   const geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
   this.rain=new T.LineSegments(geo,new T.LineBasicMaterial({color:0xbddff9,transparent:true,opacity:.45}))
   this.scene.add(this.rain)
 }
 makeSignal(){
   this.signal=new T.Group()
   const pole=box(.14,4,.14,0x989998), housing=box(.48,1.35,.3,0x10161a)
   pole.position.y=2
   housing.position.y=4
   this.signal.add(pole,housing)
   this.bulbs=['red','yellow','green'].map((key,i)=>{
     const b=new T.Mesh(new T.SphereGeometry(.145,12,8),new T.MeshBasicMaterial())
     b.position.set(0,4.42-.42*i,-.17)
     this.signal.add(b)
     return b
   })
   this.scene.add(this.signal)
 }
 resize(){
   const w=innerWidth,h=innerHeight
   const ratio=this.quality==='high'?Math.min(devicePixelRatio,1.7):this.quality==='low'?.72:Math.min(devicePixelRatio,1.32)*this.dynamicScale
   this.renderer.setPixelRatio(ratio)
   this.renderer.setSize(w,h,false)
   this.cam.aspect=w/h
   this.cam.updateProjectionMatrix()
 }
 get assetCount(){return this.slots.size}
 async init(){
   const texture=async name=>{await loadMaterials();return textures.loadAsync(BASE+name)}
   const [track,train,grove,canopy,ground]=await Promise.all([request('track.bin'),model('train'),model('grove'),texture('canopy.webp'),texture('textures/foliage-grasss.webp')])
   this.track=JSON.parse(new TextDecoder().decode(track))
   ground.userData.shared=true
   this.forest=new Vegetation(this.scene,grove.scene,canopy,ground,this.route,this.track)
   this.train=train.scene
   this.scene.add(this.train)
   this.mix=new T.AnimationMixer(this.train)
   this.doors=[]
   for(const a of train.animations){
     const side=a.name.match(/Door_([LR])\d+_Open/)
     if(!side)continue
     const action=clip(this.mix,a)
     action.paused=true
     this.doors.push({side:side[1]==='R'?1:-1,action,len:a.duration})
   }
   this.parts=this.train.getObjectByName('ECRL_ROOT').children.map(obj=>({
     obj,offset:obj.position.z,original:obj.quaternion.clone(),interior:obj.children.filter(n=>/Interior|Seating|Anchors/.test(n.name))
   }))
   this.front=this.train.getObjectByName('C01_ROOT')
   this.view=this.train.getObjectByName('DriverView_C01')
   this.wipers=['L','R'].map(s=>this.train.getObjectByName('C01_Wiper_'+s))
   this.brake=this.train.getObjectByName('C01_Brake')
   this.traction=this.train.getObjectByName('C01_Traction')
   this.wheels=[]
   this.screens={}
   this.train.traverse(o=>{
     if(o.name.includes('_Axle_'))this.wheels.push(o)
     const m=o.material
     if(!m)return
     if(m.name==='Windscreen'){m.opacity=.07;m.depthWrite=false}
     if(m.name==='DMI01'||m.name==='TCMS01'){
       const el=document.createElement('canvas')
       el.width=768;el.height=432
       const tex=new T.CanvasTexture(el)
       tex.flipY=false
       tex.colorSpace=T.SRGBColorSpace
       m.map=m.emissiveMap=tex
       m.emissive.setScalar(.95)
       this.screens[m.name]={tex,ctx:el.getContext('2d')}
     }
   })
 }
 // Locate the enclosing pair of survey samples, including nonuniform endpoint spacings.
 sample(s){
   const a=this.track
   let lo=0,hi=a.length-1
   while(hi-lo>1){const i=(lo+hi)>>1;if(a[i][0]>s)hi=i;else lo=i}
   const l=a[lo],h=a[hi],ds=h[0]-l[0],t=(s-l[0])/ds
   if(t<0||t>1){
     const b=t<0?l:h
     return V(b[1],b[2],b[3]).addScaledVector(V(b[4],b[5],b[6]),s-b[0])
   }
   const u=1-t
   const comp=k=>l[k]*(1+2*t)*u*u+h[k]*(1+2*u)*t*t+ds*t*u*(u*l[k+3]-t*h[k+3])
   return V(comp(1),comp(2),comp(3))
 }
 grade(r){return (this.sample(r.s+5).y-this.sample(r.s-5).y)/10*r.dir}
 at(r,x){return this.sample(r.s+r.dir*x).sub(this.eye)}
 cached(key){
   if(!this.persistent.has(key))this.persistent.set(key,model(key).catch(e=>{this.persistent.delete(key);throw e}))
   return this.persistent.get(key)
 }
 async spawnCast(cast,slot){
   await Promise.all(cast.map(async c=>{
     const data=await this.cached('station/'+c.asset)
     if(slot.dead)return
     const actor=clone(data.scene)
     actor.position.fromArray(c.xyz)
     actor.rotation.y=c.yaw
     slot.group.add(actor)
     const mixer=new T.AnimationMixer(actor)
     const a=data.animations.find(a=>a.name===c.clip)||data.animations[0]
     clip(mixer,a).time=c.phase01*a.duration
     slot.mixers.push(mixer)
   }))
 }
 async spawnCars(i,slot){
   const [roads,vehicle]=await Promise.all([request('land/roads'+i+'.json'),this.cached('car')])
   if(slot.dead)return
   for(const path of roads){
     const curve=new T.CatmullRomCurve3(path.map(p=>V(...p)))
     const car=vehicle.scene.clone(true)
     slot.group.add(car)
     slot.cars.push({car,curve,length:curve.getLength(),phase:slot.cars.length*.29})
   }
 }
 async populate(key,slot,cast){
   if(key.startsWith('cast/'))return this.spawnCast(cast,slot)
   if(key.startsWith('roads/'))return this.spawnCars(+key.split('/')[1],slot)
   const {scene,animations}=await model(key)
   if(slot.dead){release(scene);return}
   if(key.startsWith('land/c')){
     // The OSM context includes coarse boxes for the station buildings as well.
     // Remove only the proxy roof/wall triangles inside the detailed station area.
     const hubs=this.route.stations.filter(s=>slot.p.distanceToSquared(V(...s.p))<3400**2)
     scene.traverse(n=>{
       if(!n.isMesh||!hubs.length||!['foundation','sleeper'].includes(n.material.name))return
       const geom=n.geometry,a=geom.attributes.position,ids=geom.index.array,keep=[]
       const covered=Array.from({length:a.count},(_,i)=>hubs.some(h=>Math.hypot(a.getX(i)+slot.p.x-h.p[0],a.getZ(i)+slot.p.z-h.p[2])<145))
       for(let i=0;i<ids.length;i+=3){
         if(covered[ids[i]]||covered[ids[i+1]]||covered[ids[i+2]])continue
         keep.push(ids[i],ids[i+1],ids[i+2])
       }
       geom.setIndex(keep)
     })
   }
   this.forest.populate(key,scene,slot)
   slot.ready=true
   this.retryAfter.delete(key)
   // Sleepers have 132 triangles each. Only submit the near range of instances.
   if(key.startsWith('land/'))scene.traverse(n=>{
     if(!n.isInstancedMesh||n.count<100)return
     const sleepers=/sleeper|gasket|iron/i.test(n.material.name)
     if(!sleepers)return
     slot.batches.push({mesh:n,all:n.instanceMatrix.array.slice(),sleepers})
     n.frustumCulled=false
   })
   slot.group.add(scene)
   if(animations.length){
     const mixer=new T.AnimationMixer(scene)
     for(const a of animations){
       if(/Occupants/.test(key)||/Rotate|Escalator|Rolling_8m|Indicator/.test(a.name))clip(mixer,a)
     }
     slot.mixers.push(mixer)
   }
 }
 unload(key,slot){
   slot.dead=true
   if(key.startsWith('roads/')||key.startsWith('cast/')){
     slot.group.traverse(n=>n.skeleton?.dispose())
     slot.group.removeFromParent()
   } else release(slot.group)
   this.slots.delete(key)
 }
 clear(){
   for(const [k,v] of this.slots)this.unload(k,v)
   this.lastStream=-1e6
   this.retryAfter.clear()
   this.renderer.renderLists.dispose()
 }
 readyForRun(r){
   // Pause the simulation when the next stretch is still downloading.
   const end=r.s+r.dir*155
   const start=r.s-r.dir*80
   const nearby=this.route.stations.filter(s=>Math.abs(s.s-r.s)<350)
   return nearby.every(s=>s.layers.filter(k=>/Exterior|Platform|Approach|Surroundings/.test(k)).every(k=>this.slots.get(k)?.ready))
     &&this.route.chunks.every((c,i)=>c.b<Math.min(start,end)||c.a>Math.max(start,end)||this.slots.get('land/r'+i)?.ready)
 }
 async prepare(r,quality,progress){
   this.quality=quality
   this.resize()
   this.eye=this.sample(r.s)
   this.clear()
   this.adapted=null
   this.instrumentAt=null
   const required=this.stream(r,true)
   let done=0
   await Promise.all(required.map(p=>p.then(()=>progress(++done/required.length))))
   this.lastStream=-1e6
 }
 stream(r,initial=false){
   const {terrain,stations,chunks,landmarks}=this.route
   const need=new Set(),jobs=[]
   const include=(key,p,yaw=0,cast=null)=>{
     need.add(key)
     if(this.slots.has(key))return
     if((this.retryAfter.get(key)||0)>performance.now())return
     const slot={p:V(...p),group:new T.Group(),mixers:[],cars:[],batches:[],dead:false}
     slot.group.rotation.y=yaw
     slot.group.position.copy(slot.p).sub(this.eye)
     this.scene.add(slot.group)
     this.slots.set(key,slot)
     const ready=this.populate(key,slot,cast).catch(err=>{
       if(slot.dead)return
       this.unload(key,slot)
       if(initial)throw err
       this.retryAfter.set(key,performance.now()+3500)
       this.onError(key,err)
     })
     jobs.push(ready)
   }
   const low=this.quality==='low'
   const forward=initial?550:low?1700:3200
   const back=initial?140:low?470:1250
   const a=r.s-(r.dir>0?back:forward),b=r.s+(r.dir>0?forward:back)
   for(const [i,c] of chunks.entries()){
     if(c.b<a||c.a>b)continue
     include('land/r'+i,c.p)
     include('land/c'+i,c.cp)
     if(c.roads&&!initial&&!low&&r.s>c.a-800&&r.s<c.b+800)include('roads/'+i,c.cp)
   }
   for(const l of landmarks)if(l.a<=b&&l.b>=a)include(l.file,l.p)
   for(const s of stations){
     const d=Math.abs(s.s-r.s)
     if(d>1800)continue
     for(const key of s.layers){
       if(initial&&!/Exterior|Platform|Approach|Surroundings/.test(key))continue
       if(d>650&&!/Exterior|Platform|Approach|Surroundings/.test(key))continue
       if(low&&/Traffic|Occupants|AnimatedEquipment/.test(key))continue
       include(key,s.p,s.yaw)
     }
     if(!initial&&s.cast.length&&d<510)include('cast/'+s.id,s.p,s.yaw,low?s.cast.slice(-2):s.cast)
   }
   for(const [i,p] of terrain.entries()){
     const dx=Math.max(0,Math.abs(p[0]+2400-this.eye.x)-2400),dz=Math.max(0,Math.abs(p[2]-2400-this.eye.z)-2400)
     if(Math.hypot(dx,dz)<(initial?1200:low?2100:4300))include('tiles/t'+i,p)
   }
   for(const [key,slot] of this.slots)if(!need.has(key))this.unload(key,slot)
   this.lastStream=r.s
   return jobs
 }
 trainPose(r,camera){
   for(const {obj,offset,original,interior} of this.parts){
     const head=this.at(r,offset+8.4),tail=this.at(r,offset-8.4)
     obj.position.lerpVectors(head,tail,.5)
     const m=new T.Matrix4().lookAt(head,tail,up)
     obj.quaternion.setFromRotationMatrix(m).multiply(original)
     obj.visible=camera===4?false:camera===0?offset>60:camera===2?offset>=12.5:true
     for(const i of interior)i.visible=camera===0||(camera===2&&offset>=37.5)||(camera===1&&r.doors>0&&offset>60)||this.quality==='high'
   }
   for(const d of this.doors)d.action.time=(d.side===r.side?r.doors:0)*d.len
   this.mix.update(0)
   this.brake.rotation.x=r.brake*.55
   this.traction.rotation.x=-r.power*.55
   this.wipers.forEach((w,i)=>w.quaternion.setFromAxisAngle(V(...w.userData.pivotAxis),r.wiper?(1-Math.cos(this.time*5))*.72*(i?1:-1):0))
   for(const wheel of this.wheels)wheel.rotation.x=r.distance/.445
   this.train.updateMatrixWorld()
 }
 cameraPose(r,camera){
   const cam=this.cam
   let target,eye
   if(camera===0){
     eye=this.view.getWorldPosition(V())
     target=V(0,2.675-1.1,16).applyMatrix4(this.front.matrixWorld)
   }else if(camera===1){
     const station=this.route.stations.find(s=>Math.abs(s.s-r.s)<220)
     const near=station?1-T.MathUtils.smoothstep(Math.abs(station.s-r.s),105,220):0
     const portal=tunnelExposure(r.s+r.dir*82,this.route.tunnels)
     const tight=Math.max(near,portal)
     target=this.at(r,66+tight*3).add(V(0,2,0))
     const unit=this.at(r,70).sub(this.at(r,50)).normalize()
     const side=unit.clone().cross(up)
     const d=clamp((27-tight*13)*this.zoom,9,55)
     const angle=T.MathUtils.lerp(.52,station?-.39*r.dir*station.side:.15,tight)+this.yaw
     eye=target.clone().addScaledVector(unit,Math.cos(angle)*d).addScaledVector(side,Math.sin(angle)*d)
     eye.y+=clamp(d*(.17-.08*tight+this.pitch),.25,28)
   }else if(camera===2){
     const coach=this.parts[2].obj
     eye=V(0,2.87,-7.8).applyMatrix4(coach.matrixWorld)
     target=V(0,2.35,9).applyMatrix4(coach.matrixWorld)
   }else if(camera===3){
     eye=this.at(r,-124).add(V(0,27,0))
     target=this.at(r,62)
   }else {
     eye=this.at(r,69).add(V(0,4.8,0))
     target=this.at(r,110).add(V(0,1.4,0))
   }
   cam.position.copy(eye)
   cam.lookAt(target)
   if(camera!==1){cam.rotateY(-this.yaw);cam.rotateX(-this.pitch)}
   const fov=(camera===0?65:camera===2?72:58)+(cam.aspect<1?16:0)
   if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix()}
   this.sky.position.copy(eye)
   this.rain.position.copy(eye)
   this.rain.position.y-=18
   this.head.position.copy(this.at(r,75.4)).y+=2.3
   this.head.target.position.copy(this.at(r,132)).y+=.1
   this.cabLamp.position.set(0,3.1,7.45).applyMatrix4(this.front.matrixWorld)
   this.cabLamp.visible=camera===0
 }
 lighting(r,dt){
   const h=(r.hour+r.elapsed/3600)%24,angle=(h-7)*Math.PI/12
   const rain=r.weather==='rain',cloud=rain||r.weather==='mist'
   // Evaluate portal distance at the camera, including a trailing or reversed view.
   const direction=this.at(r,5).sub(this.at(r,-5)).normalize()
   const location=r.s+r.dir*this.cam.position.dot(direction)
   const shade=tunnelExposure(location,this.route.tunnels)
   this.tunnel=shade
   if(this.adapted==null)this.adapted=shade
   this.adapted+=(shade-this.adapted)*(1-Math.exp(-dt*(shade>this.adapted?.78:1.85)))
   const day=clamp(Math.sin(angle)*3+.18,0,1)
   const sunHeight=Math.sin(angle)
   const sunrise=clamp(1-Math.abs(sunHeight)*2.8,0,1)
   const u=this.sky.material.uniforms
   this.sun.position.set(Math.cos(angle),Math.max(.06,sunHeight),-.38).normalize()
   u.sun.value.copy(this.sun.position)
   u.intensity.value=cloud?0:day
   u.horizon.value.copy(black).lerp(new T.Color(cloud?0x99acb6:0xd7e8f3).lerp(warm,cloud?0:sunrise*.8),day)
   u.zenith.value.setHex(0x050d22).lerp(cloud?new T.Color(0x556775):blue,day)
   this.scene.fog.color.copy(u.horizon.value).lerp(new T.Color(0x101825),shade)
   this.scene.fog.density=T.MathUtils.lerp(rain?.002:r.weather==='mist'?.003:.00061,.0038,shade)
   this.renderer.toneMappingExposure=1.14+this.adapted*.54
   this.sun.color.set(0xfff4d9).lerp(warm,sunrise)
   this.sun.intensity=day*(cloud?.55:2.65)*(1-shade)
   this.ambient.intensity=T.MathUtils.lerp(.35+day*(cloud?1.35:1.75),.145,shade)
   this.head.intensity=r.lights?T.MathUtils.lerp(120,1850,Math.max(1-day,tunnelExposure(r.s+85*r.dir,this.route.tunnels))):0
   this.cabLamp.intensity=.65*Math.max(1-day,shade)
   this.rain.material.opacity=.45*(1-shade)
   this.rain.visible=rain&&shade<.99&&this.cam.position.distanceTo(this.at(r,37))>10
   if(this.rain.visible){
     const a=this.rain.geometry.attributes.position
     for(let i=1;i<a.array.length;i+=6){
       a.array[i]=(a.array[i]+35-18*dt%35)%35
       a.array[i+3]=a.array[i]+.55
     }
     a.needsUpdate=true
   }
 }
 updateSignal(r,d){
   const dist=Math.min(d.d+90,100+((1500-((r.s*r.dir)%1500)+1500)%1500))
   const s=r.phase==='boarding'?93:dist
   this.signal.visible=this.tunnel<.55&&r.phase!=='complete'&&!(r.phase==='boarding'&&r.current>0&&r.current<15)
   const pos=this.at(r,s),f=this.at(r,s+2).sub(pos).normalize()
   const stop=this.route.stations.find(st=>Math.abs(st.s-r.s-r.dir*s)<110)
   this.signal.position.copy(pos).addScaledVector(f.clone().cross(up),stop?-2.5*r.dir*stop.side:-2.4)
   this.signal.lookAt(this.signal.position.clone().add(f))
   this.bulbs.forEach((b,i)=>b.material.color.set(['red','yellow','green'][i]===d.signal?[0xff2727,0xffc027,0x12ff69][i]:0x16232a))
 }
 instruments(r,d){
   for(const [key,{tex,ctx:c}] of Object.entries(this.screens)){
     c.fillStyle='#06151d';c.fillRect(0,0,768,432)
     c.fillStyle='#51dfef';c.font='bold 42px sans-serif';c.fillText(key==='DMI01'?'ECRL   /   ATP':'RAILTIMUR   /   TCMS',32,65)
     c.fillStyle='#f6fcff';c.font='bold 130px sans-serif'
     c.fillText(key==='DMI01'?Math.round(d.speed)+' km/h':Math.round(r.power*100)+' %',32,238)
     c.font='bold 46px sans-serif'
     c.fillStyle='#68ede4'
     c.fillText(key==='DMI01'?this.route.stations[r.phase==='boarding'?r.current:r.next].name.toUpperCase():'BP   '+(5-1.7*r.brake).toFixed(1)+' BAR',32,325,700)
     c.fillStyle='#f3bc62';c.fillRect(32,380,700*(key==='DMI01'?d.speed/180:r.brake),14)
     tex.needsUpdate=true
   }
 }
 resetView(){this.yaw=0;this.pitch=0;this.zoom=1}
 ranges(slot,camera){
   if(!slot.batches.length)return
   const local=this.cam.position.clone().sub(slot.group.position)
   if(slot.camera===camera&&slot.at?.distanceToSquared(local)<18*18)return
   slot.camera=camera
   slot.at=local
   const low=this.quality==='low',high=this.quality==='high'
   for(const {mesh,all,sleepers} of slot.batches){
     const radius=sleepers?(low?135:high?580:270):(low?600:high?2300:1320)
     const dst=mesh.instanceMatrix.array
     let n=0
     for(let i=0;i<all.length;i+=16){
       const dx=all[i+12]-local.x,dz=all[i+14]-local.z
       if(dx*dx+dz*dz>radius*radius)continue
       for(let j=0;j<16;j++)dst[n++]=all[i+j]
     }
     mesh.count=n/16
     mesh.instanceMatrix.needsUpdate=true
   }
 }
 render(r,camera,dt){
   this.time+=dt
   // The centre of Gombak's 170 m platform is 18 m behind the map anchor.
   const setback=18*clamp(1-r.s/600,0,1)
   if(setback>0)r={...r,s:r.s-setback}
   this.eye=this.sample(r.s)
   if(Math.abs(this.lastStream-r.s)>120||this.retryAfter.size&&this.time>(this.nextRetry||0)){
     this.nextRetry=this.time+4
     this.stream(r)
   }
   this.trainPose(r,camera)
   this.cameraPose(r,camera)
   for(const [key,slot] of this.slots){
     const group=slot.group
     group.position.copy(slot.p).sub(this.eye)
     this.ranges(slot,camera)
     group.visible=true
     if(!group.visible)continue
     for(const m of slot.mixers)m.update(dt)
     for(const {car,curve,length,phase} of slot.cars){
       const t=(this.time*9/length+phase)%1
       const u=curve.getTangentAt(t)
       car.position.copy(curve.getPointAt(t)).addScaledVector(u.clone().cross(up),-1.25)
       car.lookAt(car.getWorldPosition(V()).add(u))
     }
   }
   this.lighting(r,dt)
   this.forest.update(this.eye,this.slots,this.quality)
   const d=dashboard(r,this.route.stations)
   this.updateSignal(r,d)
   if(!this.instrumentAt||this.time-this.instrumentAt>.15){this.instruments(r,d);this.instrumentAt=this.time}
   this.renderer.render(this.scene,this.cam)
 }
}
