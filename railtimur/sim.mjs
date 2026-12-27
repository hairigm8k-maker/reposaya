export const clamp=(v,l,h)=>Math.max(l,Math.min(h,v))
export const DWELL=120
export const CLOSE_PA=51
export function tunnelExposure(position,tunnels){
 let weight=0
 for(const [a,b] of tunnels){
   const depth=Math.min(position-a,b-position)
   const x=clamp((depth+12)/62,0,1)
   weight=Math.max(weight,x*x*(3-2*x))
 }
 return weight
}
export function departureClip(r){
 if(r.current===0)return 'welcome'
 if(r.dir>0&&(r.current===5||r.current===6)&&(r.to===11||r.next===11))return 'kuantan'
 if(r.current===11&&r.to===15)return 'ganu'
 return r.to===15?'arrival':'ride'
}
export function createRun({from,to,mode,weather,hour,express},stations) {
 if(!stations[from] || !stations[to] || from===to) throw Error('Invalid route')
 const dir=Math.sign(to-from), free=mode==='free'
 return {from,to,mode,weather,hour,express:!!express,dir,current:from,next:express?to:from+dir,
   s:stations[from].s,v:0,notch:0,power:0,brake:1,doors:1,open:true,side:stations[from].side*dir,
   emergency:false,assist:mode==='journey',phase:'boarding',stops:0,elapsed:0,distance:0,penalty:0,leg:0,
   step:1,lights:true,wiper:weather==='rain',radio:true,approach:false,overspeed:false,
   departed:false,perfect:0,skips:0,free,dwell:DWELL,closeAnnounced:false}
}
export const remaining=(r,stations)=>(stations[r.next].s-r.s)*r.dir
export function dashboard(r,stations) {
 const d=remaining(r,stations), speed=r.v*3.6
 const wet=r.weather==='rain'
 const departure=Math.abs(r.s-stations[r.current].s)
 const cruise=wet?140:160, decel=wet?.43:.55
 const atStop=r.phase==='boarding'||r.phase==='complete'||r.phase==='terminus'
 const target=atStop?0:Math.min(cruise,Math.sqrt(2*decel*Math.max(0,d))*3.6)
 const limit=departure<400||d<400?60:cruise
 const signal=atStop||r.emergency?'red':d<2300||speed>limit?'yellow':'green'
 const deadline=Math.abs(stations[r.next].s-stations[r.current].s)/(cruise/3.6)+155
 return {d,speed,target:Math.min(target,limit),limit,signal,deadline}
}
export function setPower(r,n) {
 if(r.emergency||r.doors>0||r.open||r.phase!=='drive')return false
 r.assist=false
 r.notch=clamp(n,-8,8)
 return true
}
export function emergency(r) {
 if(r.emergency&&r.v>.001)return false
 r.emergency=!r.emergency
 r.notch=0
 r.assist=false
 r.step=1
 if(r.emergency){r.brake=1;r.power=0;r.penalty+=100}
 return true
}
export function door(r) {
 if(r.phase!=='boarding'||r.v>0||r.emergency||!r.closeAnnounced||r.dwell<=4)return false
 r.open=!r.open
 return true
}
export function skipApproach(r,stations) {
 if(r.phase!=='drive'||r.mode==='challenge'||r.emergency||remaining(r,stations)<3500)return false
 r.s=stations[r.next].s-r.dir*2600
 r.v=Math.min(r.v,32)
 r.step=1
 r.approach=false
 r.skips++
 return true
}
export function retry(r,stations) {
 if(r.phase!=='missed') return
 r.s=stations[r.next].s-r.dir*850
 r.phase='drive'
 r.v=18
 r.notch=0
 r.step=1
 r.approach=false
 r.emergency=false
 r.penalty+=150
}
export function score(r){
 return Math.max(0,Math.round(r.stops*1000+r.perfect*250-r.penalty))
}
// Advance in small steps even when the simulation is accelerated.
export function tick(r,stations,dt,grade=0,emit=()=>{}) {
 if(['complete','missed'].includes(r.phase))return
 r.doors=clamp(r.doors+(r.open?dt:-dt)/1.85,0,1)
 if(r.phase==='terminus'){
   if(r.doors===1){r.phase='complete';emit('finish')}
   return
 }
 if(r.phase==='boarding'){
   if(r.emergency)return
   r.step=1
   r.dwell=Math.max(0,(r.dwell??DWELL)-dt)
   r.elapsed+=dt
   if(!r.closeAnnounced&&r.dwell<=CLOSE_PA){
     r.closeAnnounced=true
     emit('closing')
   }
   if(r.dwell<=4)r.open=false
   if(r.dwell<1e-7&&r.doors===0&&!r.open){
     r.phase='drive'
     r.leg=0
     r.departed=false
     r.approach=false
     r.notch=r.assist?0:3
     r.brake=0
     emit('ready')
   }
   return
 }
 const {d,speed,target,limit,deadline}=dashboard(r,stations)
 const lead=r.next===15?4100:2400
 if(d<lead+300)r.step=1
 if(d<=lead&&!r.approach){r.approach=true;emit('approach')}
 let command=r.notch/8
 const wet=r.weather==='rain', grip=wet?.83:1
 const drag=.008+.000035*r.v*r.v+grade*9.81
 const tractive=grip*.96/(1+r.v*.018)
 const braking=grip*1.12
 if(r.assist&&!r.emergency) {
   let ref=Math.min(target,limit-1.2)
   if(d>400&&d<1200)ref=Math.min(ref,Math.sqrt(16**2+2*.72*grip*(d-400))*3.6)
   if(d<20)ref=Math.min(ref,Math.max(.9,d*1.2))
   const a=(ref/3.6-r.v)*1.5+drag
   command=clamp(a/(a>0?tractive:braking),-1,1)
   if(d<1.5)command=-1
 }
 if(speed>limit+2&&!r.overspeed){r.overspeed=true;emit('warning')}
 if(speed<=limit)r.overspeed=false
 if(r.overspeed)r.penalty+=dt*2.5
 if(speed>limit+6)command=-1
 else if(speed>limit&&command>0)command=0
 if(r.emergency) command=-1
 const smooth=1-Math.exp(-dt*3.8)
 r.power+=(Math.max(0,command)-r.power)*smooth
 r.brake+=(Math.max(0,-command)-r.brake)*smooth
 const acc=r.emergency?-1.5:r.power*tractive-r.brake*braking-drag
 const v0=r.v
 r.v=clamp(v0+acc*dt,0,48)
 if(v0===0&&command<=0)r.v=0
 if(r.v<.035&&command<=0)r.v=0
 const dist=(v0+r.v)*.5*dt
 r.s+=r.dir*dist
 r.distance+=dist
 r.elapsed+=dt
 r.leg+=dt
 if(!r.departed&&r.v>1)r.departed=true
 const gap=remaining(r,stations)
 if(Math.abs(gap)<=6&&r.v===0){
   r.perfect+=Math.abs(gap)<=2?1:0
   r.error=gap
   if(r.mode==='challenge')r.penalty+=Math.max(0,r.leg-deadline)*2
   r.current=r.next
   r.stops++
   r.step=1
   // Keep the measured stopping point so a manual stop never jumps by up to 6 m.
   r.dwell=DWELL
   r.closeAnnounced=false
   r.approach=false
   r.open=true
   r.side=stations[r.current].side*r.dir
   r.notch=r.power=0
   r.brake=1
   r.emergency=false
   r.overspeed=false
   if(r.current===r.to){r.phase='terminus';emit('terminal')}
   else {r.next+=r.dir;r.phase='boarding';emit('arrive')}
 } else if(gap < -6) {
   if(r.free&&r.next!==r.to){r.current=r.next;r.next+=r.dir;r.approach=false;emit('pass')}
   else {r.phase='missed';r.step=1;r.v=0;emit('missed')}
 }
}
