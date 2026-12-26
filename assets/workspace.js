/* V5 interactive workspace. Audio data never leaves the browser.
   Graphic previews summarize decoded input; existing engines render actual output. */
const $=s=>document.querySelector(s), panel=$('#tool'), id=panel.dataset.tool, run=$('#run'), settings=$('#settings'), status=$('#status');
const original=$('#original'), result=$('#result'), fileInput=$('#files'), isCalc=!fileInput;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), val=(key,fallback=0)=>Number($('#'+key)?.value??fallback);
const time=t=>Number.isFinite(t)?(Math.floor(t/60)+':'+(t%60).toFixed(2).padStart(5,'0')):'0:00.00';
const editing=new Set(['audio-fade','audio-splitter','audio-loop-maker','audio-crossfade','audio-joiner','add-silence','silence-remover','noise-gate']);
const multi=new Set(['audio-joiner','audio-crossfade']);
const noWave=new Set(['audio-converter','video-to-audio','audio-compressor','audio-to-base64','bit-depth-converter','sample-rate-converter']);
const waveNeeded=!!fileInput&&!noWave.has(id);
const green='#A9F27C', muted='#A9BABB', grid='#304347', dark='#111C20';
let previewError='',files=[], summaries=[], rendered=null, generation=0, resultGeneration=0, sourceMode='A', loading=false, zoom=1, viewStart=0, dirty=false, busy=false, frame=0, dragActive=false;
let waveform, note, waveCanvas, overlay, transport, playButton, aButton,bButton,seek,clock, graph, graphLabel, list, hint;
const actionLabel=run.textContent.trim();
const initialSettings=new Map();
function make(tag,cls='',text=''){const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e}
function button(text,label=text){const b=make('button','mini',text);b.type='button';b.setAttribute('aria-label',label);return b}
function icon(name){const paths={play:'M8 5v14l11-7z',pause:'M8 5v14M16 5v14',back:'M5 6v12m13-12L7 12l11 6z',wave:'M2 12h3l3-7 4 14 4-14 3 7h3',up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7'};return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'}
function setParam(key,number){const input=$('#'+key);if(!input||busy||!Number.isFinite(number))return;let min=Number(input.min||0),max=Number(input.max||100),step=Number(input.step||1);number=clamp(number,min,max);if(Number.isFinite(step)&&step>0)number=clamp(min+Math.round((number-min)/step)*step,min,max);input.value=String(Number(number.toFixed(5)));input.dispatchEvent(new Event('input',{bubbles:true}))}
function updateOutput(input){const out=input.closest('.setting')?.querySelector('output');if(out)out.value=input.value}
function enhanceSettings(){
 // Exact numeric input is more useful for calculators than a long slider.
 if(isCalc)settings.querySelectorAll('input[type=range]').forEach(x=>{x.type='number';x.required=true;x.inputMode='decimal'});
 if(id==='sample-rate-converter'){const old=$('#rate'),sel=make('select');sel.id='rate';for(const rate of [8000,11025,16000,22050,24000,32000,44100,48000,88200,96000]){const opt=make('option','',rate.toLocaleString('en-US')+' Hz');opt.value=rate;sel.append(opt)}sel.value='44100';old.replaceWith(sel);sel.addEventListener('change',()=>updateOutput(sel))}
 if($('#format')){const formats={wav:'WAV',mp3:'MP3',flac:'FLAC',ogg:'OGG (Vorbis)',m4a:'M4A (AAC)'};for(const opt of $('#format').options)opt.textContent=formats[opt.value]||opt.value.toUpperCase()}
 if(id==='audio-converter'||id==='video-to-audio'||id==='audio-compressor'){const label=make('div','setting');label.append(make('span','','Source format'));const out=make('strong','','Choose a file');out.id='source-format';label.append(out);settings.prepend(label)}
 settings.querySelectorAll('input,select').forEach(x=>initialSettings.set(x.id,x.value));
}
enhanceSettings();
// Separate rendering from export and make the operation explicit.
const action=make('div','actionbar');run.before(action);action.append(run);
hint=make('span','action-hint',isCalc?'Estimate only':actionLabel==='Analyze'?'Analysis runs in your browser.':'Preview first, download after rendering.');action.append(hint);
if(settings.querySelector('input,select')){const reset=button('Reset','Reset parameters');action.insertBefore(reset,hint);reset.addEventListener('click',()=>{if(busy)return;for(const [k,v] of initialSettings){const x=$('#'+k);if(x){x.value=v;updateOutput(x)}}if(id==='audio-fade'||id==='audio-crossfade'||id==='audio-channel-extractor')fitSettings();dirtyResult();drawAll();if(isCalc)calculateSoon()})}
panel.classList.add('enhanced');
if(fileInput){
 const drop=$('.drop');drop.addEventListener('dragover',()=>drop.classList.add('dragover'));drop.addEventListener('dragleave',()=>drop.classList.remove('dragover'));drop.addEventListener('drop',()=>drop.classList.remove('dragover'));
 transport=make('div','transport');transport.hidden=true;original.after(transport);aButton=button(multi.has(id)?'First file':'Original',multi.has(id)?'Listen to the first original file':'Listen to original');aButton.className='transport-button';aButton.setAttribute('aria-pressed','true');bButton=button('Result','Listen to processed result');bButton.className='transport-button';bButton.disabled=true;bButton.setAttribute('aria-pressed','false');
 playButton=button('Play','Play or pause');playButton.className='transport-button';playButton.innerHTML=icon('play')+' Play';const rewind=button('','Return to beginning');rewind.innerHTML=icon('back');rewind.className='transport-button';seek=make('input');seek.type='range';seek.min=0;seek.max=1000;seek.step=1;seek.value=0;seek.setAttribute('aria-label','Playback position');clock=make('span','transport-time','0:00.00 / 0:00.00');
 transport.append(aButton,bButton,rewind,playButton,seek,clock);
 aButton.onclick=()=>chooseMode('A',!activeAudio()?.paused);bButton.onclick=()=>chooseMode('B',!activeAudio()?.paused);playButton.onclick=togglePlay;rewind.onclick=()=>{const a=activeAudio();if(a&&Number.isFinite(a.duration)){a.currentTime=0;refreshTransport()}};
 seek.oninput=()=>{const a=activeAudio();if(a&&Number.isFinite(a.duration)){a.currentTime=a.duration*Number(seek.value)/1000;refreshTransport()}};
 for(const a of [original,result])if(a)for(const e of ['loadedmetadata','timeupdate','play','pause','ended','error'])a.addEventListener(e,()=>{refreshTransport();drawWave();if(e==='error'&&a===activeAudio())noteText('Browser playback is unavailable for this format. Conversion may still work.')});
 document.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.target.closest('input,textarea,select,button,a,[contenteditable]')&&!transport.hidden){e.preventDefault();togglePlay()}});
 if(waveNeeded)buildWave();
 if(multi.has(id)){list=make('div','file-list');list.hidden=true;original.before(list)}
}
function activeAudio(){return sourceMode==='B'&&result&&!result.hidden?result:original}
function pauseAll(){original?.pause();result?.pause()}
function chooseMode(mode,resume=false){
 if(mode==='B'&&(!result||result.hidden))return;
 const prev=activeAudio(),pos=prev?.currentTime||0;pauseAll();sourceMode=mode;const a=activeAudio();
 if(a&&Number.isFinite(a.duration)){try{a.currentTime=Math.min(pos,a.duration)}catch{}}
 zoom=1;viewStart=0;refreshTransport();drawWave();if(resume)a?.play().catch(()=>noteText('Playback is unavailable in this browser.'));
}
function togglePlay(){const a=activeAudio();if(!a||!a.src)return;if(a.paused)a.play().catch(()=>noteText('Playback is unavailable for this file.'));else a.pause();refreshTransport()}
function refreshTransport(){
 if(!transport)return;const a=activeAudio();bButton.disabled=!result||result.hidden;aButton.setAttribute('aria-pressed',String(sourceMode==='A'));bButton.setAttribute('aria-pressed',String(sourceMode==='B'));
 playButton.disabled=!a?.src;playButton.innerHTML=icon(a&&!a.paused?'pause':'play')+(a&&!a.paused?' Pause':' Play');
 const dur=a?.duration||0,cur=a?.currentTime||0;clock.textContent=time(cur)+' / '+time(dur);seek.value=dur&&Number.isFinite(dur)?Math.round(cur/dur*1000):0;seek.disabled=!dur||!Number.isFinite(dur);
}
function buildWave(){
 waveform=make('section','workspace');waveform.hidden=true;waveform.setAttribute('aria-label','Audio timeline');
 const top=make('div','workspace-top');top.append(make('strong','','Waveform'));const tools=make('div','wave-tools');const left=button('‹','Scroll waveform left'),minus=button('−','Zoom out'),fit=button('Fit','Fit complete waveform'),plus=button('+','Zoom in'),right=button('›','Scroll waveform right');tools.append(left,minus,fit,plus,right);top.append(tools);
 const shell=make('div','wave-shell');waveCanvas=make('canvas');waveCanvas.setAttribute('aria-label','Waveform of the selected audio');overlay=make('div','wave-overlay');shell.append(waveCanvas,overlay);note=make('p','wave-note','Import audio to display its waveform.');waveform.append(top,shell,note);original.before(waveform);
 const changeZoom=factor=>{const d=extent().total||1,center=viewStart+d/(2*zoom);zoom=clamp(zoom*factor,1,16);viewStart=clamp(center-d/(2*zoom),0,d-d/zoom);drawWave()};
 minus.onclick=()=>changeZoom(.5);plus.onclick=()=>changeZoom(2);fit.onclick=()=>{zoom=1;viewStart=0;drawWave()};const pan=dir=>{let total=extent().total||1;viewStart=clamp(viewStart+dir*total/zoom*.7,0,total-total/zoom);drawWave()};left.onclick=()=>pan(-1);right.onclick=()=>pan(1);
 // Clicking the waveform seeks in the current preview; drag handles change actual settings.
 waveCanvas.addEventListener('pointerdown',e=>{if(e.button!==0||busy)return;const a=activeAudio();if(!a||!Number.isFinite(a.duration))return;let t=xTime(e.clientX);if(id==='add-silence'&&sourceMode==='A')t-=val('before');if(multi.has(id)&&sourceMode==='A')t=Math.min(t,a.duration);a.currentTime=clamp(t,0,a.duration);refreshTransport();drawWave()});
 new ResizeObserver(()=>drawWave()).observe(shell);
}
function noteText(text){if(note)note.textContent=text;else if(hint)hint.textContent=text}
function fitSettings(){
 const d=summaries[0]?.duration;if(!d)return;
 if(id==='audio-fade'){for(const k of ['fadein','fadeout']){let x=$('#'+k);x.max=String(d);x.step=d<2?'.01':'.1';if(Number(x.value)>d)x.value=String(Math.max(0,d/2));updateOutput(x)}}
 if(id==='audio-crossfade'&&summaries[1]){let x=$('#seconds'),max=Math.max(.001,Math.min(summaries[0].duration,summaries[1].duration));x.max=String(max);x.min=String(Math.min(.1,max));x.step=max<1?'.001':'.1';x.value=String(clamp(Number(x.value),Number(x.min),max));updateOutput(x)}
 if(id==='audio-channel-extractor'){let x=$('#channel');x.max=summaries[0].channels;x.value=String(clamp(Number(x.value),1,Number(x.max)));updateOutput(x)}
}
async function summarize(file,phase=false,quiet=false){
 if(file.size>100*1024*1024)throw Error('Waveform preview is limited to files up to 100 MB.');
 const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Audio decoding is not supported.');
 const ac=new AC();let b;try{b=await ac.decodeAudioData(await file.arrayBuffer());}finally{await ac.close().catch(()=>{})}
 const n=Math.min(2400,b.length),ch=Array.from({length:b.numberOfChannels},(_,c)=>b.getChannelData(c)),lo=new Float32Array(n),hi=new Float32Array(n),per=[],means=[];let peak=0,sum=0;
 for(const a of ch){const l=new Float32Array(n),h=new Float32Array(n);let signed=0;for(let i=0;i<n;i++){let start=Math.floor(i*b.length/n),end=Math.max(start+1,Math.floor((i+1)*b.length/n));let min=0,max=0;for(let k=start;k<end;k++){let x=a[k]||0;min=Math.min(min,x);max=Math.max(max,x);peak=Math.max(peak,Math.abs(x));sum+=x*x;signed+=x}l[i]=min;h[i]=max;lo[i]=Math.min(lo[i],min);hi[i]=Math.max(hi[i],max)}per.push({lo:l,hi:h});means.push(signed/b.length)}
 let phasePoints=[];if(phase&&ch.length>=2){for(let q=0;q<Math.min(b.length,2500);q++){let k=Math.floor(q*b.length/Math.min(b.length,2500));phasePoints.push([(ch[0][k]+ch[1][k])/2,(ch[0][k]-ch[1][k])/2])}}
 let quietFrames=null,hop=0;if(quiet){hop=Math.max(1,Math.round(b.sampleRate*.01));quietFrames=new Float32Array(Math.ceil(b.length/hop));for(let j=0;j<quietFrames.length;j++){let p=0;for(const a of ch)for(let k=j*hop;k<Math.min(b.length,(j+1)*hop);k++)p=Math.max(p,Math.abs(a[k]));quietFrames[j]=p}}
 return {name:file.name||'Rendered audio',duration:b.duration,rate:b.sampleRate,channels:b.numberOfChannels,lo,hi,per,peak,rms:Math.sqrt(sum/(b.length*b.numberOfChannels)),phasePoints,quietFrames,hop,means};
}
function renderList(){
 if(!list)return;list.replaceChildren();list.hidden=files.length===0;files.forEach((f,i)=>{const row=make('div','file-row');row.append(make('strong','',String(i+1).padStart(2,'0')),make('span','',f.name));if(id==='audio-joiner'){const up=button('↑','Move '+f.name+' up'),down=button('↓','Move '+f.name+' down');up.disabled=i===0||busy;down.disabled=i===files.length-1||busy;function move(dir){let next=files.slice();[next[i],next[i+dir]]=[next[i+dir],next[i]];document.dispatchEvent(new CustomEvent('chrysa:reorder',{detail:next}))}up.onclick=()=>move(-1);down.onclick=()=>move(1);row.append(up,down)}row.title=f.name;list.append(row)})
}
document.addEventListener('chrysa:files',async e=>{
 const token=++generation;resultGeneration++;files=Array.from(e.detail||[]);previewError='';summaries=[];rendered=null;dirty=false;sourceMode='A';zoom=1;viewStart=0;panel.classList.toggle('has-file',files.length>0);$('.drop strong').textContent=files.length?(multi.has(id)?'Change audio files':id==='video-to-audio'?'Change video file':'Change audio file'):(multi.has(id)?'Drop audio files here':id==='video-to-audio'?'Drop a video file here':'Drop an audio file here');
 if($('#source-format'))$('#source-format').textContent=files[0]?(files[0].name.split('.').pop()||'Unknown').toUpperCase()+' · '+(files[0].size/1e6).toFixed(2)+' MB':'Choose a file';
 if(transport)transport.hidden=!files.length;renderList();refreshTransport();drawGraph();
 if(!waveform)return;waveform.hidden=!files.length;if(!files.length){drawWave();return}
 loading=true;noteText('Decoding audio waveform…');drawWave();
 const canRun=!run.disabled;run.disabled=true;
 try{const targets=multi.has(id)?files.slice(0,12):files.slice(0,1);for(const f of targets){let info=await summarize(f,id==='audio-phase-analyzer',id==='silence-remover'||id==='noise-gate');if(token!==generation)return;summaries.push(info)}fitSettings();}
 catch(error){if(token!==generation)return;previewError='Waveform unavailable: '+(error.message||'unsupported format')+'. You can still try processing.';noteText(previewError)}
 finally{if(token===generation){loading=false;if(!busy)run.disabled=!canRun;drawAll();refreshTransport()}}
});
// layout model for all time-based views.
function extent(){
 if(sourceMode==='B'){return {items:rendered?[{s:rendered,start:0,lane:0}]:[],total:rendered?.duration||(Number.isFinite(result?.duration)?result.duration:1)||1,lanes:1}}
 const a=summaries[0];if(!a)return {items:[],total:1,lanes:1};
 if(id==='audio-joiner'){let t=0;const items=summaries.map(s=>{let item={s,start:t,lane:0};t+=s.duration;return item});return {items,total:t,lanes:1}}
 if(id==='audio-crossfade'&&summaries[1]){let b=summaries[1],overlap=Math.min(a.duration,b.duration,val('seconds',.1)),start=a.duration-overlap;return {items:[{s:a,start:0,lane:0},{s:b,start,lane:1}],total:start+b.duration,lanes:2,overlapStart:start,overlapEnd:a.duration}}
 if(id==='add-silence'){return {items:[{s:a,start:val('before'),lane:0}],total:a.duration+val('before')+val('after'),lanes:1}}
 if((id==='audio-channel-extractor'||id==='audio-phase-analyzer'||id==='stereo-widener')&&a.channels>=2){return {items:a.per.slice(0,Math.min(8,a.channels)).map((p,lane)=>({s:{...a,lo:p.lo,hi:p.hi},start:0,lane})),total:a.duration,lanes:Math.min(8,a.channels)}}
 return {items:[{s:a,start:0,lane:0}],total:a.duration,lanes:1};
}
function canvasSize(c){const w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight),dpr=Math.min(2,window.devicePixelRatio||1);if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);return {g,w,h}}
function xTime(clientX,frozen=null){const rect=waveCanvas.getBoundingClientRect(),data=frozen||extent(),width=data.total/zoom;return viewStart+clamp((clientX-rect.left)/rect.width,0,1)*width}
function paramsForWave(data){
 if(sourceMode==='B'||!summaries[0])return [];
 const d=summaries[0].duration;
 if(id==='audio-fade')return [{key:'fadein',x:val('fadein'),label:'Fade in',map:t=>t},{key:'fadeout',x:d-val('fadeout'),label:'Fade out',map:t=>d-t}];
 if(id==='audio-splitter')return [{key:'point',x:d*val('point')/100,label:'Split point',map:t=>t/d*100}];
 if(id==='audio-loop-maker')return [{key:'loopStart',x:d*val('loopStart')/100,label:'Loop start',map:t=>Math.min(t/d*100,val('loopEnd')-.1)},{key:'loopEnd',x:d*val('loopEnd')/100,label:'Loop end',map:t=>Math.max(t/d*100,val('loopStart')+.1)}];
 if(id==='audio-crossfade'&&summaries[1])return [{key:'seconds',x:data.overlapStart,label:'Crossfade start',map:t=>d-t}];
 return [];
}
function quietRegions(s){if(!s?.quietFrames)return [];const threshold=10**(val('threshold',-45)/20),frames=s.quietFrames,min=id==='silence-remover'?Math.ceil(val('minimum',.5)*s.rate/s.hop):1,out=[];for(let i=0;i<frames.length;){if(frames[i]>=threshold){i++;continue}let j=i+1;while(j<frames.length&&frames[j]<threshold)j++;if(j-i>=min)out.push([i*s.hop/s.rate,Math.min(s.duration,j*s.hop/s.rate)]);i=j}return out}
function paintLine(g,points,color=green,width=1.5){g.strokeStyle=color;g.lineWidth=width;g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke()}
function drawWave(){
 if(!waveCanvas||waveform.hidden)return;let {g,w,h}=canvasSize(waveCanvas),data=extent(),total=Math.max(.001,data.total||1),width=total/zoom;
 viewStart=clamp(viewStart,0,Math.max(0,total-width));const x=t=>(t-viewStart)/width*w,bodyH=h-23,laneH=bodyH/data.lanes;
 g.fillStyle=dark;g.fillRect(0,0,w,h);g.font='10px system-ui';g.textAlign='left';g.textBaseline='middle';
 for(let i=0;i<=8;i++){const xx=i*w/8;g.strokeStyle=grid;g.lineWidth=1;g.beginPath();g.moveTo(xx,0);g.lineTo(xx,bodyH);g.stroke();if(i<8){g.fillStyle=muted;g.fillText(time(viewStart+width*i/8),xx+3,h-10)}}
 if(!data.items.length){g.fillStyle=muted;g.textAlign='center';g.fillText(loading?'Decoding waveform…':sourceMode==='B'?'Preparing result waveform…':'Waveform unavailable',w/2,bodyH/2);syncHandles([],data);if(previewError&&sourceMode==='A')noteText(previewError);return}
 g.save();g.beginPath();g.rect(0,0,w,bodyH);g.clip();
 if(sourceMode==='A'){
  if(id==='audio-fade'){g.fillStyle='#A9F27C15';g.fillRect(x(0),0,x(val('fadein'))-x(0),bodyH);g.fillRect(x(total-val('fadeout')),0,x(total)-x(total-val('fadeout')),bodyH)}
  if(id==='audio-loop-maker'){g.fillStyle='#A9F27C1c';g.fillRect(x(total*val('loopStart')/100),0,width?total*(val('loopEnd')-val('loopStart'))/100/width*w:0,bodyH)}
  if(id==='audio-crossfade'&&data.overlapStart!=null){g.fillStyle='#A9F27C26';g.fillRect(x(data.overlapStart),0,x(data.overlapEnd)-x(data.overlapStart),bodyH)}
  if(id==='add-silence'){g.fillStyle='#A9F27C12';g.fillRect(x(0),0,x(val('before'))-x(0),bodyH);g.fillRect(x(total-val('after')),0,x(total)-x(total-val('after')),bodyH)}
  if(id==='silence-remover'||id==='noise-gate'){g.fillStyle='#dfab6830';for(const [a,b] of quietRegions(summaries[0]))g.fillRect(x(a),0,Math.max(1,x(b)-x(a)),bodyH)}
 }
 data.items.forEach(({s,start,lane},i)=>{
  let cy=laneH*(lane+.5),n=s.lo.length;g.strokeStyle=grid;g.beginPath();g.moveTo(x(start),cy);g.lineTo(x(start+s.duration),cy);g.stroke();
  g.lineWidth=1;g.strokeStyle=sourceMode==='B'?green:'#83b49a';g.beginPath();
  const x0=Math.max(0,Math.floor(x(start))),x1=Math.min(w,Math.ceil(x(start+s.duration)));
  for(let px=x0;px<x1;px+=1.35){const t=viewStart+px/w*width-start,loi=clamp(Math.floor(t/s.duration*n),0,n-1),hii=clamp(Math.floor((t+width/w*1.35)/s.duration*n),loi,n-1);let lo=0,hi=0;for(let k=loi;k<=hii;k++){lo=Math.min(lo,s.lo[k]);hi=Math.max(hi,s.hi[k])}g.moveTo(px,cy-hi*laneH*.44);g.lineTo(px,cy-lo*laneH*.44)}g.stroke();
  if(sourceMode==='A'&&id==='audio-fade'){g.strokeStyle=green;g.beginPath();for(let px=x0;px<x1;px+=1.35){let t=viewStart+px/w*width,amp=clamp(Math.min(1,val('fadein')?t/val('fadein'):1,val('fadeout')?(s.duration-t)/val('fadeout'):1),0,1);const shape=$('#fadecurve')?.value;if(shape==='smooth')amp=Math.sin(amp*Math.PI/2);if(shape==='exponential')amp*=amp;let k=clamp(Math.floor(t/s.duration*n),0,n-1);g.moveTo(px,cy-s.hi[k]*amp*laneH*.44);g.lineTo(px,cy-s.lo[k]*amp*laneH*.44)}g.stroke()}
  if(data.lanes>1||id==='audio-joiner'){g.fillStyle='#d5e0dc';g.font='10px system-ui';g.fillText(id==='audio-joiner'?String(i+1):data.lanes===2&&id!=='audio-crossfade'?(lane===0?'L':'R'):String(lane+1),Math.max(4,x(start)+4),lane*laneH+10)}
  if(id==='audio-joiner'){g.strokeStyle='#A9F27C70';g.beginPath();g.moveTo(x(start),0);g.lineTo(x(start),bodyH);g.stroke()}
 });
 if(sourceMode==='A'&&id==='audio-fade'){const d=total,fi=val('fadein'),fo=val('fadeout'),pts=[];for(let i=0;i<=160;i++){let t=d*i/160,a=clamp(Math.min(1,fi?t/fi:1,fo?(d-t)/fo:1),0,1);if($('#fadecurve')?.value==='smooth')a=Math.sin(a*Math.PI/2);if($('#fadecurve')?.value==='exponential')a*=a;pts.push([x(t),bodyH-9-a*(bodyH-19)])}paintLine(g,pts,green,1.8)}
 if(sourceMode==='A'&&id==='audio-crossfade'&&data.overlapStart!=null){paintLine(g,[[x(data.overlapStart),12],[x(data.overlapEnd),laneH-8]],green);paintLine(g,[[x(data.overlapStart),bodyH-8],[x(data.overlapEnd),laneH+12]],green)}
 if(sourceMode==='A'&&id==='audio-channel-extractor'&&data.lanes>1){let l=val('channel',1)-1;g.fillStyle='#A9F27C15';g.fillRect(0,laneH*l,w,laneH)}
 const a=activeAudio(),cur=(a?.currentTime||0)+(sourceMode==='A'&&id==='add-silence'?val('before'):0);
 paintLine(g,[[x(cur),0],[x(cur),bodyH]],'#f1f5f6',1.2);g.restore();
 syncHandles(paramsForWave(data),data);
 let desc=sourceMode==='B'?'Rendered waveform · '+time(total):time(total)+' · '+(summaries[0]?.channels||1)+' ch · '+(summaries[0]?.rate||0)+' Hz (decoded)';
 if(sourceMode==='A'){if(id==='audio-fade')desc='Drag the fade handles · '+time(total);if(id==='audio-loop-maker')desc='Drag to select loop region · '+time(total*(val('loopEnd')-val('loopStart'))/100)+' × '+val('repeats');if(id==='audio-splitter')desc='Drag split point · '+time(total*val('point')/100);if(id==='audio-crossfade')desc='Drag overlap start · '+val('seconds').toFixed(2)+' s overlap';if(id==='silence-remover')desc='Amber areas will be removed · '+quietRegions(summaries[0]).reduce((n,[a,b])=>n+b-a,0).toFixed(2)+' s';if(id==='noise-gate')desc='Amber areas are below threshold (gate timing is approximate).';if(id==='audio-joiner'&&files.length>summaries.length)desc+=' · first '+summaries.length+' decoded files displayed'}
 noteText(desc);
}
function syncHandles(handles,data){
 if(!overlay)return;const keys=new Set(handles.map(p=>p.key));for(const b of [...overlay.children])if(!keys.has(b.dataset.key))b.remove();
 for(const p of handles){let b=overlay.querySelector('[data-key="'+p.key+'"]');if(!b){b=button('',p.label);b.className='wave-handle';b.dataset.key=p.key;b.setAttribute('role','slider');overlay.append(b);let frozen=null;
  b.addEventListener('pointerdown',e=>{if(busy)return;e.preventDefault();dragActive=true;frozen=extent();b.setPointerCapture(e.pointerId)});
  b.addEventListener('pointermove',e=>{if(!dragActive||!b.hasPointerCapture(e.pointerId))return;const param=paramsForWave(extent()).find(o=>o.key===b.dataset.key);if(param)setParam(param.key,param.map(xTime(e.clientX,frozen)))});
  const stop=()=>{dragActive=false;frozen=null};b.addEventListener('pointerup',stop);b.addEventListener('pointercancel',stop);b.addEventListener('lostpointercapture',stop);
  b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();const x=$('#'+b.dataset.key);const delta=['ArrowLeft','ArrowDown'].includes(e.key)?-1:1;setParam(x.id,e.key==='Home'?Number(x.min):e.key==='End'?Number(x.max):Number(x.value)+delta*Number(x.step||1))})
 }
 const input=$('#'+p.key),fraction=(p.x-viewStart)/(data.total/zoom);b.style.left=(clamp(fraction,0,1)*100)+'%';b.hidden=fraction<0||fraction>1;b.setAttribute('aria-valuemin',input.min);b.setAttribute('aria-valuemax',input.max);b.setAttribute('aria-valuenow',input.value);b.setAttribute('aria-valuetext',p.label+' '+input.value);b.title=p.label+': '+input.value;b.disabled=busy;
 }
}
const graphTypes={
 'bass-booster':'Frequency response','treble-booster':'Frequency response','equalizer':'Frequency response','audio-low-pass':'Frequency response','audio-high-pass':'Frequency response','telephone-voice':'Frequency response','hum-remover':'Frequency response',
 'audio-compressor-effect':'Static transfer curve (approx.)','audio-distortion':'Soft clipping transfer curve','audio-delay':'Echo pattern','audio-reverb':'Reverb impulse envelope','slowed-reverb':'Reverb impulse envelope','audio-panner':'Stereo position','stereo-widener':'Stereo width','8d-audio':'Pan trajectory',
 'audio-phase-analyzer':'Stereo phase (decoded samples)','audio-dynamic-range':'Signal levels (decoded)','audio-file-analyzer':'Signal levels (decoded)','dc-offset-remover':'DC offset (decoded)','pitch-shifter':'Pitch / duration','audio-speed-changer':'Playback speed','nightcore-maker':'Speed / pitch','voice-changer':'Speed / pitch','432-hz-converter':'Reference pitch','de-esser':'Sibilance frequency (control illustration)'
};
const frequencyTools=new Set(['bass-booster','treble-booster','equalizer','audio-low-pass','audio-high-pass','telephone-voice','hum-remover']);
if(graphTypes[id]){
 const box=make('section','dsp-panel');const top=make('div','workspace-top');top.append(make('strong','',graphTypes[id]));graphLabel=make('span','','');top.append(graphLabel);graph=make('canvas');graph.setAttribute('aria-label',graphTypes[id]);box.append(top,graph);settings.before(box);new ResizeObserver(()=>drawGraph()).observe(box);
 graph.addEventListener('pointerdown',e=>{if(busy)return;if(!['bass-booster','treble-booster','equalizer','audio-low-pass','audio-high-pass','hum-remover','audio-panner'].includes(id))return;graph.setPointerCapture(e.pointerId);adjustGraph(e)});
 graph.addEventListener('pointermove',e=>{if(graph.hasPointerCapture(e.pointerId))adjustGraph(e)});
 if(['bass-booster','treble-booster','equalizer','audio-low-pass','audio-high-pass','hum-remover','audio-panner'].includes(id))graph.style.cursor='crosshair';
}
function plotRect(w,h){return {l:39,r:w-16,t:15,b:h-27}}
function adjustGraph(e){
 const r=graph.getBoundingClientRect(),p=plotRect(r.width,r.height),x=clamp((e.clientX-r.left-p.l)/(p.r-p.l),0,1),y=clamp((e.clientY-r.top-p.t)/(p.b-p.t),0,1);
 if(id==='audio-panner'){setParam('pan',2*x-1);return}
 const rate=summaries[0]?.rate||44100,f=20*Math.pow(Math.min(20000,rate*.49)/20,x),gain=24-y*60;
 if(id==='equalizer'){const k=f<450?'low':f<2200?'mid':'high';setParam(k,gain);return}
 if($('#freq'))setParam('freq',f);
 if($('#gain'))setParam('gain',gain);
}
let filterContext=null,filterRate=0;
function responseAt(freqs,rate){
 if(!filterContext||rate!==filterRate){filterContext=new OfflineAudioContext(1,1,rate);filterRate=rate}
 const curves=[];
 function add(type,f,gain=0,q=1){const n=filterContext.createBiquadFilter();n.type=type;n.frequency.value=clamp(f,0,rate*.49);n.gain.value=gain;n.Q.value=q;const amp=new Float32Array(freqs.length),phase=new Float32Array(freqs.length);n.getFrequencyResponse(freqs,amp,phase);curves.push(amp)}
 if(id==='bass-booster')add('lowshelf',val('freq'),val('gain'));if(id==='treble-booster')add('highshelf',val('freq'),val('gain'));if(id==='equalizer'){add('lowshelf',180,val('low'));add('peaking',1000,val('mid'));add('highshelf',5000,val('high'))}
 if(id==='audio-low-pass')add('lowpass',val('freq'));if(id==='audio-high-pass')add('highpass',val('freq'));if(id==='telephone-voice'){add('highpass',300);add('lowpass',3400)}if(id==='hum-remover')for(let k=1;k<=5;k++)add('notch',val('freq')*k,0,25);
 return Array.from(freqs,(_,i)=>20*Math.log10(Math.max(1e-8,curves.reduce((a,c)=>a*c[i],1))));
}
function drawGraph(){
 if(!graph)return;let {g,w,h}=canvasSize(graph);const p=plotRect(w,h);if(p.r<=p.l||p.b<=p.t)return;
 const W=p.r-p.l,H=p.b-p.t;g.fillStyle=dark;g.fillRect(0,0,w,h);g.font='10px system-ui';g.textBaseline='middle';g.fillStyle=muted;
 const x=v=>p.l+W*v,y=v=>p.b-H*v;
 function text(t,xx,yy,align='left'){g.textAlign=align;g.fillStyle=muted;g.fillText(t,xx,yy)}
 function axes(xLabels,yLabels){for(let i=0;i<xLabels.length;i++){let xx=x(i/(xLabels.length-1||1));paintLine(g,[[xx,p.t],[xx,p.b]],grid,1);text(xLabels[i],xx,p.b+13,'center')}for(let i=0;i<yLabels.length;i++){let yy=y(i/(yLabels.length-1||1));paintLine(g,[[p.l,yy],[p.r,yy]],grid,1);text(yLabels[i],p.l-6,yy,'right')}}
 function line(fn,min=0,max=1){let points=[];for(let i=0;i<=200;i++){let v=i/200;points.push([x(v),y(clamp(fn(min+(max-min)*v),0,1))])}paintLine(g,points,green,2)}
 const info=summaries[0];graphLabel.textContent='';
 if(frequencyTools.has(id)){
  let rate=info?.rate||44100,max=Math.min(20000,rate*.49),f=new Float32Array(400);for(let i=0;i<f.length;i++)f[i]=20*(max/20)**(i/(f.length-1));axes([],['−36','−24','−12','0','12','24']);for(let hz of [20,50,100,200,500,1000,2000,5000,10000,20000]){if(hz>max)continue;let xx=x(Math.log(hz/20)/Math.log(max/20));paintLine(g,[[xx,p.t],[xx,p.b]],grid,1);text(hz>=1000?hz/1000+'k':String(hz),xx,p.b+13,'center')}text('dB',12,7);text('Hz',w-5,h-8,'right');try{let db=responseAt(f,rate);paintLine(g,db.map((d,i)=>[x(i/(f.length-1)),y(clamp((d+36)/60,0,1))]),green,2)}catch{graphLabel.textContent='Response unavailable'}
  if($('#freq'))graphLabel.textContent=val('freq')+' Hz'+($('#gain')?' · '+val('gain')+' dB':'');else graphLabel.textContent=id==='equalizer'?'Drag near low, mid or high band':'300–3400 Hz';
 }else if(id==='audio-compressor-effect'){
  axes(['−60','−45','−30','−15','0'],['−60','−45','−30','−15','0']);paintLine(g,[[x(0),y(0)],[x(1),y(1)]],muted,1);
  const t=val('threshold'),r=val('ratio'),k=30;line(db=>{let out=db;if(db>t+k/2)out=t+(db-t)/r;else if(db>t-k/2)out=db+(1/r-1)*(db-t+k/2)**2/(2*k);return (out+60)/60},-60,0);graphLabel.textContent=t+' dB · '+r+':1';
 }else if(id==='audio-distortion'){axes(['−1','−.5','0','.5','1'],['−1','0','1']);const a=val('drive',1);line(v=>(Math.tanh(v*a)/Math.tanh(a)+1)/2,-1,1);graphLabel.textContent='Drive '+a.toFixed(1)}
 else if(id==='audio-delay'){const d=val('delay')/1000,fb=val('feedback')/100,mix=val('mix')/100;axes(['0',d*2+'s',d*4+'s',d*6+'s',d*8+'s'],['0','.5','1']);for(let i=0;i<=8;i++){const a=i===0?1-mix:mix*fb**(i-1);paintLine(g,[[x(i/8),y(0)],[x(i/8),y(a)]],green,3)}graphLabel.textContent=val('delay')+' ms · '+val('feedback')+'% feedback'}
 else if(id==='audio-reverb'||id==='slowed-reverb'){const d=id==='audio-reverb'?val('decay'):2,mix=id==='audio-reverb'?val('mix')/100:val('wet');axes(['0',(d/2).toFixed(1)+'s',d.toFixed(1)+'s'],['0','.5','1']);line(v=>(1-v)**3*mix);graphLabel.textContent=d.toFixed(1)+' s · '+Math.round(mix*100)+'% wet'}
 else if(id==='audio-panner'||id==='stereo-widener'){const stereo=id==='stereo-widener';axes(['L','Center','R'],[]);paintLine(g,[[x(0),y(.5)],[x(1),y(.5)]],muted,2);const p0=stereo?clamp(.5-val('width')/400,0,1):clamp((val('pan')+1)/2,0,1),p1=stereo?clamp(.5+val('width')/400,0,1):p0; if(stereo){g.fillStyle='#A9F27C25';g.fillRect(x(p0),y(.65),x(p1)-x(p0),H*.3)}for(const v of stereo?[p0,p1]:[p0]){g.fillStyle=green;g.beginPath();g.arc(x(v),y(.5),7,0,Math.PI*2);g.fill()}graphLabel.textContent=stereo?val('width')+'% width':(val('pan')===0?'Center':Math.round(Math.abs(val('pan'))*100)+'% '+(val('pan')<0?'left':'right'))}
 else if(id==='8d-audio'){const d=val('period');axes(['0',(d/2).toFixed(1)+'s',d.toFixed(1)+'s'],['L','Center','R']);line(v=>.5+.475*Math.sin(v*Math.PI*2));graphLabel.textContent=d+' s rotation period'}
 else if(id==='audio-phase-analyzer'){axes(['−1','Side','1'],['−1','Mid','1']);if(info?.phasePoints?.length){g.fillStyle='#A9F27C66';for(const [m,s] of info.phasePoints)g.fillRect(x((s+1)/2),y((m+1)/2),2,2);graphLabel.textContent='Mid / side oscilloscope'}else graphLabel.textContent='Choose stereo audio'}
 else if(id==='audio-file-analyzer'||id==='audio-dynamic-range'){axes([],['−60','−45','−30','−15','0']);if(info){let dB=v=>20*Math.log10(Math.max(1e-12,v));for(const [i,name,v] of [[0,'Peak',info.peak],[1,'RMS',info.rms]]){const db=dB(v),z=clamp((db+60)/60,0,1);g.fillStyle=i? '#6C9D86':green;g.fillRect(x(.25+i*.42)-24,y(z),48,H*z);text(name,x(.25+i*.42),p.b+13,'center');text((v?db.toFixed(1):'−∞')+' dBFS',x(.25+i*.42),Math.max(p.t+8,y(z)-10),'center')}graphLabel.textContent='Not LUFS'}else graphLabel.textContent='Choose audio'}
 else if(id==='dc-offset-remover'){const mean=info?.means||[],max=Math.max(.01,...mean.map(Math.abs));axes([],['−'+max.toFixed(3),'0',max.toFixed(3)]);if(mean.length){mean.forEach((v,i)=>{const xx=x((i+.5)/mean.length),yy=y(.5+v/(2*max));paintLine(g,[[xx,y(.5)],[xx,yy]],green,8);text('Ch '+(i+1),xx,p.b+13,'center');text(v.toFixed(5),xx,clamp(yy-9,p.t+6,p.b-6),'center')});graphLabel.textContent='Input mean · target zero'}else graphLabel.textContent='Choose audio to measure the offset'}
 else if(id==='de-esser'){axes(['0','5k','10k','15k','20k'],['0','Target','High']);let freq=val('freq'),amount=val('amount');g.fillStyle='#A9F27C25';g.fillRect(x(freq/20000),p.t,x(1)-x(freq/20000),H);paintLine(g,[[x(freq/20000),p.t],[x(freq/20000),p.b]],green,2);graphLabel.textContent=freq+' Hz · max '+amount+'% reduction'}
 else {let ratio=id==='432-hz-converter'?432/440:id==='pitch-shifter'||id==='voice-changer'?2**(val('pitch')/12):val('speed',1);axes([],['0','1×','2×']);for(const [i,name,v] of [[0,'Original',1],[1,'Adjusted',ratio]]){g.fillStyle=i?green:'#6C9D86';g.fillRect(x(.3+i*.4)-28,y(v/2),56,H*v/2);text(name,x(.3+i*.4),p.b+13,'center');text(v.toFixed(2)+'×',x(.3+i*.4),Math.max(p.t+8,y(v/2)-9),'center')}graphLabel.textContent=id==='432-hz-converter'?'440 → 432 Hz':id==='pitch-shifter'?val('pitch')+' semitones · duration preserved approximately':id==='voice-changer'?val('pitch')+' semitones · '+ratio.toFixed(2)+'× speed':ratio.toFixed(2)+'× speed';if(info&&id!=='pitch-shifter')graphLabel.textContent+=' · estimated '+time(info.duration/ratio)}
}
function drawAll(){drawWave();drawGraph()}
function dirtyResult(){
 if(busy)return;
 const dl=$('#download'),dls=$('#downloads'),vis=$('#visual');
 let old=(result&&!result.hidden)||(dl&&!dl.hidden)||(dls&&dls.children.length)||(vis&&!vis.hidden)||status.textContent.trim();
 if(!old||isCalc)return;dirty=true;resultGeneration++;rendered=null;pauseAll();if(result)result.hidden=true;if(dl)dl.hidden=true;if(dls)dls.hidden=true;if(vis)vis.hidden=true;sourceMode='A';status.textContent='Settings changed. Generate a new result to update the preview.';status.className='';refreshTransport();
}
let calcTimer=0;
function calculateSoon(){clearTimeout(calcTimer);calcTimer=setTimeout(()=>{if(!busy&&[...settings.querySelectorAll('input')].every(x=>x.checkValidity()))run.click()},100)}
settings.addEventListener('input',e=>{
 const x=e.target;if(!x.matches('input,select')||busy)return;
 if(id==='audio-loop-maker'){const a=$('#loopStart'),b=$('#loopEnd');if(Number(a.value)>=Number(b.value)){if(x===a)a.value=String(Math.max(0,Number(b.value)-.1));else b.value=String(Math.min(100,Number(a.value)+.1))}updateOutput(a);updateOutput(b)}
 updateOutput(x);dirtyResult();drawAll();if(isCalc)calculateSoon();
});
settings.addEventListener('change',e=>{if(e.target.matches('select')){dirtyResult();drawAll()}});
run.addEventListener('click',e=>{if(run.dataset.busy){pauseAll();dirty=false;rendered=null;resultGeneration++;if($('#downloads'))$('#downloads').hidden=false;sourceMode='A';refreshTransport()}});
if(isCalc){run.addEventListener('click',()=>{if(![...settings.querySelectorAll('input')].every(x=>x.checkValidity()))status.textContent='Enter values within the displayed limits.'})}
function splitPreviews(){if(id!=='audio-splitter')return;const downloads=$('#downloads');if(!downloads)return;for(const a of [...downloads.querySelectorAll('a[download]')]){if(a.dataset.previewAdded)return;a.dataset.previewAdded='1';const b=button('Listen to '+a.download.replace('.wav',''),'Preview '+a.download);b.addEventListener('click',()=>{pauseAll();result.src=a.href;result.hidden=false;chooseMode('B',false);togglePlay()});a.before(b)}}
let lastBusy=false;
function refreshBusy(){
 busy=!!run.dataset.busy;panel.dataset.busy=String(busy);run.textContent=busy?'Working…':actionLabel;if(busy&&!lastBusy){status.className='';renderList()}settings.querySelectorAll('input,select').forEach(x=>x.disabled=busy);panel.querySelectorAll('.actionbar .mini').forEach(x=>x.disabled=busy);
 if(lastBusy&&!busy){const t=status.textContent;if(t&&!t.startsWith('Done.')&&!t.startsWith('Estimated')&&!t.startsWith('Duration:')&&!t.startsWith('Correlation:')&&!t.startsWith('No reliable tempo'))status.className='error';else status.className='success';dirty=false;renderList();splitPreviews()}
 lastBusy=busy;
}
new MutationObserver(refreshBusy).observe(run,{attributes:true,attributeFilter:['data-busy']});
if(result){
 let seen='';
 new MutationObserver(async()=>{
  if(result.hidden||!result.src){if(sourceMode==='B')sourceMode='A';refreshTransport();return}
  refreshTransport();
  if(result.src===seen)return;seen=result.src;
  const token=++resultGeneration;rendered=null;chooseMode('B',false);if(!waveNeeded)return;
  try{const response=await fetch(result.src);const blob=await response.blob();const data=await summarize(blob);if(token!==resultGeneration||result.hidden)return;rendered=data;drawWave()}catch{if(token===resultGeneration)noteText('Result waveform is unavailable. Use playback if supported, or download the file.')}
 }).observe(result,{attributes:true,attributeFilter:['src','hidden']});
}
window.addEventListener('pagehide',pauseAll);
drawGraph();refreshTransport();if(isCalc)calculateSoon();
