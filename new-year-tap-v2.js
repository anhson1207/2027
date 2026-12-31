'use strict';
const $=s=>document.querySelector(s);
const stage=$('#stage'),canvas=$('#sky'),ctx=canvas.getContext('2d',{alpha:true}),greeting=$('#greeting'),soundBtn=$('#sound'),replay=$('#replay'),full=$('#full'),hint=$('#hint'),reflection=$('#reflection');
const lightCanvas=$('#light-sky'), lightCtx=lightCanvas.getContext('2d',{alpha:true}),depthCanvas=$('#letter-depth'),depthCtx=depthCanvas.getContext('2d',{alpha:true});
const depthMask=document.createElement('canvas'),maskCtx=depthMask.getContext('2d');
const soundLabel=$('#sound-label'),girlHint=$('#girl-hint');
const cnFont = 'Firework CJK, PingFang SC, Microsoft YaHei, Noto Sans CJK SC, sans-serif';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let W=0,H=0,dpr=1,scale=1,playing=false,muted=false,particles=[],rockets=[],flash=[],last=0,startTime=0,nextLaunch=0,greetAt=0,wishIndex=0,elapsed=0,reflectionTimer,nextGrand=0,waveIndex=0,frameMean=16.7,grandSide=0,activeBooms=0,grandAt=-1e6,grandX=.5;
const rand=(a,b)=>a+Math.random()*(b-a),choose=a=>a[Math.floor(Math.random()*a.length)],clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),tau=Math.PI*2;
let formation=[], outgoing=[], formationAt=0, formationIndex=-1, formationSize=0, formationIntro=true;
let lastGirlSurprise=-Infinity,openingStarted=false;
const girlTarget=$('#girl-target');
const dotSprites=new Map();
const colors=[
 [[255,191,75],[255,235,170],[255,244,220]],
 [[255,51,86],[255,119,140],[255,223,175]],
 [[65,150,255],[132,208,255],[235,247,255]],
 [[190,91,255],[239,143,255],[255,196,242]],
 [[45,255,161],[167,255,213],[255,250,202]],
 [[255,137,51],[255,205,104],[255,238,191]],
 [[255,57,164],[255,132,214],[255,233,248]],
 [[105,225,255],[180,248,255],[244,255,255]],
 [[255,228,151],[255,246,208],[255,255,245]]
];
function size(){W=stage.clientWidth;H=stage.clientHeight;dpr=Math.min(devicePixelRatio||1,1.75);scale=clamp(Math.min(W/950,H/740),.55,1.55);canvas.width=W*dpr;canvas.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);lightCanvas.width=W*dpr;lightCanvas.height=H*dpr;lightCtx.setTransform(dpr,0,0,dpr,0,0);depthCanvas.width=W*dpr;depthCanvas.height=H*dpr;depthCtx.setTransform(dpr,0,0,dpr,0,0);particles=[];rockets=[];flash=[];formation=[];outgoing=[];if(playing)makeFormation(formationIntro,formationIndex,performance.now()-2400,false);}
size();window.addEventListener('resize',size);
let audio=null,master,noise,compressor,crowd;
const shellUrls=['audio/shell-1.mp3','audio/shell-2.mp3','audio/shell-3.mp3','audio/shell-4.mp3'];
const shellBuffers=Array(shellUrls.length).fill(null);
const shellBytes=shellUrls.map(url=>fetch(url,{cache:'force-cache'}).then(r=>{if(!r.ok)throw new Error('audio');return r.arrayBuffer()}).catch(()=>null));
let shellDecoding=false;
function prepareShellSounds(){
 if(!audio||shellDecoding)return;
 shellDecoding=true;
 shellBytes.forEach((promise,i)=>promise.then(bytes=>bytes?audio.decodeAudioData(bytes.slice(0)):null).then(buffer=>{if(buffer)shellBuffers[i]=buffer}).catch(()=>{}));
}

