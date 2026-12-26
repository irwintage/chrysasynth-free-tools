import assert from 'node:assert/strict';
import {wav,merge,pitch,shape} from '../assets/audio-core.js';
class FakeBuffer{constructor(n,l,s){this.numberOfChannels=n;this.length=l;this.sampleRate=s;this.duration=l/s;this.a=Array.from({length:n},()=>new Float32Array(l))}getChannelData(c){return this.a[c]}}
const make=(n,l,s)=>new FakeBuffer(n,l,s);
const buf=(values,s=10)=>{const a=make(values.length,values[0].length,s);values.forEach((v,i)=>a.a[i].set(v));return a};
const near=(a,b,tol=.00001)=>assert(Math.abs(a-b)<tol,`${a} vs ${b}`);
let a=buf([[.1,.2,.3]]),b=buf([[.4,.5],[.6,.7]]);
let j=merge([a,b],0,'linear',make);assert.equal(j.length,5);assert.equal(j.numberOfChannels,2);near(j.a[0][3],.4);near(j.a[1][3],.6);near(j.a[1][2],.3);
j=merge([b,a],0,'linear',make);near(j.a[0][0],.4);near(j.a[0][2],.1);
console.log('PASS join: order, length, mono/stereo channels');
a=buf([Array(10).fill(.6)]);b=buf([Array(10).fill(-.6)]);
j=merge([a,b],.4,'linear',make);assert.equal(j.length,16);near(j.a[0][6],.6);near(j.a[0][9],-.6);near(j.a[0][7],.2);near(j.a[0][8],-.2);
assert.equal(merge([a,b],0,'linear',make).length,20);assert.equal(merge([a,b],1,'equal',make).length,10);assert.throws(()=>merge([a,buf([[1]],20)],0,'linear',make));console.log('PASS crossfade: overlap, samples, zero overlap, limits');
const data=new DataView(await wav(j).arrayBuffer());assert.equal(data.getUint32(40,true),32);assert.equal(data.getUint32(24,true),10);near(data.getInt16(44,true)/32767,.6,.001);console.log('PASS WAV header and PCM');
assert.equal(shape(.5,24,'hard'),1);assert.equal(shape(-.5,24,'hard'),-1);assert(shape(.1,24,'soft')>shape(.1,0,'soft'));assert(shape(.1,24,'saturation')>0);console.log('PASS distortion transfer modes');
for(const rate of [44100,48000])for(const frequency of [73.416,82.407,110,146.832,195.998,246.942,329.628,440]){const data=Float32Array.from({length:4096},(_,i)=>.3*Math.sin(2*Math.PI*frequency*i/rate)+.08*Math.sin(4*Math.PI*frequency*i/rate));const p=pitch(data,rate);assert(p,`No pitch ${frequency} at ${rate}`);assert(Math.abs(1200*Math.log2(p.hz/frequency))<6,`Pitch error ${p.hz} vs ${frequency}`)}
assert.equal(pitch(new Float32Array(4096),48000),null);console.log('PASS guitar tuner: 16 tone/rate cases, silence rejection');
