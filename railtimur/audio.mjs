export class AudioDesk{
 constructor(){
   this.pa=new Audio()
   this.pa.preload='none'
   this.list=[]
   this.pa.onended=()=>this.next()
   this.pa.onerror=()=>{if(this.pa.getAttribute('src'))this.next()}
 }
 unlock(){
   if(!window.AudioContext)return
   if(!this.ctx){
     const c=this.ctx=new AudioContext()
     this.out=c.createGain()
     this.out.gain.value=0
     this.out.connect(c.destination)
     this.engine=this.oscillator(48,'triangle')
     this.motor=this.oscillator(76,'sine')
     const noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate)
     const samples=noise.getChannelData(0)
     for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
     this.rail=c.createBufferSource()
     this.rail.buffer=noise
     this.rail.loop=true
     this.filter=c.createBiquadFilter()
     this.filter.type='lowpass'
     this.roll=c.createGain()
     this.roll.gain.value=0
     this.rail.connect(this.filter).connect(this.roll).connect(this.out)
     this.rail.start()
   }
   this.ctx.resume().catch(()=>{})
 }
 oscillator(f,type){
   const c=this.ctx,osc=c.createOscillator(),gain=c.createGain()
   osc.frequency.value=f;osc.type=type;gain.gain.value=0
   osc.connect(gain).connect(this.out)
   osc.start()
   return {osc,gain}
 }
 volume(v){
   this.level=v
   this.pa.volume=v
   if(this.ctx)this.out.gain.setTargetAtTime(v,this.ctx.currentTime,.035)
 }
 fx(kind){
   if(!this.ctx)return
   const horn=kind==='horn', t=this.ctx.currentTime
   for(const f of horn?[277,349,415]:kind==='warning'?[1040,660]:[625]){
     const {osc,gain}=this.oscillator(f,horn?'sawtooth':'sine')
     gain.gain.setTargetAtTime(horn?.082:.16,t,.02)
     gain.gain.setTargetAtTime(0,t+(horn?.88:.18),.08)
     osc.stop(t+1.45)
   }
 }
 next(){
   this.playing=this.list.shift()
   if(!this.playing)return
   this.pa.src='assets/audio/'+this.playing+'.mp3'
   this.pa.play().catch(()=>{})
 }
 say(name,interrupt=false){
   if(!this.level)return
   if(interrupt)this.clear()
   this.list.push('bell',name,'bell')
   if(!this.playing)this.next()
 }
 clear(){
   this.pa.pause()
   this.list.length=0
   this.playing=null
 }
 pause(){
   this.pa.pause()
   this.ctx?.suspend().catch(()=>{})
 }
 resume(){
   this.unlock()
   if(this.playing)this.pa.play().catch(()=>{})
 }
 update(r){
   if(!this.ctx)return
   const c=this.ctx,t=c.currentTime,v=r.v/45
   const set=(p,x)=>p.setTargetAtTime(x,t,.08)
   set(this.engine.osc.frequency,45+v*120)
   set(this.motor.osc.frequency,66+v*460)
   set(this.engine.gain.gain,.032+.09*v)
   set(this.motor.gain.gain,r.power*.055)
   set(this.filter.frequency,260+v*1150+r.brake*400)
   set(this.roll.gain,.22*v+(r.v>0?r.brake*.15:0)+(r.weather==='rain'?.12:0))
 }
}
