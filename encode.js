importScripts('vendor/lame.js?v=060')
onmessage=({data:{channels,rate,kbps}})=>{
 const enc=new lamejs.Mp3Encoder(channels.length,rate,kbps),chunks=[]
 for(let i=0;i<channels[0].length;i+=1152){
 const pcm=channels.map(c=>Int16Array.from(c.subarray(i,i+1152),x=>32767*Math.max(-1,Math.min(1,x))))
 const bytes=enc.encodeBuffer(...pcm)
 if(bytes.length)chunks.push(bytes)
 }
 chunks.push(enc.flush())
 postMessage(new Blob(chunks,{type:'audio/mpeg'}))
}