function resumeAudio(){
 if(!audio||muted)return;
 if(audio.state==='running'){syncAudioUI();return}
 // A suspended autoplay request can remain pending until a real gesture.
 // Do not let that pending promise prevent another request on a genuine tap.
 try{audio.resume().then(syncAudioUI).catch(syncAudioUI)}catch{syncAudioUI()}
}
function initAudio(){
 if(audio){resumeAudio();return}
 const AC=window.AudioContext||window.webkitAudioContext;if(!AC){syncAudioUI();return}
 try{audio=new AC()}catch{syncAudioUI();return}
 master=audio.createGain();master.gain.value=muted?0:.69;compressor=audio.createDynamicsCompressor();compressor.threshold.value=-9;compressor.knee.value=14;compressor.ratio.value=3.5;compressor.attack.value=.012;compressor.release.value=.25;master.connect(compressor);compressor.connect(audio.destination);
 noise=audio.createBuffer(1,audio.sampleRate*4,audio.sampleRate);
 let data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
 audio.addEventListener('statechange',syncAudioUI);
 resumeAudio();prepareShellSounds();syncAudioUI();
}
function route(node,x){if(audio.createStereoPanner){const pan=audio.createStereoPanner();pan.pan.value=clamp((x/W-.5)*1.7,-.8,.8);node.connect(pan);pan.connect(master)}else node.connect(master)}
function launchSound(x){
 if(!audio||muted||audio.state!=='running')return;
 const t=audio.currentTime,src=audio.createBufferSource(),band=audio.createBiquadFilter(),gain=audio.createGain();
 src.buffer=noise;band.type='bandpass';band.frequency.setValueAtTime(650,t);band.frequency.exponentialRampToValueAtTime(2100,t+.7);band.Q.value=4;
 gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(.011,t+.25);gain.gain.exponentialRampToValueAtTime(.0001,t+.95);
 src.connect(band);band.connect(gain);route(gain,x);src.start(t,rand(0,2));src.stop(t+1.05);
}
function boomSound(x,big,kind){
 if(!audio||muted||audio.state!=='running')return;
 const filters=kind==='grand'?[3,0,1]:kind==='crackle'||kind==='willow'?[2,3,1]:big?[0,1,3]:[0,1,2];
 const options=filters.map(i=>shellBuffers[i]).filter(Boolean);
 // Actual generated field-recording-style samples, with natural attack,
 // secondary crackles, outdoor decay and distance-dependent arrival time.
 if(options.length){
  if(activeBooms>24&&kind!=='grand')return;
  activeBooms++;const src=audio.createBufferSource(),gain=audio.createGain(),filter=audio.createBiquadFilter();
  src.buffer=choose(options);src.playbackRate.value=rand(.92,1.09)*(kind==='grand'?.89:big?.98:1.03);
  filter.type='lowpass';filter.frequency.value=big?rand(9500,14600):rand(5500,10000);
  gain.gain.value=(kind==='grand'?rand(.88,1.0):big?rand(.49,.66):rand(.28,.45))*clamp(1-activeBooms*.018,.50,1);
  src.connect(filter);filter.connect(gain);route(gain,x);
  const delay=rand(.11,.29);
  src.start(audio.currentTime+delay);
  src.onended=()=>{activeBooms=Math.max(0,activeBooms-1);src.disconnect();filter.disconnect();gain.disconnect()};
  return;
 }
 // Lightweight local fallback only while the recorded clips are loading.
 const t=audio.currentTime+rand(.035,.12),gain=audio.createGain(),src=audio.createBufferSource(),low=audio.createBiquadFilter();
 const v=big?1:.68;
 src.buffer=noise;low.type='lowpass';low.frequency.setValueAtTime(rand(1500,2200),t);low.frequency.exponentialRampToValueAtTime(120,t+.55);
 gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(.34*v,t+.018);gain.gain.exponentialRampToValueAtTime(.0001,t+1.24);
 src.connect(low);low.connect(gain);route(gain,x);src.start(t,rand(0,2));src.stop(t+1.3);
 const bass=audio.createOscillator(),bg=audio.createGain();bass.type='sine';bass.frequency.setValueAtTime(rand(76,105),t);bass.frequency.exponentialRampToValueAtTime(34,t+.47);bg.gain.setValueAtTime(.0001,t);bg.gain.linearRampToValueAtTime(.16*v,t+.025);bg.gain.exponentialRampToValueAtTime(.0001,t+.72);bass.connect(bg);route(bg,x);bass.start(t);bass.stop(t+.75);
 const crack=audio.createBufferSource(),high=audio.createBiquadFilter(),cg=audio.createGain();crack.buffer=noise;high.type='highpass';high.frequency.value=1700;cg.gain.value=.0001;crack.connect(high);high.connect(cg);route(cg,x);
 for(let i=0;i<(kind==='willow'?20:13);i++){const p=t+.16+i*rand(.038,.061);cg.gain.setValueAtTime(.0001,p);cg.gain.linearRampToValueAtTime(rand(.015,.07)*v,p+.004);cg.gain.exponentialRampToValueAtTime(.0001,p+.026)}
 crack.start(t,rand(0,2));crack.stop(t+1.7);
}
function crowdAmbience(){
 if(!audio||crowd||audio.state!=='running')return;
 const src=audio.createBufferSource(),lp=audio.createBiquadFilter(),g=audio.createGain();src.buffer=noise;src.loop=true;lp.type='bandpass';lp.frequency.value=330;lp.Q.value=.6;g.gain.value=.005;src.connect(lp);lp.connect(g);g.connect(master);src.start();crowd=src;
}
function syncAudioUI(){
 const audible=!!audio&&audio.state==='running'&&!muted;
 stage.classList.toggle('needs-audio',!audible&&!muted);
 const label=audible?'关闭声音':muted?'开启声音':'轻触开启声音';
 soundBtn.classList.toggle('is-muted',!audible);
 soundBtn.setAttribute('aria-pressed',String(audible));
 soundBtn.setAttribute('aria-label',label);soundBtn.title=label;soundLabel.textContent=label;
 hint.innerHTML='<span class="live-dot"></span> '+(audible?'烟花自动绽放 · 轻触天空，点亮更多烟花':muted?'烟花自动绽放 · 声音已关闭':'烟花自动绽放');
 if(audible)crowdAmbience();
}
function toggleSound(){
 if(audio&&audio.state==='running'&&!muted){
  muted=true;master.gain.setTargetAtTime(0,audio.currentTime,.09);
 }else{
  muted=false;initAudio();if(audio)master.gain.setTargetAtTime(.69,audio.currentTime,.09);
 }
 syncAudioUI();
}
function unlockAudio(){
 if(muted)return;
 if(!audio||audio.state!=='running')initAudio();
 syncAudioUI();
}
soundBtn.addEventListener('click',toggleSound);
girlHint?.addEventListener('click',triggerGirlSurprise);
if(!document.fullscreenEnabled&&!stage.webkitRequestFullscreen)full.hidden=true;
full.addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(stage.requestFullscreen)await stage.requestFullscreen();else if(stage.webkitRequestFullscreen)stage.webkitRequestFullscreen()}catch{}});
document.addEventListener('fullscreenchange',()=>{const active=!!document.fullscreenElement;full.title=active?'退出全屏':'全屏';full.setAttribute('aria-label',full.title)});
function addRocket(tx,ty,palette,kind,big=false){
 if(rockets.length>40)return;
 const x=clamp(tx+rand(-W*.12,W*.12),W*.06,W*.94),y=H*.69;
 const duration=kind==='grand'?rand(1.18,1.38):rand(.63,1.13);
 rockets.push({x,y,sx:x,sy:y,tx,ty,t:0,duration,palette,kind,big,px:x,py:y});
 launchSound(x);
}
function makeParticle(x,y,a,v,color,life,kind,opts={}){
 const vel=v*scale,drag=opts.drag??(kind==='grand'?.986:kind==='willow'? .987:.980);
 particles.push({x,y,px:x,py:y,vx:Math.cos(a)*vel,vy:Math.sin(a)*vel,age:0,life,color,rgb:color.join(','),drag,gravity:(opts.gravity??(kind==='grand'?66:kind==='willow'?43:58))*scale,width:opts.width??rand(.75,1.6),flicker:opts.flicker??Math.random()*.45,phase:rand(0,tau),kind,split:opts.split??false});
}

