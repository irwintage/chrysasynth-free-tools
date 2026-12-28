/* Guitar-only YIN detector and tuning state. No audible microphone routing. */
export const TUNINGS = {standard:[40,45,50,55,59,64],dropd:[38,45,50,55,59,64],dadgad:[38,45,50,55,57,62],openg:[38,43,50,55,59,62]};
const NAMES=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const frequency=(m,ref=440)=>ref*2**((m-69)/12);
export const noteName=m=>NAMES[(m%12+12)%12]+(Math.floor(m/12)-1);
const cents=(hz,target)=>1200*Math.log2(hz/target);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function detectPitch(input,sampleRate){
  const step=Math.max(1,Math.floor(sampleRate/12000)),rate=sampleRate/step;
  const n=Math.floor(input.length/step);
  const a=new Float64Array(n);
  let average=0;
  for(let i=0;i<n;i++){let sum=0;for(let j=0;j<step;j++)sum+=input[i*step+j];a[i]=sum/step;average+=a[i]}
  average/=n;
  let energy=0;
  for(let i=0;i<n;i++){a[i]-=average;energy+=a[i]*a[i]}
  const db=20*Math.log10(Math.max(1e-10,Math.sqrt(energy/n)));
  if(db < -76)return {db,hit:null};
  const minLag=Math.floor(rate/440),maxLag=Math.min(Math.ceil(rate/65),Math.floor(n/3));
  if(maxLag<=minLag+2)return {db,hit:null};
  // Reduce broadband microphone noise before the periodicity estimate.
  const lp=1-Math.exp(-2*Math.PI*850/rate),hp=1-Math.exp(-2*Math.PI*65/rate);
  let low=a[0],smooth=a[0],baseline=a[0];
  for(let i=0;i<n;i++){low+=lp*(a[i]-low);smooth+=lp*(low-smooth);baseline+=hp*(smooth-baseline);a[i]=smooth-baseline}
  const offset=Math.floor(rate*.015),len=n-maxLag,d=new Float64Array(maxLag+1);
  let running=0;
  for(let lag=1;lag<=maxLag;lag++){
    let diff=0;
    for(let i=offset;i<len;i++){const x=a[i]-a[i+lag];diff+=x*x}
    running+=diff;
    d[lag]=running>0?diff*lag/running:1;
  }
  let best=-1;
  for(let i=minLag;i<maxLag;i++){
    if(d[i]<.22){while(i+1<maxLag && d[i+1]<d[i])i++;best=i;break}
  }
  if(best<0){
    for(let i=minLag;i<maxLag;i++){
      if(d[i]<.32 && d[i]<=d[i-1] && d[i]<=d[i+1]){best=i;break}
    }
  }
  if(best<0)return {db,hit:null};
  const l=d[best-1],m=d[best],r=d[best+1],den=l-2*m+r;
  const lag=best+(Math.abs(den)>1e-12?clamp(.5*(l-r)/den,-.5,.5):0);
  const hz=rate/lag,confidence=1-m;
  return {db,hit:hz>=65&&hz<=440?{hz,confidence}:null};
}
export class TuneState{
  constructor(){this.notes=TUNINGS.standard;this.ref=440;this.auto=true;this.reset()}
  reset(){this.index=0;this.done=new Set();this.clear()}
  clear(){this.reading=null;this.lastSeen=-Infinity;this.lockStart=null;this.lockLast=-Infinity;this.samples=0;this.advanceAt=null;this.history=[]}
  select(i){this.index=i;this.clear()}
  tick(now,hit){
    if(this.advanceAt!==null&&now>=this.advanceAt){
      const next=[1,2,3,4,5,6].map(k=>(this.index+k)%6).find(i=>!this.done.has(i));
      this.advanceAt=null;if(this.auto&&next!==undefined){this.select(next);return 'advance'}
    }
    if(!hit||hit.confidence<.68){
      if(now-this.lockLast>240){this.lockStart=null;this.samples=0;this.history=[]}
      return null;
    }
    const target=frequency(this.notes[this.index],this.ref);
    const raw=cents(hit.hz,target);
    // Never fold octaves: another string must not validate the selected one.
    const wrong=Math.abs(raw)>150;
    // Do not replace a recent matching reading with a weak subharmonic during decay.
    if(wrong&&this.reading&&!this.reading.wrong&&now-this.lastSeen<1900&&hit.confidence<.88){
      this.lockStart=null;this.samples=0;this.lockLast=-Infinity;return null;
    }
    if(wrong){this.history=[]}
    else{
      this.history.push(hit.hz);
      if(this.history.length>3)this.history.shift();
    }
    const sorted=[...this.history].sort((a,b)=>a-b);
    const hz=wrong?hit.hz:sorted[Math.floor(sorted.length/2)];
    const c=cents(hz,target);
    this.reading={hz,c,wrong,confidence:hit.confidence};
    this.lastSeen=now;
    // Both raw and smoothed readings must be within tolerance.
    if(!wrong&&hit.confidence>=.73&&Math.abs(raw)<=5&&Math.abs(c)<=5){
      if(this.lockStart===null||now-this.lockLast>240){this.lockStart=now;this.samples=0}
      this.lockLast=now;this.samples++;
      if(this.samples>=6&&now-this.lockStart>=500&&!this.done.has(this.index)){
        this.done.add(this.index);
        if(this.auto&&this.done.size<6)this.advanceAt=now+800;
        return 'validated';
      }
    }else{this.lockStart=null;this.samples=0;this.lockLast=-Infinity}
    return null;
  }
}
function init(){
  const $=id=>document.getElementById(id);
  const state=new TuneState();
  const ui={board:$('gt-strings'),start:$('gt-start'),status:$('status'),note:$('gt-note'),hz:$('gt-hz'),feedback:$('gt-feedback'),needle:$('gt-needle'),lock:$('gt-lock'),level:$('gt-level'),db:$('gt-db'),target:$('gt-target'),progress:$('gt-progress'),count:$('gt-progress-text')};
  let ctx=null,stream=null,source=null,analyser=null,buffer=null,raf=0,epoch=0,pending=false,last=0;
  const msg=s=>{if(ui.status.textContent!==s)ui.status.textContent=s};
  const CHECK='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8 3 3 7-7"/></svg>';
  function build(){
    ui.board.replaceChildren();
    const wires=$('gt-wires');wires.replaceChildren();
    const positions=[[125,197,144],[120,140,153],[115,83,162],[225,83,178],[220,140,187],[215,197,196]];
    for(let i=5;i>=0;i--){
      const [x,y,end]=positions[i],left=i<3;
      const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.id='gt-wire-'+i;g.setAttribute('class','gt-wire-group');
      g.innerHTML=`<rect x="${left?x-29:x}" y="${y-4}" width="29" height="8" rx="3" fill="url(#gt-metal)"/><rect class="gt-peg" x="${left?x-37:x+24}" y="${y-13}" width="14" height="26" rx="5"/><path class="gt-wire-path" d="M${x} ${y} L${end} 240 V300" stroke-width="${[2.8,2.4,2,1.6,1.3,1][i]}"/><circle class="gt-post" cx="${x}" cy="${y}" r="10"/><circle cx="${x}" cy="${y}" r="4" fill="url(#gt-metal)"/>`;
      wires.append(g);
      const btn=document.createElement('button');btn.type='button';btn.className='gt-string';btn.dataset.index=i;
      btn.style.left=(left?0:74)+'%';btn.style.top=(y/3)+'%';
      btn.innerHTML='<span class="gt-string-label">'+noteName(state.notes[i])+'</span><span class="gt-string-hz">'+frequency(state.notes[i],state.ref).toFixed(2)+' Hz</span><span class="gt-check">'+CHECK+'</span>';
      btn.onclick=()=>{state.select(i);update();render(performance.now());msg('Selected '+noteName(state.notes[i])+'. Pluck this string.')};
      ui.board.append(btn);
    }
    update();
  }
  function update(){
    for(const btn of ui.board.children){const i=Number(btn.dataset.index);btn.setAttribute('aria-pressed',String(i===state.index));btn.classList.toggle('is-tuned',state.done.has(i));const wire=$('gt-wire-'+i);wire.classList.toggle('is-active',i===state.index);wire.classList.toggle('is-tuned',state.done.has(i));btn.setAttribute('aria-label','String '+(6-i)+', '+noteName(state.notes[i])+(state.done.has(i)?', tuned':''))}
    ui.target.textContent='Target: '+noteName(state.notes[state.index])+' · '+frequency(state.notes[state.index],state.ref).toFixed(2)+' Hz';
    ui.progress.value=state.done.size;ui.count.textContent=state.done.size+' / 6 strings tuned';
    $('gt-auto').setAttribute('aria-pressed',String(state.auto));$('gt-manual').setAttribute('aria-pressed',String(!state.auto));
  }
  function render(now){
    const read=state.reading,held=now-state.lastSeen>260,visible=read&&now-state.lastSeen<=1900;
    let label='',good=false;
    ui.needle.hidden=!visible||read?.wrong;
    if(!visible){ui.note.textContent='—';ui.hz.textContent='— Hz';label=stream?'Pluck '+noteName(state.notes[state.index])+' again.':'Enable microphone to begin.'}
    else{
      ui.note.textContent=noteName(Math.round(69+12*Math.log2(read.hz/state.ref)));ui.hz.textContent=read.hz.toFixed(2)+' Hz';
      ui.needle.style.left=(50+clamp(read.c,-50,50))+'%';
      good=!read.wrong&&Math.abs(read.c)<=5&&!held;
      ui.needle.classList.toggle('is-good',good);ui.needle.classList.toggle('is-held',held);
      if(read.wrong)label='Play the selected '+noteName(state.notes[state.index])+' string.';
      else if(held)label='Last reading · '+(read.c>0?'+':'')+Math.round(read.c)+' cents';
      else if(good)label=state.done.has(state.index)?'In tune · String validated':'In tune · Hold the note';
      else label=(read.c>0?'+':'')+Math.round(read.c)+' cents · '+(read.c<0?'Flat · Tighten':'Sharp · Loosen');
    }
    if(state.advanceAt!==null){label='String validated';good=true}
    if(state.done.size===6&&(!visible||good)){label='All six strings tuned.';good=true}
    ui.feedback.textContent=label;ui.feedback.classList.toggle('is-good',good);
    ui.lock.style.width=(state.done.has(state.index)?100:state.lockStart===null||held?0:clamp((now-state.lockStart)/500*100,0,100))+'%';
  }
  function loop(now){
    if(!analyser)return;
    if(now-last>=90){last=now;analyser.getFloatTimeDomainData(buffer);const {db,hit}=detectPitch(buffer,ctx.sampleRate);
      ui.level.value=clamp(db,-90,0);ui.db.textContent=(db<-90?'≤ −90':db.toFixed(1))+' dBFS';
      const event=state.tick(now,hit);
      if(event==='validated'||event==='advance'){update();msg(state.done.size===6?'All six strings tuned.':event==='advance'?'Next: '+noteName(state.notes[state.index]):noteName(state.notes[state.index])+' validated.')}
      render(now);
    }
    raf=requestAnimationFrame(loop);
  }
  function stop(){
    epoch++;cancelAnimationFrame(raf);source?.disconnect();stream?.getTracks().forEach(t=>t.stop());stream=null;source=null;analyser=null;buffer=null;pending=false;
    const previous=ctx;ctx=null;previous?.close().catch(()=>{});
    state.clear();ui.start.disabled=false;ui.start.textContent='Enable microphone';ui.level.value=-90;ui.db.textContent='— dBFS';render(performance.now());
  }
  async function start(){
    if(stream){stop();msg('Microphone off.');return}
    if(pending)return;
    pending=true;ui.start.disabled=true;const token=++epoch;
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error('Microphone access requires HTTPS or localhost.');
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio is not supported in this browser.');
      ctx=new AC();await ctx.resume();
      const s=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});
      if(token!==epoch){s.getTracks().forEach(t=>t.stop());return}
      stream=s;analyser=ctx.createAnalyser();analyser.fftSize=8192;buffer=new Float32Array(analyser.fftSize);
      source=ctx.createMediaStreamSource(s);source.connect(analyser);
      // The analyser is not connected to the speakers.
      s.getAudioTracks().forEach(t=>t.addEventListener('ended',()=>{if(token===epoch){stop();msg('Microphone disconnected.')}}));
      ui.start.textContent='Stop microphone';msg('Pluck '+noteName(state.notes[state.index])+'.');state.clear();last=0;raf=requestAnimationFrame(loop);
    }catch(e){if(token===epoch){stop();msg(e.name==='NotAllowedError'?'Microphone permission denied. Allow access in your browser and try again.':e.message)}}
    finally{if(token===epoch){pending=false;ui.start.disabled=false}}
  }
  $('gt-tuning').onchange=e=>{state.notes=TUNINGS[e.target.value];state.reset();build();render(performance.now());msg('Tuning changed.')};
  $('gt-ref').oninput=e=>{state.ref=Number(e.target.value);$('gt-ref-out').textContent=state.ref+' Hz';state.reset();build();render(performance.now())};
  $('gt-reset').onclick=()=>{state.reset();update();render(performance.now());msg('Tuning progress reset.')};
  $('gt-auto').onclick=()=>{state.auto=true;update();if(state.done.has(state.index)&&state.done.size<6){const next=[1,2,3,4,5,6].map(k=>(state.index+k)%6).find(i=>!state.done.has(i));state.select(next);update();render(performance.now())}};
  $('gt-manual').onclick=()=>{state.auto=false;state.advanceAt=null;update()};
  $('gt-settings-toggle').onclick=()=>{const options=$('gt-options');options.hidden=!options.hidden;$('gt-settings-toggle').setAttribute('aria-expanded',String(!options.hidden))};
  ui.start.onclick=start;
  window.addEventListener('pagehide',stop);
  build();render(performance.now());
}
if(typeof document!=='undefined'&&document.getElementById('gt-strings'))init();
