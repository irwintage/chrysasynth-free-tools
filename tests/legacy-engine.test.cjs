const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const root=__dirname+'/../assets/';
class FakeBuffer{
 constructor({numberOfChannels,length,sampleRate}){this.numberOfChannels=numberOfChannels;this.length=length;this.sampleRate=sampleRate;this.duration=length/sampleRate;this.a=Array.from({length:numberOfChannels},()=>new Float32Array(length))}
 getChannelData(c){return this.a[c]}
 copyToChannel(a,c,offset=0){this.a[c].set(a,offset)}
}
function mkBuffer(values,rate=10){let b=new FakeBuffer({numberOfChannels:1,length:values.length,sampleRate:rate});b.copyToChannel(values,0);return b}
function file(name,values,rate=10){return {name,size:values.length*2,arrayBuffer:async()=>({values,rate})}}
class AC{async decodeAudioData(o){return mkBuffer(o.values,o.rate)}async close(){}}
class El{
 constructor(id){this.id=id;this.dataset={};this.hidden=true;this.disabled=false;this.value='';this.children=[];this.textContent='';this.style={};}
 append(...c){this.children.push(...c)}replaceChildren(){this.children=[]}insertAdjacentHTML(){}removeAttribute(){}load(){}pause(){}querySelector(){return new El('sub')}querySelectorAll(){return []}checkValidity(){return true}
}
function harness(tool,engine,values={}){
 const els=new Map(),output=new Map(),events={},listeners={};let seq=0;
 function el(id){if(!els.has(id))els.set(id,new El(id));return els.get(id)}
 for(const [k,v] of Object.entries(values))el(k).value=String(v);
 el('tool').dataset.tool=tool;
 const document={querySelector:s=>el(s.replace(/^#/,'').replace(/^\./,'')),createElement:t=>new El(t),createTextNode:t=>t,addEventListener:(name,fn)=>listeners[name]=fn,dispatchEvent:e=>events[e.type]=e.detail};
 const context={document,AudioContext:AC,AudioBuffer:FakeBuffer,Blob,URL:{createObjectURL:b=>{const key='blob:'+ ++seq;output.set(key,b);return key},revokeObjectURL(){}},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail}},requestAnimationFrame:fn=>fn(),setTimeout,console};
 let code=fs.readFileSync(root+engine,'utf8');
 if(engine.startsWith('extension')){const cfg=fs.readFileSync(root+'extension-config.js','utf8').replace('export default','const configs=');code=code.replace("import configs from './extension-config.js';",cfg)}
 vm.runInNewContext(code,context);
 return {el,output,events,listeners,choose(files){el('files').onchange({target:{files}})},async process(){await el('run').onclick()},async decode(url){let b=output.get(url);assert(b,'output blob missing');const data=Buffer.from(await b.arrayBuffer());assert.equal(data.toString('ascii',0,4),'RIFF');return {data,frames:(data.readUInt32LE(40)/2/data.readUInt16LE(22)),sample:i=>data.readInt16LE(44+2*i)/32767}}};
}
(async()=>{
 // Source-engine fade controls really affect rendered samples, including the new curve.
 let a=harness('audio-fade','tools.js',{fadein:.4,fadeout:.4,fadecurve:'exponential'});a.choose([file('constant.wav',Array(10).fill(.8))]);assert.equal(a.events['chrysa:files'].length,1);await a.process();let w=await a.decode(a.el('download').href);assert.equal(w.frames,10);assert.equal(w.sample(0),0);assert(Math.abs(w.sample(2)-.2)<.002);assert.equal(w.sample(9),0);console.log('Fade handles/curve: actual WAV samples verified');
 let loop=harness('audio-loop-maker','tools.js',{loopStart:20,loopEnd:70,repeats:3});loop.choose([file('ramp.wav',[.1,.2,.3,.4,.5,.6,.7,.8,.9,1])]);await loop.process();w=await loop.decode(loop.el('download').href);assert.equal(w.frames,15);assert(Math.abs(w.sample(0)-.3)<.002);assert(Math.abs(w.sample(5)-.3)<.002);assert(Math.abs(w.sample(4)-.7)<.002);console.log('Loop region endpoints and repetitions verified');
 let join=harness('audio-joiner','tools.js');let f1=file('one.wav',[.1,.2]),f2=file('two.wav',[.3,.4]);join.choose([f1,f2]);join.listeners['chrysa:reorder']({detail:[f2,f1]});await join.process();w=await join.decode(join.el('download').href);assert.equal(w.frames,4);assert(Math.abs(w.sample(0)-.3)<.002);assert(Math.abs(w.sample(2)-.1)<.002);console.log('Joiner reorder changes actual export sequence');
 let split=harness('audio-splitter','extension-tools.js',{point:30});split.choose([file('ramp.wav',Array(10).fill(.5))]);await split.process();let urls=split.el('downloads').children.filter(c=>c.href).map(c=>c.href);assert.equal(urls.length,2);assert.equal((await split.decode(urls[0])).frames,3);assert.equal((await split.decode(urls[1])).frames,7);console.log('Splitter cursor maps to actual part lengths');
 let cross=harness('audio-crossfade','extension-tools.js',{seconds:.4});cross.choose([file('a.wav',Array(10).fill(.6)),file('b.wav',Array(10).fill(-.6))]);await cross.process();urls=cross.el('downloads').children.filter(c=>c.href).map(c=>c.href);w=await cross.decode(urls[0]);assert.equal(w.frames,16);assert(Math.abs(w.sample(6)-.6)<.002);assert(Math.abs(w.sample(9)+.6)<.002);console.log('Crossfade overlap and mixed samples verified');
 let silence=harness('silence-remover','tools.js',{threshold:-45,minimum:.3});silence.choose([file('gap.wav',[.2,.2,0,0,0,0,.2,.2,.2,.2])]);await silence.process();w=await silence.decode(silence.el('download').href);assert.equal(w.frames,6);console.log('Silence threshold removal verified');
 let add=harness('add-silence','extension-tools.js',{before:.2,after:.3});add.choose([file('tone.wav',[.5,.5,.5])]);await add.process();urls=add.el('downloads').children.filter(c=>c.href).map(c=>c.href);w=await add.decode(urls[0]);assert.equal(w.frames,8);assert.equal(w.sample(0),0);assert(Math.abs(w.sample(2)-.5)<.002);assert.equal(w.sample(7),0);console.log('Added silence lengths verified');
 let calc=harness('audio-file-size-calculator','extension-tools.js',{rate:44100,bits:16,channels:2,duration:60});await calc.process();assert.match(calc.el('status').textContent,/10\.584 MB/);console.log('PCM size calculator verified');
})().catch(e=>{console.error(e);process.exit(1)});