const gold=[[255,175,43],[255,214,113],[255,247,211]];
function burst(x,y,palette,kind,big){
 const isGrand=kind==='grand';
 const maxP=reduced?2600:W<650?7200:12000;
 if(particles.length>maxP)particles.splice(0,particles.length-Math.floor(maxP*.88));
 const quality=reduced?.50:clamp(24/frameMean,.65,1);
 const n=Math.floor((isGrand?560:big?205:138)*quality*clamp(scale,.84,1.25));
 const power=(isGrand?Math.min(410,H*.44/scale):big?325:239)*rand(.91,1.10);
 const life=isGrand?5.5:kind==='willow'?rand(3.1,4.2):rand(1.85,2.65);
 const base=palette[0],color=palette[1],white=palette[2],rot=rand(0,tau);
 for(let i=0;i<n;i++){
  let a=rot+(i/n)*tau+rand(-.026,.026),v;
  if(isGrand){
   const z=rand(-1,1),radial=Math.sqrt(1-z*z);
   v=power*(i%3===0?rand(.91,1.05):radial*rand(.78,1.06));a=rand(0,tau);
  }else if(kind==='ring')v=power*rand(.92,1.05);
  else if(kind==='peony')v=power*Math.sqrt(rand(.12,1.15));
  else if(kind==='willow')v=power*rand(.72,1.13);
  else if(kind==='palm'){a=rot+Math.floor(i/Math.ceil(n/12))*tau/12+rand(-.095,.095);v=power*rand(.6,1.18);}
  else v=power*rand(.65,1.18);
  const c=i%7===0?white:i%3===0?color:base;
  makeParticle(x,y,a,v,c,life*rand(.76,1.17),kind,{width:isGrand?rand(.9,2.15):rand(.95,1.85),flicker:rand(.08,.44),split:kind==='crackle'&&i%5===0});
 }
 const inside=isGrand?125:big?62:36;
 if(kind!=='ring')for(let i=0;i<inside;i++){const a=rand(0,tau),v=rand(24,power*.65);makeParticle(x,y,a,v,choose([white,color]),rand(.8,1.75),'core',{width:rand(.7,1.6),gravity:34})}
 if(kind==='ring')for(let i=0;i<52;i++)makeParticle(x,y,rot+i/52*tau,power*.62,white,life*.78,'ring',{width:1.15});
 if(isGrand)for(let i=0;i<Math.floor(190*quality);i++)makeParticle(x,y,rand(0,tau),power*rand(.22,.78),choose([color,white]),rand(2.6,4.5),'grand',{drag:.982,gravity:74,width:rand(.55,1.1)});
 flash.push({x,y,age:0,color:base,big,grand:isGrand});boomSound(x,big,kind);
 reflection.style.background='radial-gradient(ellipse at '+(x/W*100)+'% 2%,rgba('+base.join(',')+','+(isGrand?.38:.25)+'),transparent 67%)';
 reflection.style.opacity=reduced?.17:isGrand?.77:.54;clearTimeout(reflectionTimer);reflectionTimer=setTimeout(()=>reflection.style.opacity=0,isGrand?680:260);
}
// One exclusive, oversized celebration shell when the viewer taps the girl.
 // It is separate from the automatic schedule and reuses the realistic grand-shell audio.
