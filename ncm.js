// Classic CTENFDAM container. Only audio is required. Ignore tags and cover.
async function readNcm(buffer){
 const bytes=new Uint8Array(buffer), view=new DataView(buffer)
 if(new TextDecoder().decode(bytes.subarray(0,8))!=='CTENFDAM')throw Error('没有识别到 NCM 文件头，请检查下载是否完整或重新选择文件。')
 if(!globalThis.crypto?.subtle)throw Error('请使用支持 Web Crypto 的浏览器，通过 HTTPS 打开屿间。')
 const invalid=()=>{throw Error('无法读取这份 NCM，文件可能不完整或版本不兼容。请改用可播放的 MP3、FLAC 或 WAV。')}
 let pos=10
 function take(length){
  if(pos+length>bytes.length)invalid()
  const start=pos;pos+=length
  return bytes.subarray(start,pos)
 }
 function length(){return view.getUint32(take(4).byteOffset,true)}
 const n=length()
 if(!n||n>4096||n%16)invalid()
 const data=take(n).map(x=>x^100)
 take(length());take(5)
 const capacity=length(),used=length()
 if(capacity && used>capacity)invalid()
 take(capacity||used)
 if(pos>=bytes.length)invalid()
 // Decrypt with a zero IV and cancel CBC chaining to recover independent blocks.
 const zero=new Uint8Array(16)
 const algo={name:'AES-CBC',iv:zero}
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode('hzHRAmso5kInbaxW'),'AES-CBC',false,['encrypt','decrypt'])
 const padded=new Uint8Array(n+16)
 padded.set(data)
 padded.set(new Uint8Array(await crypto.subtle.encrypt({...algo,iv:data.slice(-16)},k,new Uint8Array())),n)
 const raw=new Uint8Array(await crypto.subtle.decrypt(algo,k,padded))
 for(let i=16;i<n;i++)raw[i]^=data[i-16]
 const pad=raw[n-1]
 if(!pad||pad>16||raw.slice(-pad).some(v=>v!==pad)||n-pad<=17||new TextDecoder().decode(raw.slice(0,17))!=='neteasecloudmusic')invalid()
 const seed=raw.subarray(17,n-pad)
 const table=Uint8Array.from({length:256},(_,i)=>i)
 let j=0
 for(let i=0;i<256;i++){
  j=(j+table[i]+seed[i%seed.length])&255
  const tmp=table[i];table[i]=table[j];table[j]=tmp
 }
 const mask=Uint8Array.from(table,(_,i)=>{
  const p=(i+1)&255,a=table[p]
  return table[(a+table[(p+a)&255])&255]
 })
 for(let i=pos;i<bytes.length;i++)bytes[i]^=mask[(i-pos)&255]
 return buffer.slice(pos)
}
