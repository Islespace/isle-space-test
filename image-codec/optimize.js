/**
 * Copyright 2020 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
const options = {
  quality: 75,
  target_size: 0,
  target_PSNR: 0,
  method: 4,
  sns_strength: 50,
  filter_strength: 60,
  filter_sharpness: 0,
  filter_type: 1,
  partitions: 0,
  segments: 4,
  pass: 1,
  show_compressed: 0,
  preprocessing: 0,
  autofilter: 0,
  partition_limit: 0,
  alpha_compression: 1,
  alpha_filtering: 1,
  alpha_quality: 100,
  lossless: 1,
  exact: 1,
  image_hint: 0,
  emulate_jpeg_size: 0,
  thread_level: 0,
  low_memory: 0,
  near_lossless: 100,
  use_delta_palette: 0,
  use_sharp_yuv: 0,
};
// Decode ordinary 8-bit RGB/RGBA without canvas alpha premultiplication.
// Unsupported chunks, profiles, animation or malformed data keep the original.
async function png(file){
 const v=new DataView(await file.arrayBuffer())
 if(v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a)return
 let w,h,c,ended=false
 const chunks=[]
 for(let i=8;i+12<=v.byteLength;){
  const n=v.getUint32(i),p=i+8
  if(p+n+4>v.byteLength)return
  const t=String.fromCharCode(...new Uint8Array(v.buffer,i+4,4))
  if(t==='IHDR'&&i===8&&n===13){
   w=v.getUint32(p);h=v.getUint32(p+4)
   c=({2:3,6:4})[v.getUint8(p+9)]
   if(!w||!h||w*h>4194304||Math.max(w,h)>16383||v.getUint8(p+8)!==8||!c||
      v.getUint16(p+10)||v.getUint8(p+12))return
  }else if(t==='IDAT')chunks.push(new Uint8Array(v.buffer,p,n))
  else if(t==='IEND'){ended=!n&&p+4===v.byteLength;break}
  else if(t==='gAMA'){if(n!==4||v.getUint32(p)!==45455)return}
  else if(t==='cHRM'){
   if(n!==32||[31270,32900,64000,33000,30000,60000,15000,6000].some((x,j)=>v.getUint32(p+j*4)!==x))return
  }else if(!['sRGB','pHYs','caBX','tEXt','iTXt','zTXt','tIME','bKGD'].includes(t))return
  i=p+n+4
 }
 if(!ended||!c||!chunks.length)return
 const stride=w*c+1,raw=new Uint8Array(stride*h)
 const reader=new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
 let offset=0
 while(true){
  const {done,value}=await reader.read()
  if(done)break
  if(offset+value.length>raw.length){await reader.cancel();return}
  raw.set(value,offset);offset+=value.length
 }
 if(offset!==raw.length)return
 const pixels=new Uint8ClampedArray(w*h*4)
 let k=0
 for(let y=0;y<h;y++){
  const row=y*stride,filter=raw[row]
  if(filter>4)return
  for(let x=0;x<stride-1;x++){
   const i=row+x+1,a=x>=c?raw[i-c]:0,b=y?raw[i-stride]:0,d=x>=c&&y?raw[i-stride-c]:0
   let delta=0
   if(filter===1)delta=a
   if(filter===2)delta=b
   if(filter===3)delta=(a+b)>>1
   if(filter===4){
    const da=Math.abs(b-d),db=Math.abs(a-d),dd=Math.abs(a+b-2*d)
    delta=da<=db&&da<=dd?a:db<=dd?b:d
   }
   raw[i]+=delta
   pixels[k++]=raw[i]
   if(c===3&&x%3===2)pixels[k++]=255
  }
 }
 return {pixels,w,h}
}
async function optimize(file){
 const src=await png(file)
 if(!src)return
 const {pixels,w,h}=src
 const encoder=await (await import('./webp_enc.js')).default()
 const bytes=encoder.encode(pixels,w,h,options)
 if(!bytes||bytes.length>=file.size)return
 const decoder=await (await import('./webp_dec.js')).default()
 const check=decoder.decode(bytes.slice().buffer)
 if(!check||check.width!==w||check.height!==h||check.data.length!==pixels.length)return
 for(let i=0;i<pixels.length;i++)if(check.data[i]!==pixels[i])return
 return new Blob([bytes],{type:'image/webp'})
}
self.onmessage=async e=>{
 try{self.postMessage(await optimize(e.data)||null)}catch{self.postMessage(null)}
}