function triggerGirlSurprise(){
 unlockAudio();
 if(!playing)return;
 const t=performance.now();
 if(t-lastGirlSurprise<4800)return;
 lastGirlSurprise=t;
 const x=W*.5,y=H*.69;
 rockets.push({x,y,sx:x,sy:y,tx:x,ty:H*.31,t:0,duration:.78,palette:gold,kind:'surprise',big:true,px:x,py:y});
 launchSound(x);
}
function girlSurpriseBurst(x,y){
 const quality=reduced?.53:clamp(25/frameMean,.62,1);
 const maxP=reduced?2600:W<650?7200:12000;
 if(particles.length>maxP-850)particles.splice(0,Math.max(0,particles.length-Math.floor(maxP*.78)));
 // Fit the outer sphere to the width of a phone as well as to the desktop sky.
 const radius=Math.min(W*.433,H*.325),power=radius*1.30/scale;
 const warm=[[255,176,49],[255,225,140],[255,253,225]],rose=[[255,125,166],[255,184,194],[255,240,222]],rot=rand(0,tau);
 const n=Math.floor(700*quality);
 for(let i=0;i<n;i++){
  const a=rot+i/n*tau+rand(-.016,.016),z=rand(-1,1),radial=Math.sqrt(1-z*z);
  const v=power*(i%4===0?rand(.91,1.06):radial*rand(.68,1.08));
  const c=i%6===0?warm[2]:i%3===0?warm[1]:warm[0];
  makeParticle(x,y,a,v,c,rand(4.3,6.1),'grand',{drag:.985,gravity:58,width:rand(1.0,2.25),flicker:rand(.07,.33)});
 }
 // A smaller rosy-white chrysanthemum blooms inside the long gold willow.
 const inner=Math.floor(165*quality);
 for(let i=0;i<inner;i++){
  const a=rot+i/inner*tau+rand(-.018,.018),v=power*rand(.30,.53);
  makeParticle(x,y,a,v,choose(rose),rand(2.1,3.4),'grand',{drag:.979,gravity:51,width:rand(.9,1.75),flicker:rand(.12,.38)});
 }
 for(let i=0;i<Math.floor(95*quality);i++)makeParticle(x,y,rand(0,tau),power*rand(.05,.30),warm[2],rand(.65,1.5),'core',{width:rand(.75,1.75),gravity:34});
 flash.push({x,y,age:0,color:warm[0],big:true,grand:true});boomSound(x,true,'grand');
 reflection.style.background='radial-gradient(ellipse at 50% 2%,rgba(255,206,118,.48),transparent 68%)';
 reflection.style.opacity=reduced?.2:.84;clearTimeout(reflectionTimer);reflectionTimer=setTimeout(()=>reflection.style.opacity=0,950);
}
function randomLaunch(big=false,lane=null){
 let x,y,edge;
 const k=lane===null?Math.floor(rand(0,7)):lane%7;
 if(k===0||k===1){edge=true;x=(k===0?rand(.05,.20):rand(.80,.95))*W;y=rand(.15,.47)*H;}
 else if(k===2||k===3){edge=true;x=(k===2?rand(.12,.29):rand(.71,.88))*W;y=rand(.085,.18)*H;}
 else if(k===4||k===5){edge=false;x=(k===4?rand(.19,.43):rand(.57,.81))*W;y=rand(.48,.60)*H;}
 else{edge=false;x=rand(.39,.61)*W;y=rand(.07,.14)*H;}
 addRocket(x,y,choose(colors),choose(['peony','chrysanthemum','willow','ring','crackle','palm','chrysanthemum']),big&&edge);
}
function grandLaunch(t){
 const x=W<650?W*.50:W*(grandSide++%2===0?.30:.70),y=H*.33;
 grandAt=t;grandX=x/W;addRocket(x,y,gold,'grand',true);
 // The golden willow stands alone as a focal point; the regular show continues on the opposite edge.
}
function automaticShow(t){
 if(t>=nextGrand&&!reduced){grandLaunch(t);nextGrand=t+rand(13000,17000);}
 if(t<nextLaunch)return;
 const finale=elapsed%36>25&&elapsed%36<32,opening=elapsed<4.4,slow=frameMean>42,hero=t-grandAt<4400;
 // Slightly denser than the original show, without continuous overlapping volleys.
 // Only the occasional climactic beat launches a pair.
 const count=!reduced&&!hero&&finale&&!slow&&Math.random()<.20?2:1;
 const farLanes=grandX<.5?[1,3,5,6]:[0,2,4,6];
 for(let j=0;j<count;j++){const lane=hero?farLanes[waveIndex++%farLanes.length]:waveIndex++%7;randomLaunch(finale||Math.random()<.60,lane)}
 nextLaunch=t+(reduced?rand(1400,2050):hero?rand(800,1060):finale?rand(470,690):opening?rand(560,790):slow?rand(770,1020):rand(580,900));
}
function draw(t){
 requestAnimationFrame(draw);
 const millis=last?Math.min(t-last,155):16.7,dt=millis/1000;last=t;
 if(!openingStarted||!playing)return;
 frameMean=frameMean*.94+millis*.06;
 elapsed=(t-startTime)/1000;
 automaticShow(t);
 if(t>=greetAt)showNext(t);
 drawFormation(t);
 ctx.globalCompositeOperation='destination-out';ctx.fillStyle='rgba(0,0,0,'+(1-Math.pow(.909,dt*60))+')';ctx.fillRect(0,0,W,H);
 ctx.globalCompositeOperation='lighter';ctx.lineCap='round';
 // Rockets are curved glowing comets, with warm sparks trailing behind.
 for(let i=rockets.length-1;i>=0;i--){
  const r=rockets[i];r.t+=dt;r.px=r.x;r.py=r.y;
  const u=Math.min(r.t/r.duration,1),ease=1-Math.pow(1-u,1.36);r.x=r.sx+(r.tx-r.sx)*u;r.y=r.sy+(r.ty-r.sy)*ease;
  ctx.strokeStyle='rgba(255,166,58,.35)';ctx.lineWidth=5*scale;ctx.beginPath();ctx.moveTo(r.px,r.py);ctx.lineTo(r.x,r.y);ctx.stroke();
  ctx.strokeStyle='rgba(255,241,185,.95)';ctx.lineWidth=1.6*scale;ctx.beginPath();ctx.moveTo(r.px,r.py);ctx.lineTo(r.x,r.y);ctx.stroke();
  if(Math.random()<.85)makeParticle(r.x,r.y,rand(.3,2.8),rand(15,40),[255,168,66],rand(.25,.6),'trail',{gravity:85,width:.75});
  if(u>=1){if(r.kind==='surprise')girlSurpriseBurst(r.tx,r.ty);else burst(r.tx,r.ty,r.palette,r.kind,r.big);rockets.splice(i,1)}
 }
 // Soft colored halos illuminate the first few frames of a shell burst.
 for(let i=flash.length-1;i>=0;i--){
  const f=flash[i];f.age+=dt;if(f.age>.55){flash.splice(i,1);continue;}
  const a=Math.pow(1-f.age/.55,2)*(reduced?.16:f.grand?.81:.56),r=(f.grand?115:f.big?74:52)*scale*(1+f.age*4);
  const gr=ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,r);
  gr.addColorStop(0,'rgba(255,241,205,'+a+')');gr.addColorStop(.11,'rgba('+f.color.join(',')+','+a*.55+')');gr.addColorStop(1,'rgba('+f.color.join(',')+',0)');ctx.fillStyle=gr;ctx.fillRect(f.x-r,f.y-r,r*2,r*2);
 }

 // Group similar streaks so a dense show remains responsive.
 const batches=new Map(),sparkBatches=new Map();
 const put=(rgb,alpha,width,x0,y0,x1,y1)=>{
  const opacity=Math.max(.1,Math.round(alpha*10)/10);
  const w=width<1.1?.85:width<1.9?1.5:2.3,key=rgb+'|'+opacity+'|'+w;
  let item=batches.get(key);
  if(!item){item={rgb,alpha:opacity,w,path:new Path2D()};batches.set(key,item)}
  item.path.moveTo(x0,y0);item.path.lineTo(x1,y1);
 };
 for(let i=particles.length-1;i>=0;i--){
  const p=particles[i];p.age+=dt;
  if(p.age>=p.life||p.y>H*.735){particles[i]=particles[particles.length-1];particles.pop();continue}
  p.px=p.x;p.py=p.y;const drag=Math.pow(p.drag,dt*60);p.vx*=drag;p.vy=p.vy*drag+p.gravity*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
  const q=p.age/p.life,grand=p.kind==='grand',fade=Math.pow(1-q,grand?.90:.73),twinkle=.84+p.flicker*Math.sin(p.age*(grand?24:32)+p.phase),alpha=clamp(fade*twinkle,0,1);
  if(alpha<.025)continue;
  const w=p.width*scale,extra=grand||p.kind==='willow'?Math.min(.085,dt*1.65):0;
  put(p.rgb,alpha,w,p.px-p.vx*extra,p.py-p.vy*extra,p.x,p.y);
  if((grand&&Math.random()<.22)||q<.19||Math.random()<.028){
   const bucket=Math.round(alpha*8)/8;
   let item=sparkBatches.get(bucket);if(!item){item=new Path2D();sparkBatches.set(bucket,item)}
   const r=Math.max(.55,w*.52);item.rect(p.x-r*.5,p.y-r*.5,r,r);
  }
  if((p.kind==='willow'||grand)&&Math.random()<dt*(grand?3.3:2.8)&&particles.length<(reduced?2100:frameMean>35?6500:10500))makeParticle(p.x,p.y,rand(0,tau),rand(3,16),[255,198,86],rand(.35,.95),'trail',{gravity:65,width:rand(.46,.75)});
  if(p.split&&q>.62){p.split=false;for(let k=0;k<4;k++)makeParticle(p.x,p.y,rand(0,tau),rand(15,50),[255,243,205],rand(.35,.7),'trail',{gravity:36,width:.75})}
 }
 for(const b of batches.values()){
  ctx.strokeStyle='rgba('+b.rgb+','+(b.alpha*.16)+')';ctx.lineWidth=b.w*3.5;ctx.stroke(b.path);
  ctx.strokeStyle='rgba('+b.rgb+','+b.alpha+')';ctx.lineWidth=b.w;ctx.stroke(b.path);
 }
 for(const [a,path] of sparkBatches){ctx.fillStyle='rgba(255,247,224,'+a*.85+')';ctx.fill(path)}
 ctx.globalCompositeOperation='source-over';
}
requestAnimationFrame(draw);
const introLines=['致 陈姿柔','2027','愿你新年快乐','幸福常伴，好运连连'];
const wishes=[
 ['平安喜乐','愿新的一年','每一天都充满爱与温柔'],
 ['身体健康','愿你和家人平安健康','笑口常开，无忧无虑'],
 ['万事如意','愿所有期待如期而至','所有努力终有回报'],
 ['事业顺遂','愿你好运不断，财运亨通','所求皆如愿，所行皆坦途'],
 ['勇敢追梦','愿你带着勇气与热爱','奔赴更加美好的远方'],
 ['爱与陪伴','愿你始终被爱包围','有人可念，有处可归'],
 ['闪闪发光的2027','愿你尽情生活，自信坚定','书写属于自己的精彩故事']
];

