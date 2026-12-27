export class AudioDesk{
 constructor(){
   this.pa=new Audio()
   this.pa.preload='none'
   this.list=[]
   this.effects={}
   for(const name of ['interior','platform','horn']){
     const element=new Audio()
     element.preload='none'
     element.src='assets/audio/'+name+'.mp3'
     element.loop=name!=='horn'
     this.effects[name]=element
   }
   this.speech=window.speechSynthesis
   this.speech?.getVoices()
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
   this.effects.horn.volume=v
   if(!v){
     this.clear()
     for(const x of Object.values(this.effects))x.volume=0
   }
   if(this.ctx)this.out.gain.setTargetAtTime(v,this.ctx.currentTime,.035)
 }
 fx(kind){
   if(kind==='horn'){
     const horn=this.effects.horn
     horn.currentTime=0
     horn.play().catch(()=>{})
     return
   }
   if(!this.ctx)return
   const t=this.ctx.currentTime
   for(const f of kind==='warning'?[1040,660]:[625]){
     const {osc,gain}=this.oscillator(f,'sine')
     gain.gain.setTargetAtTime(.16,t,.02)
     gain.gain.setTargetAtTime(0,t+.18,.08)
     osc.stop(t+1.45)
   }
 }
 next(){
   clearTimeout(this.speechTimer)
   this.playing=this.list.shift()
   if(!this.playing)return
   if(typeof this.playing==='object'){
     const message=this.playing
     const voices=this.speech?.getVoices()||[]
     const voice=voices.find(v=>/^ms[-_]/i.test(v.lang))||voices.find(v=>/^en[-_]/i.test(v.lang))
     if(!voice){this.next();return}
     const line=new SpeechSynthesisUtterance(voice.lang.startsWith('ms')?message.ms:message.en)
     line.voice=voice
     line.lang=voice.lang
     line.volume=this.level
     line.rate=.92
     const done=()=>{if(this.playing===message)this.next()}
     line.onend=line.onerror=done
     this.speechTimer=setTimeout(()=>{if(this.playing===message){this.speech.cancel();done()}},8500)
     this.speech.speak(line)
     return
   }
   this.pa.src='assets/audio/'+this.playing+'.mp3'
   this.pa.play().catch(()=>{})
 }
 say(name,interrupt=false,line=null){
   if(!this.level)return
   if(interrupt)this.clear()
   if(name==='welcome')this.list.push(name)
   else this.list.push('bell',...line?[line]:[],name,'bell')
   if(!this.playing)this.next()
 }
 clear(){
   clearTimeout(this.speechTimer)
   const speaking=typeof this.playing==='object'&&this.playing
   this.pa.pause()
   this.list.length=0
   this.playing=null
   if(speaking){this.speech?.cancel();this.speech?.resume()}
 }
 pause(){
   this.pa.pause()
   for(const effect of Object.values(this.effects))effect.pause()
   if(this.playing&&typeof this.playing==='object'){
     clearTimeout(this.speechTimer)
     this.speech?.pause()
   }
   this.ctx?.suspend().catch(()=>{})
 }
 resume(){
   this.unlock()
   if(this.playing&&typeof this.playing==='object'){
     this.speech?.resume()
     const current=this.playing
     this.speechTimer=setTimeout(()=>{if(this.playing===current){this.speech.cancel();this.next()}},8500)
   }else if(this.playing&&this.pa.paused)this.pa.play().catch(()=>{})
 }
 update(r,camera=0,tunnel=0,gap=Infinity){
   const inside=camera===2||camera===0
   const moving=Math.min(1,r.v/6)
   const arrival=Math.max(0,Math.min(1,(650-gap)/280))
   const gain=this.level*moving*(this.playing?.32:1)
   for(const key of ['interior','platform']){
     const s=this.effects[key],station=key==='platform'
     s.volume=Math.min(1,gain*(station?arrival*(inside?.24:.56):(inside?.84:.25))*(1+.18*tunnel))
     if(s.volume>.002){
       if(s.paused){
         if(station&&s.currentTime<1)s.currentTime=70
         s.play().catch(()=>{})
       }
       s.playbackRate=Math.min(1.1,.78+r.v*.007)
     }else if(!s.paused){s.pause();if(station)s.currentTime=0}
   }
   if(!this.ctx)return
   const c=this.ctx,t=c.currentTime,v=r.v/45
   const set=(p,x)=>p.setTargetAtTime(x,t,.08)
   set(this.engine.osc.frequency,45+v*120)
   set(this.motor.osc.frequency,66+v*460)
   set(this.engine.gain.gain,.014+.039*v)
   set(this.motor.gain.gain,r.power*.032)
   set(this.filter.frequency,260+v*850+r.brake*400+350*tunnel)
   set(this.roll.gain,.1*v+.18*tunnel*v+(r.v>0?r.brake*.12:0)+(r.weather==='rain'?.12*(1-tunnel):0))
 }
}
