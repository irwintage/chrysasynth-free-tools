import {wav,db,shape,clamp,time} from './audio-core.js';
import {$,context,fileDrop,wave,player,playerEls,save} from './audio-ui.js';
const bass=$('#tool').dataset.tool==='bass-booster',status=$('#status'),canvas=$('#timeline51'),chart=$('#curveCanvas51');let ctx,b,transport,loading=false,bypass=false,nodes=null;
const num=id=>Number($('#'+id).value);
function setting(){return bass?{gain:num('boost51'),freq:num('frequency51'),output:num('output51'),protect:$('#protect51').checked}:{drive:num('drive51'),mode:$('#mode51').value,mix:num('mix51')/100,output:num('output51')}}
function chain(c,source,target,params,original=false){
 const out=c.createGain(),mixDry=c.createGain(),mixWet=c.createGain();let filter=null,shaper=null;
 source.connect(mixDry).connect(out);
 if(bass){filter=c.createBiquadFilter();filter.type='lowshelf';source.connect(filter).connect(mixWet).connect(out)}
 else {shaper=c.createWaveShaper();source.connect(shaper).connect(mixWet).connect(out)}
 const protect=c.createWaveShaper();protect.curve=new Float32Array([-1,1]);out.connect(protect).connect(target);
 const update=(p,ab)=>{mixDry.gain.value=ab?1:bass?0:1-p.mix;mixWet.gain.value=ab?0:bass?1:p.mix;out.gain.value=ab?1:db(p.output);if(filter){filter.frequency.value=p.freq;filter.gain.value=p.gain;if(!ab&&p.protect)out.gain.value*=db(-p.gain)}if(shaper){const a=new Float32Array(4096);for(let i=0;i<a.length;i++)a[i]=shape(i/(a.length-1)*2-1,p.drive,p.mode);shaper.curve=a}};
 update(params,original);return {update,filter,dispose(){for(const n of [out,mixDry,mixWet,filter,shaper,protect])n?.disconnect()}}
}
function display(){
 const p=setting();nodes?.update(p,bypass);for(const x of document.querySelectorAll('.live-setting input[type=range]'))x.closest('label').querySelector('output').textContent=x.value+(x.dataset.unit||'');
 const g=chart.getContext('2d'),w=chart.width,h=chart.height;g.fillStyle='#111C20';g.fillRect(0,0,w,h);g.strokeStyle='#35464A';for(let i=0;i<=8;i++){g.beginPath();g.moveTo(i*w/8,0);g.lineTo(i*w/8,h);g.stroke()}for(let i=0;i<=4;i++){g.beginPath();g.moveTo(0,i*h/4);g.lineTo(w,i*h/4);g.stroke()}
 g.strokeStyle='#A9F27C';g.lineWidth=2;g.beginPath();
 if(bass){const c=ctx||new OfflineAudioContext(1,1,48000),f=c.createBiquadFilter();f.type='lowshelf';f.frequency.value=p.freq;f.gain.value=p.gain;const x=Float32Array.from({length:300},(_,i)=>20*1000**(i/299)),m=new Float32Array(x.length),ph=new Float32Array(x.length);f.getFrequencyResponse(x,m,ph);for(let i=0;i<m.length;i++){const y=h*.7-(20*Math.log10(m[i]))/30*h*.58;i?g.lineTo(i*w/299,y):g.moveTo(0,y)}}
 else for(let i=0;i<400;i++){const x=i/399*2-1,y=clamp(((1-p.mix)*x+p.mix*shape(x,p.drive,p.mode))*db(p.output),-1,1);i?g.lineTo(i*w/399,h/2-y*h*.44):g.moveTo(0,h/2-y*h*.44)}
 g.stroke();
}
async function load(files){if(loading||!files[0])return;loading=true;transport?.stop();$('#export51').disabled=true;status.textContent='Decoding audio…';try{if(files[0].size>100*1024*1024)throw Error('File exceeds 100 MB.');ctx??=context();b=await ctx.decodeAudioData(await files[0].arrayBuffer());transport??=player(ctx,playerEls(),src=>{nodes=chain(ctx,src,ctx.destination,setting(),bypass);return ()=>{nodes?.dispose();nodes=null}},t=>wave(canvas,b,[],t));transport.set(b);$('#filename51').textContent=files[0].name+' · '+time(b.duration);$('#export51').disabled=false;status.textContent='Play audio and adjust the controls while listening.'}catch(e){b=null;transport?.set(null);status.textContent=e.message}finally{loading=false}}
fileDrop($('#drop51'),load);panelEvents();
function panelEvents(){document.querySelectorAll('.live-setting input,.live-setting select').forEach(x=>x.addEventListener('input',display));$('#original51').onclick=()=>{bypass=true;$('#original51').setAttribute('aria-pressed','true');$('#effect51').setAttribute('aria-pressed','false');display()};$('#effect51').onclick=()=>{bypass=false;$('#original51').setAttribute('aria-pressed','false');$('#effect51').setAttribute('aria-pressed','true');display()}}
$('#export51').onclick=async()=>{if(!b||loading)return;const btn=$('#export51');btn.disabled=true;const sourceBuffer=b,p=setting();try{status.textContent='Rendering WAV…';const o=new OfflineAudioContext(b.numberOfChannels,b.length,b.sampleRate),src=o.createBufferSource();src.buffer=sourceBuffer;chain(o,src,o.destination,p);src.start();const rendered=await o.startRendering();save(wav(rendered),bass?'bass-booster.wav':'audio-distortion.wav');status.textContent='Exported the processed effect (not the A/B bypass).'}catch(e){status.textContent=e.message}finally{btn.disabled=!b||loading}};
window.addEventListener('pagehide',()=>{transport?.stop();ctx?.close()});display();wave(canvas,null);