// A real point-cloud of light, sampled from bold glyphs. No on-screen HTML text
// is used for the greetings; every character is built from animated individual sparks.
const glyphCanvas=document.createElement('canvas');
const glyphCtx=glyphCanvas.getContext('2d',{willReadFrequently:true});
const formationPalettes=[
 ['255,190,70','255,223,134','255,247,206'],
 ['255,113,131','255,196,159','255,248,212'],
 ['108,193,255','176,220,255','237,251,255'],
 ['255,181,69','255,226,146','255,253,214'],
 ['103,231,176','169,255,216','245,255,220'],
 ['195,128,255','239,180,255','255,240,252']
];
function sizedLine(text,desired,y,maxWidth,tone){
 let font=desired;
 glyphCtx.font='700 '+font+'px '+cnFont;
 const w=glyphCtx.measureText(text).width;
 if(w>maxWidth)font*=maxWidth/w;
 return {text,font,y,tone};
}
// Phone portrait has its own type scale. Desktop keeps the original formation exactly.
function phonePortrait(){return W<=600&&H>W;}
function layoutGreeting(intro,idx){
 if(phonePortrait()){
  const maxW=W*.93, titleSize=Math.min(W*.148,H*.100), detailSize=Math.min(W*.074,H*.05);
  if(intro)return [
   sizedLine(introLines[0],titleSize,H*.174,maxW,2),
   sizedLine(introLines[1],Math.min(W*.31,H*.164),H*.312,maxW*.88,2),
   sizedLine(introLines[2],Math.min(W*.081,H*.057),H*.442,maxW,1),
   sizedLine(introLines[3],detailSize,H*.511,maxW,1)
  ];
  const [title,first,second]=wishes[idx];
  return [
   sizedLine(title,Math.min(W*.164,H*.123),H*.255,maxW,2),
   sizedLine(first,detailSize,H*.390,maxW,1),
   sizedLine(second,detailSize,H*.460,maxW,1)
  ];
 }
 const size=Math.min(W,H*1.8),narrow=W<580,maxW=narrow?W*.90:W*.67;
 if(intro){
  return [
   sizedLine(introLines[0],Math.min(size*.104,H*.115),H*.178,maxW,2),
   sizedLine(introLines[1],Math.min(size*.205,H*.206),H*.321,maxW*.83,2),
   sizedLine(introLines[2],Math.min(size*.059,H*.064),H*.462,maxW,1),
   sizedLine(introLines[3],Math.min(size*.045,H*.047),H*.535,maxW*.98,1)
  ];
 }
 const [title,first,second]=wishes[idx];
 const titleFont=Math.min(size*.116,H*.137),detailFont=Math.min(size*.040,H*.051);
 return [
   sizedLine(title,titleFont,H*.255,maxW,2),
   sizedLine(first,detailFont,H*.405,maxW*.97,1),
   sizedLine(second,detailFont,H*.476,maxW*.97,1)
 ];
}
function sprite(rgb){
 if(dotSprites.has(rgb))return dotSprites.get(rgb);
 const c=document.createElement('canvas');c.width=c.height=48;const g=c.getContext('2d');
 const gradient=g.createRadialGradient(24,24,0,24,24,24);
 gradient.addColorStop(0,'rgba(255,255,238,1)');
 gradient.addColorStop(.20,'rgba(255,255,239,1)');
 gradient.addColorStop(.27,'rgba('+rgb+',.98)');
 gradient.addColorStop(.38,'rgba('+rgb+',.73)');
 gradient.addColorStop(.57,'rgba('+rgb+',.19)');
 gradient.addColorStop(1,'rgba('+rgb+',0)');
 g.fillStyle=gradient;g.fillRect(0,0,48,48);
 dotSprites.set(rgb,c);return c;
}
// Supersample fine Han strokes, then form them with denser, steady light points.
function samplePhoneLines(lines,palette){
 const points=[],ss=3;
 glyphCanvas.width=Math.ceil(W*ss);glyphCanvas.height=Math.ceil(H*.65*ss);
 glyphCtx.setTransform(ss,0,0,ss,0,0);
 for(const row of lines){
  glyphCtx.clearRect(0,0,W+1,H*.65+1);
  glyphCtx.font='700 '+row.font+'px '+cnFont;glyphCtx.textAlign='center';glyphCtx.textBaseline='middle';glyphCtx.fillStyle='#fff';glyphCtx.fillText(row.text,W*.5,row.y);
  const measured=glyphCtx.measureText(row.text).width;
  const left=Math.max(0,Math.floor((W*.5-measured/2-3)*ss)),top=Math.max(0,Math.floor((row.y-row.font*.86)*ss));
  const width=Math.min(glyphCanvas.width-left,Math.ceil((measured+6)*ss)),height=Math.min(glyphCanvas.height-top,Math.ceil(row.font*1.72*ss));
  if(width<1||height<1)continue;
  const {data}=glyphCtx.getImageData(left,top,width,height);
  const chinese=/[\u3400-\u9fff]/.test(row.text),step=(chinese?clamp(row.font/23,1.25,2.7):clamp(row.font/19,3,5.2))*(reduced?1.2:1);
  for(let cy=step*.5*ss;cy<height;cy+=step*ss){
   for(let cx=step*.5*ss;cx<width;cx+=step*ss){
    if(data[(Math.floor(cy)*width+Math.floor(cx))*4+3]<112)continue;
    const blend=Math.random(),rgb=blend<.08?palette[0]:blend<.43?palette[1]:palette[2];
    points.push({tx:(left+cx)/ss,ty:(top+cy)/ss,sz:step,art:sprite(rgb),rgb,phase:rand(0,tau),speed:rand(.68,1.18),jitter:rand(.035,.16),phone:true});
   }
  }
 }
 glyphCtx.setTransform(1,0,0,1,0,0);
 return points;
}
function sampleLines(lines,palette){
 if(phonePortrait())return samplePhoneLines(lines,palette);
 const list=[];
 glyphCanvas.width=Math.ceil(W);glyphCanvas.height=Math.ceil(H*.65);
 for(const row of lines){
  glyphCtx.clearRect(0,0,glyphCanvas.width,glyphCanvas.height);
  glyphCtx.font='700 '+row.font+'px '+cnFont;glyphCtx.textAlign='center';glyphCtx.textBaseline='middle';glyphCtx.fillStyle='#fff';glyphCtx.fillText(row.text,W*.5,row.y);
  const left=Math.max(0,Math.floor(W*.5-glyphCtx.measureText(row.text).width/2-4)),top=Math.max(0,Math.floor(row.y-row.font*.86)),width=Math.min(glyphCanvas.width-left,Math.ceil(glyphCtx.measureText(row.text).width+8)),height=Math.min(glyphCanvas.height-top,Math.ceil(row.font*1.72));
  if(width<1||height<1)continue;
  const {data}=glyphCtx.getImageData(left,top,width,height);
  const chinese=/[\u3400-\u9fff]/.test(row.text);
  const step=(chinese?clamp(row.font/21,1.7,4.0):clamp(row.font/13,2.15,5.9))*(reduced?1.20:1);
  for(let cy=step*.5;cy<height;cy+=step){
   for(let cx=step*.5;cx<width;cx+=step){
    const xi=Math.floor(cx),yi=Math.floor(cy);
    if(data[(yi*width+xi)*4+3]<125)continue;
    const x=left+cx,y=top+cy;
    const blend=Math.random(),rgb=blend<.17?palette[0]:blend<.62?palette[1]:palette[2];
    list.push({tx:x,ty:y,sz:step,art:sprite(rgb),rgb,phase:rand(0,tau),speed:rand(.68,1.18),jitter:rand(.15,.7)});
   }
  }
 }
 return list;
}
function makeFormation(intro,idx,t,launch=true){
 formationIntro=intro;formationIndex=idx;formationAt=t;
 outgoing=formation.map(p=>({x:p.x??p.tx,y:p.y??p.ty,vx:(p.tx-W*.5)*.23+rand(-47,47),vy:rand(-26,78),sz:p.sz,art:p.art,phase:p.phase,at:t}));
 const palette=formationPalettes[intro?0:(idx+1)%formationPalettes.length];
 const layout=layoutGreeting(intro,idx);
 formation=sampleLines(layout,palette);
 // A very subtle local contrast mask around formed glyphs, not a text panel.
 // It only becomes visible behind the light points when the formation settles.
 depthMask.width=Math.ceil(W);depthMask.height=Math.ceil(H);
 maskCtx.textAlign='center';maskCtx.textBaseline='middle';maskCtx.fillStyle='rgba(0,4,16,.86)';
 maskCtx.shadowColor='rgba(0,3,12,.8)';maskCtx.shadowBlur=11;
 maskCtx.strokeStyle='rgba(0,3,16,.53)';maskCtx.lineWidth=4;
 for(const row of layout){maskCtx.font='700 '+row.font+'px '+cnFont;maskCtx.strokeText(row.text,W*.5,row.y);maskCtx.fillText(row.text,W*.5,row.y);}
 
 formation.forEach(p=>{
  const band=clamp(Math.floor(p.tx/W*3),0,2);
  p.sx=W*[.12,.50,.88][band]+rand(-27,27)*scale;
  p.sy=H*[.38,.57,.38][band]+rand(-18,18)*scale;
  p.bend=rand(-.12,.12)*W;p.lift=rand(.025,.105)*H;
  p.delay=(intro?1.0:.92)+rand(0,.48);
  p.travel=rand(1.06,1.65);
  p.x=p.sx;p.y=p.sy;
 });
 if(launch){
  addRocket(W*.12,H*.38,colors[0],'willow',false);
  addRocket(W*.88,H*.38,colors[intro?2:(idx+2)%colors.length],'chrysanthemum',false);
  addRocket(W*.50,H*.57,colors[intro?1:(idx+1)%colors.length],'ring',false);
 }
 greeting.textContent=intro?introLines.join('，'):wishes[idx].join('，');
}
function drawFormation(t){
 const c=lightCtx; c.clearRect(0,0,W,H); c.globalCompositeOperation='lighter';
 const age=(t-formationAt)/1000, fadeOut=.10*clamp((age-7.6)/1.2,0,1);
 depthCtx.clearRect(0,0,W,H);depthCtx.globalAlpha=clamp((age-2.4)/.7,0,1)*.87;depthCtx.drawImage(depthMask,0,0,W,H);depthCtx.globalAlpha=1;
 for(let j=outgoing.length-1;j>=0;j--){
  const p=outgoing[j];let a=(t-p.at)/1000;
  if(a>1.6){outgoing[j]=outgoing[outgoing.length-1];outgoing.pop();continue}
  if(a<0)continue;
  c.globalAlpha=Math.pow(1-a/1.6,1.8)*.8*(.9+.1*Math.sin(t*.011+p.phase));
  const d=p.sz*1.5, x=p.x+p.vx*a, y=p.y+p.vy*a+34*a*a;
  c.drawImage(p.art,x-d/2,y-d/2,d,d);
 }
 for(const p of formation){
  let u=clamp((age-p.delay)/p.travel,0,1);
  if(age<p.delay)continue;
  // Accelerate out of the shell, then ease precisely into the letter.
  const v=1-Math.pow(1-u,3);
  const arc=Math.sin(u*Math.PI);
  const x=p.sx+(p.tx-p.sx)*v+p.bend*arc+(u===1?Math.sin(t*.0013*p.speed+p.phase)*p.jitter:0);
  const y=p.sy+(p.ty-p.sy)*v-p.lift*arc+(u===1?Math.cos(t*.0011*p.speed+p.phase)*p.jitter:0);
  p.x=x;p.y=y;
  let a=clamp(u*4,0,1)*(1-fadeOut)*(p.phone?(.975+.025*Math.sin(t*.0038*p.speed+p.phase)):(.91+.09*Math.sin(t*.0038*p.speed+p.phase)));
  if(u<.93&&u>.04){
   c.globalAlpha=a*.55;c.strokeStyle='rgb('+p.rgb+')';c.lineWidth=Math.max(.6,p.sz*.12);
   const bx=p.sx+(p.tx-p.sx)*(1-Math.pow(1-Math.max(0,u-.03),3))+p.bend*Math.sin(Math.max(0,u-.03)*Math.PI);
   const by=p.sy+(p.ty-p.sy)*(1-Math.pow(1-Math.max(0,u-.03),3))-p.lift*Math.sin(Math.max(0,u-.03)*Math.PI);
   c.beginPath();c.moveTo(bx,by);c.lineTo(x,y);c.stroke();
  }
  const d=p.sz*(u<.98?2.20:1.98);
  c.globalAlpha=a; c.drawImage(p.art,x-d/2,y-d/2,d,d);
  // Crisp pinpoint cores maintain individual drone-like lights.
  c.globalAlpha=a*.98; c.fillStyle='rgb(255,255,241)';
  const core=p.phone?Math.max(.9,p.sz*.48):Math.max(1.1,p.sz*.34);c.fillRect(x-core/2,y-core/2,core,core);
 }
 c.globalAlpha=1;c.globalCompositeOperation='source-over';
}
function showNext(t){
 const idx=(wishIndex-1)%wishes.length;wishIndex++;
 if(wishIndex>wishes.length+1){wishIndex=1;makeFormation(true,-1,t);greetAt=t+10400;return}
 makeFormation(false,idx,t);greetAt=t+9200;
}
function begin(){
 // Fail closed: no animation starts unless the girl's hotspot has been deliberately activated.
 if(!openingStarted)return;
 if(!muted)initAudio();
 playing=true;stage.classList.remove('waiting');stage.classList.add('playing','opening-started');
 if(girlTarget)girlTarget.hidden=true;
 greeting.hidden=false;wishIndex=1;startTime=performance.now();greetAt=startTime+10400;
 particles=[];rockets=[];flash=[];formation=[];outgoing=[];ctx.clearRect(0,0,W,H);lightCtx.clearRect(0,0,W,H);depthCtx.clearRect(0,0,W,H);
 nextLaunch=startTime+1900;nextGrand=startTime+6200;waveIndex=0;grandSide=0;grandAt=-1e6;frameMean=16.7;lastGirlSurprise=-Infinity;
 makeFormation(true,-1,startTime,false);
 triggerGirlSurprise();
 syncAudioUI();replay.hidden=false;
}
replay.addEventListener('click',begin);
// On touch screens, activation may only be granted at pointerup/touchend/click.
 // Allow any genuine page interaction to unlock the sound, without an intro overlay.
