export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const db=n=>10**(n/20);
export const time=n=>{n=Math.max(0,n||0);return Math.floor(n/60)+':'+(n%60).toFixed(2).padStart(5,'0')};
export function wav(b){const c=b.numberOfChannels,n=b.length,bytes=n*c*2;if(bytes>0xffffff00)throw Error('WAV file is too large.');const a=new ArrayBuffer(44+bytes),d=new DataView(a);const s=(o,t)=>[...t].forEach((v,i)=>d.setUint8(o+i,v.charCodeAt(0)));s(0,'RIFF');d.setUint32(4,36+bytes,true);s(8,'WAVE');s(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,c,true);d.setUint32(24,b.sampleRate,true);d.setUint32(28,b.sampleRate*c*2,true);d.setUint16(32,c*2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,bytes,true);const cs=Array.from({length:c},(_,i)=>b.getChannelData(i));for(let i=0,o=44;i<n;i++)for(let j=0;j<c;j++,o+=2){const x=clamp(cs[j][i],-1,1);d.setInt16(o,Math.round(x*(x<0?32768:32767)),true)}return new Blob([a],{type:'audio/wav'})}
export function merge(buffers,overlap=0,mode='linear',make=(n,l,s)=>new AudioBuffer({numberOfChannels:n,length:l,sampleRate:s})){
 if(!buffers.length)throw Error('Add audio files first.');
 const sr=buffers[0].sampleRate;if(buffers.some(b=>b.sampleRate!==sr))throw Error('Sample rates must match.');
 const channels=Math.max(...buffers.map(b=>b.numberOfChannels));const k=buffers.length===2?clamp(Math.round(overlap*sr),0,Math.min(...buffers.map(b=>b.length))):0;
 const len=buffers.reduce((a,b)=>a+b.length,0)-k;if(len*channels>60000000)throw Error('Audio is too long for safe browser processing. Try smaller files.');
 const out=make(channels,len,sr);for(let c=0;c<channels;c++){const dst=out.getChannelData(c);let pos=0;buffers.forEach((b,j)=>{const src=b.getChannelData(Math.min(c,b.numberOfChannels-1));if(j===1&&k){pos-=k;for(let i=0;i<k;i++){let t=k===1?.5:i/(k-1);let a=mode==='equal'?Math.cos(t*Math.PI/2):1-t,z=mode==='equal'?Math.sin(t*Math.PI/2):t;dst[pos+i]=clamp(dst[pos+i]*a+src[i]*z,-1,1)}dst.set(src.subarray(k),pos+k)}else dst.set(src,pos);pos+=b.length})}return out
}
export function shape(x,drive,mode){const z=x*db(drive);return mode==='hard'?clamp(z,-1,1):mode==='saturation'?(2/Math.PI)*Math.atan(z):Math.tanh(z)}
export function pitch(data,sr){ // YIN, decimated for guitar-range fundamentals
 const step=Math.max(1,Math.floor(sr/12000)),rate=sr/step,n=Math.floor(data.length/step),a=new Float32Array(n);let energy=0,mean=0;
 for(let i=0;i<n;i++){let sum=0;for(let j=0;j<step;j++)sum+=data[i*step+j];a[i]=sum/step;mean+=a[i]}mean/=n;for(let i=0;i<n;i++){a[i]-=mean;energy+=a[i]*a[i]}if(Math.sqrt(energy/n)<.000316)return null;
 const max=Math.min(Math.floor(rate/55),Math.floor(n/2)-1),min=Math.max(2,Math.floor(rate/1000)),d=new Float32Array(max+1);let sum=0;d[0]=1;
 for(let t=1;t<=max;t++){let v=0;for(let j=0;j<n-max;j++){const x=a[j]-a[j+t];v+=x*x}sum+=v;d[t]=sum?v*t/sum:1}
 let t=min;while(t<max&&d[t]>.15)t++;if(t>=max)return null;while(t<max&&d[t+1]<d[t])t++;if(t===max)return null;const den=d[t-1]-2*d[t]+d[t+1],offset=den?.5*(d[t-1]-d[t+1])/den:0;return {hz:rate/(t+clamp(offset,-.5,.5)),confidence:1-d[t]}
}
