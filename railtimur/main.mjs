import {World,request} from './world.mjs'
import {AudioDesk} from './audio.mjs'
import {createRun,clamp,door,emergency,setPower,dashboard,tick,retry,skipApproach,score,DWELL,departureClip} from './sim.mjs'
import {TrainFront,TrainTrack,TrainHighSpeed,Play,ChevronRight,Map,Compass,Trophy,Settings,UserRound,Languages,Volume2,VolumeX,Maximize,Minimize,LogOut,Info,Sun,CloudRain,CloudFog,X,ArrowRight,ArrowLeftRight,Clock3,CalendarDays,Pause,Camera,Lightbulb,Droplets,Radio,ShieldCheck,DoorOpen,Megaphone,OctagonAlert,Plus,Minus,FastForward,SkipForward,RotateCcw,CircleHelp,Flag,Check,LockKeyhole,ChevronsRight,Route,Star,Medal,Mountain,MapPin,Save,Sunrise,Moon,Timer} from 'lucide'
const $=sel=>document.querySelector(sel)
const icon=(paths,size=20)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths.map(([k,attrs])=>'<'+k+' '+Object.entries(attrs).map(([a,b])=>a+'="'+b+'"').join(' ')+'/>').join('')+'</svg>'
const menu=$('#menu'),hud=$('#hud'),canvas=$('#scene'),panel=$('#panel'),loading=$('#loading'),toast=$('#toast')
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem('rail-v1:'+k))??fallback}catch{return fallback}}
const store=(k,v)=>{try{localStorage.setItem('rail-v1:'+k,JSON.stringify(v))}catch{if(!seenStorageError)notify(t('Simpanan tempatan tidak tersedia','Local save unavailable'));seenStorageError=true}}
let seenStorageError=false
let prefs={lang:'ms',quality:navigator.deviceMemory<=4?'low':'auto',volume:.65,mute:false,camera:0,...read('prefs',{})}
let profile={meters:0,seconds:0,trips:0,stops:0,perfect:0,challenges:0,top:0,...read('profile',{})}
let saved=read('save',null)
let route,stations,world,run,paused=false,cam=0,screen='',back='',last=0,frameID,loadID=0
const audio=new AudioDesk()
const t=(ms,en)=>prefs.lang==='ms'?ms:en
const names=i=>i===0?'Gombak':stations[i].name
const km=m=>(m/1000).toFixed(1)+' km'
const dist=m=>m>999?km(m):Math.max(0,Math.round(m))+' m'
const pad=n=>String(n).padStart(2,'0')
const time=sec=>pad(Math.floor(sec/3600)%24)+':'+pad(Math.floor(sec/60)%60)+':'+pad(Math.floor(sec)%60)
const volume=()=>prefs.mute?0:prefs.volume
const modeText=mode=>({journey:t('Perjalanan baharu','New journey'),free:t('Pemanduan bebas','Free roam'),challenge:t('Mod cabaran','Challenge mode')})[mode]
const weatherText=w=>({clear:t('Cerah','Clear'),rain:t('Hujan','Rain'),mist:t('Berkabus','Fog')})[w]
const weatherIcon={clear:Sun,rain:CloudRain,mist:CloudFog}
const cameraText=()=>[t('Kokpit','Cockpit'),t('Luar tren','Exterior'),t('Penumpang','Passenger'),t('Udara','Aerial'),t('Bumbung','Roof')]
const rank=()=>profile.trips>=20?t('Jurutera utama','Master engineer'):profile.trips>=5?t('Pemandu kanan','Senior driver'):profile.trips?t('Pemandu','Driver'):t('Pelatih','Trainee')
const level=()=>1+Math.floor(profile.stops/3)
const btn=(key,label,ic,cls='',extra='')=>`<button data-act="${key}" class="${cls}" ${extra}>${ic?icon(ic):''}<span>${label}</span></button>`
const tool=(key,title,ic,cls='')=>`<button class="tool ${cls}" aria-label="${title}" title="${title}" data-act="${key}">${icon(ic)}</button>`
const select=(id,values,value)=>`<select id="${id}">${values.map(([k,v])=>`<option value="${k}" ${k==value?'selected':''}>${v}</option>`).join('')}</select>`
const field=(label,control)=>`<label><small>${label}</small>${control}</label>`
const row=(label,value)=>`<div class="row"><span>${label}</span><strong>${value}</strong></div>`
let trip={mode:'journey',from:0,to:15,weather:'clear',hour:9,express:false}
let toastTimer
function notify(message,delay=3600){
 toast.textContent=message
 toast.hidden=false
 clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>toast.hidden=true,delay)
}
function updateTime(){
 const node=$('#clock')
 if(node)node.textContent=new Intl.DateTimeFormat(t('ms-MY','en-GB'),{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date())+' MYT'
}
function drawMenu(){
 document.documentElement.lang=prefs.lang
 const actions=[
  ['journey',modeText('journey'),Play],
  ['continue',t('Sambung perjalanan','Continue journey'),RotateCcw],
  ['free',modeText('free'),Compass],
  ['route',t('Pilih laluan','Route selection'),Map],
  ['train',t('Pilih tren','Train selection'),TrainFront],
  ['challenge',modeText('challenge'),Trophy],
  ['settings',t('Tetapan','Settings'),Settings]
 ]
 if(saved)actions.unshift(...actions.splice(1,1))
 const a=saved?.from??trip.from,b=saved?.to??trip.to
 const len=Math.abs(stations[a].s-stations[b].s)
 menu.innerHTML=`<div class="home">
  <header class="identity">
   <div class="wordmark"><i>${icon(TrainHighSpeed,54)}</i><h1>RAIL<span>TIMUR</span></h1></div>
   <p>ECRL <b></b> TRAIN SIMULATOR</p>
  </header>
  <button data-act="profile" class="driver glass"><i>${icon(UserRound,23)}</i>
   <span><small>${t('Profil pemandu','Driver profile')}</small><b>${rank()}</b></span>
   <em>LV ${pad(level())}</em>${icon(ChevronRight,16)}
  </button>
  <nav>${actions.map(([key,title,ic],i)=>`<button data-act="${key}" class="item ${i===0?'primary':''}" ${key==='continue'&&!saved?'disabled':''}>${icon(ic,23)}<span>${title}</span>${key==='continue'&&!saved?icon(LockKeyhole,15):icon(ChevronRight,18)}</button>`).join('')}</nav>
  <button data-act="route" class="routeTag">
    <small>${icon(TrainTrack,16)} ${t('Laluan Pantai Timur','East Coast Rail Link')}</small>
    <strong>${names(a)} ${icon(ArrowRight,24)} ${names(b)}</strong>
    <span>${km(len)} <i></i> ${Math.abs(a-b)+1} ${t('stesen','stations')}</span>
  </button>
  <footer>
    <div>${icon(Clock3,17)} <span id="clock"></span></div>
    <div>${icon(weatherIcon[trip.weather],18)} ${weatherText(trip.weather)}</div>
    <span class="version">V1.1</span><span class="spacer"></span>
    ${btn('language',t('Bahasa Melayu','English'),Languages,'language')}
    ${tool('mute',t('Audio','Audio'),volume()?Volume2:VolumeX)}
    ${tool('fullscreen',t('Skrin penuh','Full screen'),document.fullscreenElement?Minimize:Maximize)}
    ${tool('about',t('Kredit','Credits'),Info)}
    ${tool('exit',t('Keluar','Exit game'),LogOut)}
  </footer>
 </div>`
 updateTime()
}
setInterval(updateTime,15000)
function modal(id,title,body,cap='RAILTIMUR  /  ECRL',close=true){
 screen=id
 panel.innerHTML=`<div class="panelhead"><div><small>${cap}</small><h2>${title}</h2></div>${close?tool('close',t('Tutup','Close'),X):''}</div><div class="panelbody">${body}</div>`
 if(!panel.open)panel.showModal()
 panel.scrollTop=0
}
function close(){
 screen=''
 if(panel.open)panel.close()
}
function dismiss(){
 if(['finish','missed','error'].includes(screen))return
 if(screen==='pause')resume()
 else if(run)pause()
 else if(back==='setup'&&screen==='train'){back='';setup()}
 else {back='';close()}
}
function profilePanel(){
 const badges=[
  [profile.stops>0,t('Hentian pertama','First stop')],
  [profile.perfect>0,t('Tepat dalam 2 m','Within 2 m')],
  [profile.meters>=100000,'100 km'],
  [profile.challenges>0,t('Lulus cabaran','Challenge complete')],
  [profile.trips>=5,t('5 perjalanan','5 journeys')],
  [profile.endToEnd,t('Gombak – Kota Bharu','Gombak – Kota Bharu')]
 ]
 modal('profile',rank()+' • LV '+pad(level()),
  row(t('Jarak dipandu','Distance driven'),km(profile.meters))+
  row(t('Masa simulasi','Simulation time'),Math.floor(profile.seconds/3600)+' h '+Math.floor(profile.seconds/60)%60+' min')+
  row(t('Perjalanan selesai','Journeys completed'),profile.trips)+
  row(t('Hentian tepat','Precision stops'),profile.perfect)+
  row(t('Skor cabaran terbaik','Best challenge score'),profile.top)+
  `<h3>${t('Pencapaian','Achievements')} · ${badges.filter(x=>x[0]).length}/6</h3><div class="badges">${badges.map(([done,name])=>'<div class="'+(done?'earned':'')+'">'+icon(done?Medal:LockKeyhole,17)+name+'</div>').join('')}</div>`,t('Profil pemandu','Driver profile'))
}
function setup(){
 const opts=stations.map((s,i)=>[i,pad(i+1)+'  ·  '+names(i)])
 const modes={journey:t('Tren bertolak selepas 2 minit. Bantuan pemandu mengurus setiap hentian. Tekan A atau pilih kuasa untuk mengambil alih.','The train departs after 2 minutes. Driver assist handles each stop. Press A or select power to take over.'),free:t('Pandu ikut rentak sendiri. Stesen perantaraan boleh dilalui tanpa berhenti.','Drive at your own pace. Intermediate stops are optional.'),challenge:t('Pandu secara manual mengikut masa. Kelajuan berlebihan, brek kecemasan dan kelewatan mengurangkan skor.','Drive manually against the clock. Speeding, emergency braking and delays reduce your score.')}
 const n=Math.abs(trip.from-trip.to)
 const len=Math.abs(stations[trip.from].s-stations[trip.to].s)
 const stops=trip.express?1:n
 const times=[[7,t('Subuh','Dawn')],[9,t('Pagi','Morning')],[14,t('Tengah hari','Afternoon')],[18.4,t('Senja','Sunset')],[21,t('Malam','Night')]]
 const list=Array.from({length:n+1},(_,i)=>trip.from+Math.sign(trip.to-trip.from)*i)
 modal('setup',modeText(trip.mode),`
 <p>${modes[trip.mode]}</p>
 <div class="pair stations">${field(t('Dari','From'),select('from',opts,trip.from))}${tool('swap',t('Tukar arah','Reverse route'),ArrowLeftRight)}${field(t('Ke','To'),select('to',opts,trip.to))}</div>
 <div class="pair">${field(t('Waktu','Time'),select('hour',times,trip.hour))}${field(t('Cuaca','Weather'),select('weather',Object.keys(weatherIcon).map(k=>[k,weatherText(k)]),trip.weather))}</div>
 <div class="pair">${field(t('Perkhidmatan','Service'),select('service',[[0,t('Semua stesen','All stops')],[1,t('Ekspres','Express')]],+trip.express))}${field(t('Tren','Train'),btn('train','ECRL • 6 '+t('gerabak','cars'),TrainFront,'choose'))}</div>
 <details><summary>${icon(Route,18)} ${km(len)} &nbsp; · &nbsp; ${stops} ${t('hentian','stops')} &nbsp; · &nbsp; ~${Math.round(len/(trip.weather==='rain'?2100:2420)+stops*3.9)} min ${icon(ChevronRight,16)}</summary>
 <div class="itinerary">${list.filter((_,i)=>!trip.express||!i||i===n).map(i=>row(stations[i].name,km(Math.abs(stations[i].s-stations[trip.from].s)))).join('')}</div></details>
 ${btn('start',t('Mula memandu','Start driving'),Play,'primary wide')}
 `,t('Pilihan laluan','Route selection'))
}
function trainPanel(){
 modal('train',t('Pilih tren','Train selection'),`<div class="trainpic"><strong>ECRL <small>EMU • 01</small></strong></div>`+
 row(t('Gerabak','Coaches'),6)+row(t('Panjang','Length'),'150 m')+row(t('Tempat duduk','Seats'),400)+
 row(t('Had simulasi','Simulation limit'),'160 km/h')+
 field(t('Kamera permulaan','Starting camera'),select('camera',cameraText().map((v,i)=>[i,v]),prefs.camera))+
 btn('useTrain',t('Gunakan tren ini','Use this train'),Check,'wide primary'))
}
function settings(){
 modal('settings',t('Tetapan','Settings'),`
 ${field(t('Bahasa','Language'),select('lang',[['ms','Bahasa Melayu'],['en','English']],prefs.lang))}
 ${field(t('Grafik','Graphics'),select('quality',[['auto',t('Automatik','Automatic')],['low',t('Ringan','Performance')],['high',t('Tinggi','High')]],prefs.quality))}
 ${field(t('Kelantangan','Volume')+' <output>'+Math.round(volume()*100)+'%</output>',`<input type="range" id="volume" min="0" max="100" value="${volume()*100}">`)}
 ${btn('help',t('Panduan kawalan','Control guide'),CircleHelp,'wide')}
 ${btn('close',t('Selesai','Done'),Check,'wide primary')}`)
}
function help(){
 modal('help',t('Panduan memandu','Driving guide'),`
 <p>${t('Tren menunggu 2 minit di setiap stesen sebelum pintu tertutup dan tren bertolak secara automatik. Di destinasi akhir, tren kekal berhenti.','The train waits two minutes at each station. Doors close and departure is automatic. At the final stop the train stays put.')}</p>
 <p>${t('Gunakan + untuk menambah kuasa, 0 untuk meluncur dan − untuk membrek. Berhenti dalam jarak 6 m. Bantuan pemandu mengawal kelajuan dan hentian. Lepaskan brek kecemasan apabila berhenti untuk menyambung kira detik.','Use + for power, 0 to coast and − to brake. Stop within 6 m. Driver assist controls speed and stopping. Release the emergency brake at rest to resume the countdown.')}</p>
 ${[['D',t('Pintu','Doors')],['↑ / ↓',t('Kuasa / brek','Power / brake')],['0',t('Neutral','Coast')],['Space',t('Brek kecemasan','Emergency brake')],['A',t('Bantuan pemandu','Driver assist')],['C',t('Tukar kamera','Switch camera')],['H / L / W',t('Hon / lampu / pengelap','Horn / lights / wiper')],['R / T',t('Radio / gandaan masa','Radio / time scale')],['Esc',t('Jeda','Pause')]].map(([k,v])=>row(v,k)).join('')}
 <p>${t('Seret pemandangan untuk melihat sekeliling. Ketik dua kali untuk tetapkan semula kamera.','Drag the view to look around. Double-tap to reset the camera.')}</p>
 ${btn('close',t('Faham','Got it'),Check,'wide primary')}`)
}
function about(){
 modal('about','Railtimur 1.1',`<p>${t('Simulasi bebas untuk hiburan. Stesen, had kelajuan, isyarat dan fizik ialah anggaran permainan.','Independent entertainment simulation. Stations, speed limits, signals and physics are approximations for gameplay.')}</p>
 ${row(t('Jarak rujukan','Reference extent'),'523 km')}${row(t('Landasan dipetakan','Mapped line'),'518.518 km')}${row(t('Stesen','Stations'),16)}
 <p>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · ODbL 1.0<br>Copernicus DEM • ESA WorldCover</p>
 <p>${t('Tumbuhan','Vegetation')} · <a href="assets/plants.txt" target="_blank">deni_spa, Nicholas-3D, Pasha</a></p>
 <div class="links"><a href="assets/credits.txt" target="_blank">${t('Kredit data','Data credits')}</a><a href="assets/alignment.json" download>${t('Data laluan','Route data')}</a><a href="assets/licenses.txt" target="_blank">${t('Lesen','Licenses')}</a></div>`)
}
function hudLayout(){
 const shortcut=(k,v,ic)=>btn(k,v,ic,'shortcut')
 hud.innerHTML=`<div class="hudtop">
 <div class="glass bar">
 ${tool('pause',t('Jeda','Pause'),Pause)}
 ${shortcut('cam',t('Kamera','Camera'),Camera)}
 ${shortcut('lights',t('Lampu','Lights'),Lightbulb)}
 ${shortcut('wiper',t('Pengelap','Wiper'),Droplets)}
 ${shortcut('radio','Radio',Radio)}
 ${run.mode==='challenge'?'':shortcut('assist',t('Bantuan','Assist'),ShieldCheck)}
 ${shortcut('faster','1×',FastForward)}
 ${run.mode==='challenge'?'':tool('skip',t('Lompat ke 2.6 km sebelum stesen','Jump to 2.6 km before stop'),SkipForward)}
 ${tool('help',t('Panduan','Help'),CircleHelp)}
 </div></div>
 <div class="glass next"><small><i id="aspect"></i><span id="where"></span></small><b id="station"></b><div><span id="distance"></span><span id="now"></span></div><div class="progress"><i id="progress"></i></div></div>
 <div id="task" class="glass"></div>
 <div class="desk">
 <div class="glass gauge">
 <div class="dial"><strong id="speed">0</strong><small>km/h</small></div>
 <div class="limits"><small>${t('Had','Limit')} <b id="limit"></b></small><small>${t('Sasaran','Target')} <b id="target"></b></small><small>BP <b id="bp"></b></small></div>
 </div>
 <div class="glass switches">
 ${btn('doors',t('Pintu','Doors'),DoorOpen)}
 ${btn('horn',t('Hon','Horn'),Megaphone)}
 ${btn('emergency',t('Kecemasan','Emergency'),OctagonAlert,'danger')}
 </div>
 <div class="glass lever">
 ${tool('less',t('Kurang kuasa / brek','Reduce power / brake'),Minus)}
 <button data-act="zero"><small id="leverName"></small><strong id="notch"></strong><span id="power"></span></button>
 ${tool('more',t('Tambah kuasa','Increase power'),Plus)}
 </div>
 </div>`
 refreshHUD()
}
const content=(sel,value)=>{const n=$(sel);if(n&&n.textContent!==String(value))n.textContent=value}
const action=k=>hud.querySelector('[data-act="'+k+'"]')
function refreshHUD(){
 const r=run,d=dashboard(r,stations)
 const waiting=r.phase==='boarding',terminal=r.phase==='terminus'||r.phase==='complete'
 const countdown=time(Math.ceil(r.dwell??DWELL)).slice(3)
 const needsBrake=d.speed>d.target+4&&d.d<2200
 content('#speed',Math.round(d.speed))
 content('#limit',d.limit)
 content('#target',Math.round(d.target))
 content('#bp',(5-1.7*r.brake).toFixed(1))
 content('#station',names(waiting?r.current:r.next))
 content('#distance',waiting?('→ '+names(r.next)):dist(d.d))
 content('#where',terminal?t('Destinasi akhir','Final stop'):waiting?t('Di platform','At platform'):r.approach?t('Menghampiri','Approaching'):t('Stesen seterusnya','Next station'))
 content('#now',waiting?countdown:r.mode==='challenge'?((r.leg>d.deadline?'+':'')+time(Math.abs(d.deadline-r.leg)).slice(3)):time(r.hour*3600+r.elapsed))
 $('#aspect').className=d.signal
 $('#progress').style.width=100*clamp(terminal?1:waiting?(r.dwell??DWELL)/DWELL:1-d.d/Math.abs(stations[r.next].s-stations[r.current].s||1),0,1)+'%'
 const dial=$('.dial')
 dial.style.setProperty('--angle',Math.min(270,d.speed*1.5)+'deg')
 dial.classList.toggle('over',r.overspeed)
 content('#leverName',r.emergency?'SOS':r.assist?'AUTO':r.notch>0?t('Kuasa','Power'):r.notch<0?t('Brek','Brake'):t('Neutral','Coast'))
 content('#notch',r.emergency?'EB':r.assist?Math.round((r.power-r.brake)*100)+'%':(r.notch>0?'+':'')+r.notch)
 $('#power').style.width=Math.abs(r.power-r.brake)*100+'%'
 $('#power').style.background=r.brake>r.power?'#ff9368':'var(--aqua)'
 for(const k of ['radio','lights','wiper','assist','emergency'])action(k)?.classList.toggle('on',!!r[k])
 action('doors').classList.toggle('on',r.open||r.doors>0)
 content('[data-act="doors"] span',r.open?(r.doors<1?t('Membuka','Opening'):t('Terbuka','Open')):r.doors>0?t('Menutup','Closing'):t('Tertutup','Closed'))
 content('[data-act="faster"] span',r.step+'×')
 if(action('skip'))action('skip').disabled=d.d<3500||waiting||r.emergency
 let note=''
 if(!world.readyForRun(r))note=t('Memuatkan landasan…','Loading track…')
 else if(r.emergency)note=r.v>0?t('Brek kecemasan aktif','Emergency brake applied'):t('Tekan kecemasan untuk lepaskan brek','Press emergency to release')
 else if(terminal)note=t('Tiba di ','Arrived at ')+names(r.current)
 else if(waiting)note=(r.doors>0&&!r.open?t('Pintu sedang ditutup','Closing doors'):t('Bertolak automatik','Auto departure'))+'  •  '+countdown
 else if(!r.assist&&r.v===0&&r.notch<=0)note=t('Tekan + untuk bergerak','Press + to move')
 else if(r.overspeed)note=t('Had kelajuan • ATP aktif','Speed limit • ATP active')
 else if(needsBrake&&!r.assist)note=t('Brek sekarang','Brake now')+'  •  '+dist(d.d)
 else if(d.d<350)note=t('Penanda berhenti','Stop marker')+'  •  '+dist(d.d)
 else if(r.assist)note=t('Bantuan pemandu aktif','Driver assist active')
 content('#task',note)
 $('#task').hidden=!note
 $('#task').classList.toggle('urgent',r.emergency||r.overspeed||needsBrake&&!r.assist)
}
function save(){
 if(!run)return
 if(run.phase!=='complete'&&run.phase!=='missed'){
   saved={...run,cam}
   store('save',saved)
 }
 store('profile',profile)
}
function soundEvent(e){
 const r=run
 if(e==='closing'&&r.radio)audio.say('close',true)
 if(e==='ready'||e==='pass'||e==='missed')audio.clear()
 if(e==='approach'){
   const name=stations[r.next].name
   notify(t('Tren sedang menghampiri ','Now approaching ')+name,8500)
   if(r.radio)audio.say(r.next===15?'final':'approach',true,r.next===15?null:{ms:'Stesen seterusnya, '+name+'.',en:'Next station, '+name+'.'})
 }
 if(e==='warning')audio.fx('warning')
 if(e==='arrive'||e==='terminal'){
   profile.stops++
   if(Math.abs(r.error)<=2)profile.perfect++
   const name=stations[r.current].name
   notify(t('Selamat tiba di ','Welcome to ')+name,7200)
   if(r.radio)audio.say('reminder',true,{ms:'Selamat tiba di '+name+'.',en:'Welcome to '+name+'.'})
 }
 if(e==='finish'){
   profile.trips++
   if(r.mode==='challenge'){profile.challenges++;profile.top=Math.max(profile.top,score(r))}
   if(Math.abs(r.from-r.to)===15&&!r.skips)profile.endToEnd=true
   saved=null
   store('save',null)
 }
 if(['ready','arrive','finish','closing','approach','terminal'].includes(e))save()
}
let prevHUD=0,prevSave=0,slow=0
function frame(now){
 if(!run||paused)return
 const r=run
 const wallTime=Math.max(0,(now-last)/1000)
 const dt=Math.min(.32,wallTime)
 if(now-last>65)slow++
 else slow=Math.max(0,slow-1)
 if(slow>32&&prefs.quality==='auto'&&world.dynamicScale>.61){
   world.dynamicScale=Math.max(.6,world.dynamicScale-.15)
   world.resize()
   slow=0
 }
 last=now
 const meters=r.distance,seconds=r.elapsed
 const grade=world.grade(r)
 let delta=world.readyForRun(r)?(r.phase==='boarding'?Math.min(wallTime,DWELL):dt*r.step):0
 while(delta>0){
   const step=Math.min(.05,delta)
   tick(r,stations,step,grade,soundEvent)
   delta-=step
 }
 profile.meters+=r.distance-meters
 profile.seconds+=r.elapsed-seconds
 try{world.render(r,cam,dt)}catch(err){fail(err);return}
 if(now-prevHUD>85){refreshHUD();audio.update(r,cam,world.tunnel,dashboard(r,stations).d);prevHUD=now}
 if(now-prevSave>5000){save();prevSave=now}
 if(r.phase==='complete'||r.phase==='missed'){result();return}
 frameID=requestAnimationFrame(frame)
}
function result(){
 paused=true
 save()
 const r=run
 if(r.phase==='missed'){
   audio.pause()
   modal('missed',t('Terlepas platform','Missed platform'),`<p>${t('Berhenti dalam jarak 6 m dari penanda. Cuba semula dari 850 m sebelum stesen.','Stop within 6 m of the marker. Try again from 850 m out.')}</p>`+btn('retry',t('Cuba semula','Try again'),RotateCcw,'wide primary')+btn('home',t('Menu utama','Main menu'),TrainFront,'wide'),names(r.next),false)
 } else {
   audio.update(r)
   modal('finish',t('Perjalanan selesai','Journey complete'),
   row(t('Jarak dipandu','Distance driven'),km(r.distance))+row(t('Masa','Time'),time(r.elapsed))+
   row(t('Hentian tepat','Precision stops'),r.perfect+' / '+r.stops)+
   row(t('Skor','Score'),score(r))+
   btn('home',t('Menu utama','Main menu'),Trophy,'primary wide'),names(r.from)+' → '+names(r.to),false)
 }
}
function pause(){
 if(!run)return
 paused=true
 cancelAnimationFrame(frameID)
 audio.pause()
 save()
 modal('pause',t('Dijeda','Paused'),
 row(t('Jarak dipandu','Distance driven'),km(run.distance))+
 row(t('Masa simulasi','Simulation time'),time(run.elapsed))+
 btn('resume',t('Teruskan','Resume'),Play,'primary wide')+
 btn('help',t('Panduan','Controls'),CircleHelp,'wide')+
 btn('settings',t('Tetapan','Settings'),Settings,'wide')+
 btn('home',t('Simpan & keluar','Save and exit'),Save,'wide'),
 names(run.from)+' → '+names(run.to))
}
function resume(){
 close()
 paused=false
 audio.resume()
 last=performance.now()
 prevHUD=0
 frameID=requestAnimationFrame(frame)
}
function home(){
 loadID++
 cancelAnimationFrame(frameID)
 if(run&&run.phase!=='complete')save()
 audio.clear()
 audio.pause()
 run=null
 close()
 world?.clear()
 hud.hidden=canvas.hidden=loading.hidden=toast.hidden=true
 menu.hidden=false
 drawMenu()
}
function fail(e){
 console.error(e)
 paused=true
 cancelAnimationFrame(frameID)
 loading.hidden=true
 audio.pause()
 modal('error',t('Gagal memuatkan permainan','Unable to load game'),`<p>${t('Semak sambungan dan pastikan WebGL 2 serta pecutan grafik diaktifkan.','Check your connection and enable WebGL 2 and hardware acceleration.')}</p><p id="reason"></p>`+btn('reload',t('Muat semula','Reload'),RotateCcw,'wide primary')+(stations?btn('home',t('Menu utama','Main menu'),TrainFront,'wide'):''),'RAILTIMUR',false)
 $('#reason').textContent=e.message
}
async function start(existing){
 close()
 const id=++loadID
 const r=existing?{dwell:DWELL,closeAnnounced:false,...saved}:createRun(trip,stations)
 paused=true
 audio.unlock()
 audio.volume(volume())
 menu.hidden=true
 loading.hidden=false
 loading.innerHTML=`<div class="loadblock"><small>ECRL  /  ${modeText(r.mode)}</small><h2>${names(r.from)} ${icon(ArrowRight,30)} ${names(r.to)}</h2><div class="loadbar"><i></i></div><div class="loadstatus"><span id="stage"></span><b id="percent"></b></div><p>${t('Tren bertolak secara automatik selepas 2 minit di stesen. Tekan ↑ untuk tambah kuasa dan ↓ untuk membrek.','The train departs automatically after 2 minutes at each station. Press ↑ for power and ↓ to brake.')}</p>${btn('cancelLoad',t('Batal','Cancel'),X,'cancel')}</div>`
 const progress=(n,msg)=>{
   if(id!==loadID)return
   $('.loadbar i').style.width=n+'%'
   content('#percent',n+'%')
   content('#stage',msg)
 }
 try{
   progress(8,t('Menyediakan tren','Preparing train'))
   if(!world?.train){
     world=new World(canvas,route,(key,err)=>{
       console.warn(key,err)
       if(run&&key.startsWith('land/r'))notify(t('Memuat semula landasan…','Reloading track…'))
     })
     await world.init()
   }
   if(id!==loadID)return
   const label=t('Memuatkan landasan dan stesen','Loading track and stations')
   progress(42,label)
   await world.prepare(r,prefs.quality,x=>progress(Math.round(42+53*x),label))
   if(id!==loadID)return
   cam=existing?(r.cam??0):prefs.camera
   world.resetView()
   progress(100,t('Bersedia','Ready'))
   world.render(r,cam,0)
   run=r
   hudLayout()
   loading.hidden=true
   canvas.hidden=hud.hidden=false
   if(!existing&&r.radio)audio.say(departureClip(r),true)
   if(existing&&r.radio&&r.phase==='boarding'&&r.dwell>DWELL-2)audio.say(r.stops?'reminder':departureClip(r),true)
   save()
   resume()
 }catch(e){if(id===loadID)fail(e)}
}
function drive(k){
 const r=run
 if(!r||paused)return
 if(k==='cam'){
   cam=(cam+1)%5
   world.resetView()
   notify(cameraText()[cam],1500)
 } else if(k==='doors'){
   if(!door(r))notify(r.phase==='boarding'?t('Pintu dikawal oleh pemasa stesen','Doors controlled by station timer'):t('Pintu hanya dibuka apabila berhenti di platform','Doors only open when stopped at the platform'))
 } else if(k==='assist'&&r.mode!=='challenge'&&!r.emergency){
   r.assist=!r.assist
   r.notch=0
   notify(r.assist?t('Bantuan pemandu aktif','Driver assist on'):t('Kawalan manual','Manual control'))
 } else if(k==='more'||k==='less'||k==='zero'){
   if(!setPower(r,k==='zero'?0:r.notch+(k==='more'?1:-1)))notify(r.emergency?t('Lepaskan brek kecemasan dahulu','Release emergency brake first'):t('Tunggu kira detik sebelum bertolak','Wait for the departure countdown'))
 } else if(k==='emergency'){
   if(emergency(r)&&r.emergency&&r.radio)audio.say('emergency',true)
 } else if(k==='faster'){
   if(r.phase==='drive'&&!r.approach&&!r.emergency)r.step=r.step>=16?1:r.step*2
   else notify(t('Gandaan masa tersedia semasa perjalanan jauh','Time scale available between stations'))
 }else if(k==='skip'){
   if(skipApproach(r,stations))notify(t('Menghampiri stesen','Approaching station'))
 }else if(['radio','lights','wiper'].includes(k)){
   r[k]=!r[k]
   if(k==='radio'&&!r.radio)audio.clear()
 }else if(k==='horn')audio.fx('horn')
 else if(k==='pause')pause()
 refreshHUD()
}
function chooseMode(mode){
 trip.mode=mode
 setup()
}
function updatePrefs(){
 store('prefs',prefs)
 audio.volume(volume())
 if(run){
   world.quality=prefs.quality
   world.lastStream=-1e6
   world.resize()
   hudLayout()
 }else drawMenu()
}
async function fullscreen(){
 try{
   if(document.fullscreenElement)await document.exitFullscreen()
   else{
     await document.documentElement.requestFullscreen()
     if(matchMedia('(pointer:coarse)').matches)await window.screen.orientation?.lock?.('landscape').catch(()=>{})
   }
 }catch{notify(t('Skrin penuh tidak tersedia','Full screen unavailable'))}
}
const actions={
 journey:()=>chooseMode('journey'),route:()=>chooseMode('journey'),free:()=>chooseMode('free'),challenge:()=>chooseMode('challenge'),
 start:()=>start(false),continue:()=>saved&&start(true),cancelLoad:home,
 swap:()=>{[trip.from,trip.to]=[trip.to,trip.from];setup()},
 profile:profilePanel,about,settings,close:dismiss,
 train:()=>{back=screen;trainPanel()},
 useTrain:()=>{back='';setup()},
 help:()=>{if(run&&!paused)pause();help()},
 language:()=>{prefs.lang=t('en','ms');updatePrefs()},
 mute:()=>{prefs.mute=!prefs.mute;if(!prefs.volume){prefs.volume=.65;prefs.mute=false}updatePrefs()},
 fullscreen,home,resume,retry:()=>{retry(run,stations);resume()},
 reload:()=>location.reload(),
 exit:()=>modal('exit',t('Keluar dari game?','Leave game?'),btn('leave',t('Ke halaman utama','Go to homepage'),LogOut,'primary wide')+btn('close',t('Batal','Cancel'),X,'wide')),
 leave:()=>location.assign('../')
}
document.addEventListener('click',e=>{
 const el=e.target.closest('button[data-act]')
 if(!el||el.disabled)return
 const key=el.dataset.act
 if(Object.hasOwn(actions,key))actions[key]()
 else drive(key)
})
panel.addEventListener('change',e=>{
 const {id,value}=e.target
 if(['from','to','weather','hour','service'].includes(id)){
   const old=trip[id]
   if(id==='service')trip.express=!!Number(value)
   else trip[id]=id==='weather'?value:Number(value)
   if(trip.from===trip.to)trip[id==='from'?'to':'from']=old
   drawMenu()
   setup()
 }
 if(['quality','lang','camera'].includes(id)){
   prefs[id]=id==='camera'?Number(value):value
   updatePrefs()
   if(screen==='settings')settings()
 }
})
panel.addEventListener('input',e=>{
 if(e.target.id==='volume'){
   prefs.mute=false
   prefs.volume=+e.target.value/100
   content('output',e.target.value+'%')
   updatePrefs()
 }
})
panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
document.addEventListener('keydown',e=>{
 if(panel.open||!run||paused)return
 const keys={ArrowUp:'more',ArrowDown:'less',KeyD:'doors',Space:'emergency',KeyA:'assist',KeyC:'cam',KeyH:'horn',KeyL:'lights',KeyW:'wiper',KeyR:'radio',KeyT:'faster',Escape:'pause',KeyP:'pause',Digit0:'zero',Equal:'more',Minus:'less',KeyF:'fullscreen'}
 const k=keys[e.code]
 if(!k||e.metaKey||e.altKey||e.ctrlKey)return
 e.preventDefault()
 if(e.repeat&&!['less','more'].includes(k))return
 if(k==='fullscreen')fullscreen()
 else drive(k)
})
let drag
canvas.addEventListener('pointerdown',e=>{
 drag={x:e.clientX,y:e.clientY,yaw:world.yaw,pitch:world.pitch}
 canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove',e=>{
 if(!drag||!canvas.hasPointerCapture(e.pointerId))return
 world.yaw=drag.yaw-(e.clientX-drag.x)*.005
 world.pitch=clamp(drag.pitch-(e.clientY-drag.y)*.004,-.8,1)
})
canvas.addEventListener('lostpointercapture',()=>drag=null)
canvas.addEventListener('dblclick',()=>world.resetView())
canvas.addEventListener('wheel',e=>{world.zoom=clamp(world.zoom+e.deltaY*.001,.5,2)})
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();save();fail(Error(t('Konteks grafik terputus','Graphics context lost')))})
window.addEventListener('resize',()=>world?.resize())
document.addEventListener('fullscreenchange',()=>{if(stations&&!run)drawMenu()})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&run&&!paused)pause()})
window.addEventListener('pagehide',save)
async function boot(){
 try{
   route=await request('route.json')
   stations=route.stations
   if(saved&&(!stations[saved.from]||!stations[saved.to]||!stations[saved.next]||!Number.isFinite(saved.s)))saved=null
   drawMenu()
 }catch(e){fail(e)}
}
boot()
