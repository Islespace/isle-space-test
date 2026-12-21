// Remux a non-fragmented MP4/MOV AAC track without loading video samples.
async function isleAudioTrack(file){
 const check=ok=>{if(!ok)throw Error('Unsupported media layout')}
 const read=async(a,b)=>new DataView(await file.slice(a,b).arrayBuffer())
 const u=(v,p)=>v.getUint32(p)
 const wide=(v,p)=>u(v,p)*4294967296+u(v,p+4)
 const tag=(v,p)=>String.fromCharCode(...new Uint8Array(v.buffer,p,4))
 function box(v,p,left){
  let n=u(v,p),head=8
  if(n===1){n=wide(v,p+8);head=16}
  else if(!n)n=left
  check(n>=head&&n<=left)
  return {type:tag(v,p+4),start:p,body:p+head,end:p+n}
 }
 let v,base=0,atoms=0
 const media=[]
 for(let p=0;p<file.size;){
  check(++atoms<=1024)
  const b=box(await read(p,p+16),0,file.size-p)
  check(b.type!=='moof')
  if(b.type==='mdat')media.push([p+b.body,p+b.end])
  if(b.type==='moov'){
   check(!v&&b.end<=16*1024*1024)
   v=await read(p,p+b.end);base=b.body
  }
  p+=b.end
 }
 check(v&&media.length)
 function children(parent){
  const list=[]
  for(let p=parent.body;p+8<=parent.end;){
   check(++atoms<=20000)
   const b=box(v,p,parent.end-p)
   list.push(b);p=b.end
  }
  return list
 }
 const find=(b,t)=>children(b).find(x=>x.type===t)
 const movie=children({body:base,end:v.byteLength})
 check(!movie.some(b=>b.type==='mvex'))
 let table
 for(const track of movie.filter(x=>x.type==='trak')){
  const md=find(track,'mdia')
  if(!table&&md&&tag(v,find(md,'hdlr').body+8)==='soun'){
   const st=find(find(md,'minf'),'stbl')
   if(tag(v,find(st,'stsd').body+12)==='mp4a'){
    const h=find(md,'mdhd').body,ver=v.getUint8(h)
    const rate=u(v,h+(ver?20:12)),seconds=(ver?wide(v,h+24):u(v,h+16))/rate
    check(seconds>0&&seconds<=481)
    table=st
    continue
   }
  }
  // Keep box sizes stable while removing non-audio tracks.
  v.setUint32(track.start+4,0x66726565)
 }
 check(table)
 const offsets=find(table,'stco')||find(table,'co64')
 const sizes=find(table,'stsz'),runs=find(table,'stsc')
 const step=offsets.type==='co64'?8:4
 const count=u(v,offsets.body+4),nr=u(v,runs.body+4)
 const fixed=u(v,sizes.body+4),samples=u(v,sizes.body+8)
 const op=offsets.body+8,rp=runs.body+8,sp=sizes.body+12
 check(count>0&&count<=60000&&op+step*count<=offsets.end)
 check(nr>0&&nr<=count&&rp+12*nr<=runs.end&&u(v,rp)===1)
 check(samples<=100000&&sp+(fixed?0:4*samples)<=sizes.end)
 const ftyp=Uint8Array.of(0,0,0,20,77,52,65,32,0,0,0,0,77,52,65,32,105,115,111,109)
 const mdat=new DataView(new ArrayBuffer(8)),parts=[ftyp,v,mdat]
 let run=0,s=0,total=0
 for(let i=0;i<count;i++){
  if(run+1<nr&&u(v,rp+12*(run+1))===i+1)run++
  const n=u(v,rp+12*run+4),p=op+i*step
  const offset=step===8?wide(v,p):u(v,p)
  check(n>0&&s+n<=samples)
  let bytes=fixed*n
  if(!fixed)for(let j=0;j<n;j++)bytes+=u(v,sp+4*(s+j))
  s+=n
  check(bytes>0&&total+bytes<=40*1024*1024&&media.some(([a,b])=>offset>=a&&offset+bytes<=b))
  if(step===8)v.setUint32(p,0)
  v.setUint32(p+step-4,ftyp.length+v.byteLength+8+total)
  parts.push(file.slice(offset,offset+bytes))
  total+=bytes
 }
 check(s===samples&&run===nr-1)
 mdat.setUint32(0,total+8);mdat.setUint32(4,0x6d646174)
 return new Blob(parts,{type:'audio/mp4'}).arrayBuffer()
}