function unlockOnGesture(e){
 if(!playing||e.target.closest?.('#sound'))return;
 if(e.isTrusted)unlockAudio();
}
for(const event of ['pointerdown','pointerup','touchend','click','keydown']){
 document.addEventListener(event,unlockOnGesture,{capture:true,passive:true});
}
canvas.addEventListener('pointerdown',e=>{if(!playing)return;const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;if(y<H*.66)addRocket(clamp(x,W*.06,W*.94),clamp(y,H*.07,H*.56),choose(colors),choose(['peony','crackle','willow','ring','palm']),true)});
stage.addEventListener('click',e=>{
 if(!e.isTrusted||e.target.closest?.('button'))return;
 const rect=stage.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
 // The photograph is center-cropped on every screen; allow taps on her head or shoulders.
 const halfWidth=Math.max(46,Math.min(W*.31,H*.145));
 if(playing&&y>=H*.73&&Math.abs(x-W*.5)<=halfWidth)triggerGirlSurprise();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(audio)audio.suspend().catch(()=>{})}else if(openingStarted&&!muted)initAudio()});
window.addEventListener('pageshow',()=>{if(openingStarted&&!muted)initAudio()});
window.addEventListener('focus',()=>{if(openingStarted&&!muted&&!document.hidden)initAudio()});
// Preload the greeting font without starting sound, fireworks or the greeting clock.
const loadChinese=document.fonts?document.fonts.load('700 48px "Firework CJK"').catch(()=>{}):Promise.resolve();
function startFromGirl(e){
 if(!e?.isTrusted||openingStarted||playing)return;
 openingStarted=true;
 stage.classList.add('opening-started');
 if(girlTarget)girlTarget.hidden=true;
 // Start Web Audio synchronously in this real click/tap for mobile browser permissions.
 muted=false;initAudio();
 loadChinese.then(()=>{if(!playing)begin()});
}
girlTarget?.addEventListener('click',startFromGirl);
