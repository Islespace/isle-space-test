'use strict'
const $=id=>document.getElementById(id),panel=$('panel'),body=$('content'),table='isle_assets'
const types={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',flac:'audio/flac',ogg:'audio/ogg',webm:'audio/webm'}
const mb=1048576, base=location.origin+location.pathname
let quotaMB=null
let user=null,items=[],kind='all',timer,busy=false,revision=0,urls=[],preview
function tell(msg,keep=false){clearTimeout(timer);$('toast').hidden=false;$('toast').textContent=msg;if(!keep)timer=setTimeout(()=>$('toast').hidden=true,4700)}
function ok(r){if(r.error)throw r.error;return r.data}
function show(html){$('problem').textContent='';body.innerHTML=html;if(!panel.open)panel.showModal()}
$('close').onclick=()=>panel.close()
panel.onclose=()=>{if(panel.open)return;body.replaceChildren();if(preview)URL.revokeObjectURL(preview)}
async function run(fn){
 if(busy){tell('正在处理，请稍候');return}
 busy=true;$('problem').textContent=''
 try{await fn()}catch(e){const msg=String(e.message||e);if(panel.open){$('problem').textContent=msg;$('problem').scrollIntoView({block:'nearest'})}else tell(msg)}
 finally{busy=false}
}
async function refresh(){
 const list=[],owner=user?.id
 let limit=null,paused=false
 if(owner){
  try{
   const value=ok(await db.rpc('isle_my_quota_mb'))
   paused=value===0
   if(Number.isSafeInteger(value)&&value>=1&&value<=1024)limit=value
  }catch{}
 }
 if(paused&&user?.id===owner){
  quotaMB=null;items=[];loaded=false;draw()
  screen('账号已停用','<p>素材和额度已保留，分享链接暂停访问。请联系管理员恢复。</p><button id="pausedOut" class="wide">退出登录</button>')
  $('pausedOut').onclick=()=>task(async()=>{ok(await auth.signOut({scope:'local'}));wipe()})
  throw Error('恢复后请刷新页面。')
 }
 if(owner)for(let offset=0;;offset+=500){
 const batch=ok(await db.from(table).select('*').eq('user_id',owner).order('created_at',{ascending:false}).order('id').range(offset,offset+499))
 list.push(...batch);if(batch.length<500)break
 }
 if(user?.id!==owner)return
 await readFolders(owner)
 if(user?.id!==owner)return
 quotaMB=limit;loaded=true;items=list;draw()
}
$('account').onclick=()=>{if(!busy)account();else tell('请稍等，正在处理')}
const bucket=t=>db.storage.from(t==='image'?'isle-images':'isle-audio')
function size(n){return n<mb?Math.ceil(n/1024)+' KB':(n/mb).toFixed(2)+' MB'}
function format(f){
 if(/\.ncm$/i.test(f.name))throw Error('请先点击「转为 MP3」处理 NCM，再上传转换结果。')
 let e=f.name.split('.').pop().toLowerCase()
 e=({jpeg:'jpg',mp4:'m4a',oga:'ogg'})[e]||e
 if(!Object.hasOwn(types,e)||f.type.startsWith('video/'))throw Error('此格式暂不支持，请选择常用图片或音频')
 const mime=types[e],type=mime.split('/')[0]
 if(!f.size||f.size>(type==='image'?10:50)*mb)throw Error('文件为空或超过大小限制')
 return {e,mime,type}
}
async function verifyImage(file){
 const img=new Image(),url=URL.createObjectURL(file)
 img.src=url
 try{await img.decode()}finally{URL.revokeObjectURL(url)}
}
async function smallerPNG(original){
 let worker,timer
 try{
  worker=new Worker('image-codec/optimize.js?v=0871',{type:'module'})
  const blob=await new Promise(resolve=>{
   timer=setTimeout(()=>resolve(null),25000)
   worker.onerror=worker.onmessageerror=()=>resolve(null)
   worker.onmessage=e=>resolve(e.data)
   worker.postMessage(original)
  })
  if(!(blob instanceof Blob)||blob.size>=original.size||blob.type!=='image/webp')return original
  const converted=new File([blob],original.name.replace(/\.png$/i,'.webp'),{type:blob.type,lastModified:original.lastModified})
  await verifyImage(converted)
  return converted
 }catch{return original}finally{clearTimeout(timer);worker?.terminate()}
}
async function upload(files,fromDrop=false){
 if(!files.length)return
 if(!user){account();return}
 const uploader=user.id,uploadFolder=folderId,added=[]
 await refresh()
 if(user?.id!==uploader)throw Error('请重新登录')
 if(quotaMB===null)throw Error('暂时无法读取个人额度，请稍后重试。已有素材仍可查看。')
 if(fromDrop){
  const seen=new Set(items.map(x=>JSON.stringify([x.file_name,Number(x.file_size)])))
  const fresh=[]
  for(const f of files){
   const key=JSON.stringify([f.name,f.size])
   if(!seen.has(key))fresh.push(f)
   seen.add(key)
  }
  const repeated=files.length-fresh.length
  if(repeated&&!confirm('发现 '+repeated+' 份同名且大小相同的文件，可能重复。仍要上传全部吗？取消则整批不上传。')){
   tell('已取消整批上传。');return
  }
 }
 let remaining=quotaMB*mb-usage().total
 const errors=[];let count=0,webp=0,kept=0
 const existing=new Set(items.map(x=>JSON.stringify([x.file_name,Number(x.file_size)])))
 for(const original of files){
 let f=original
 try{
 const initial=format(original)
 if(initial.type==='image'){
  tell('检查图片 · '+original.name,true)
  await verifyImage(original)
  if(initial.e==='png'&&/\.png$/i.test(original.name)){
   tell('处理图片中…',true)
   f=await smallerPNG(original)
   if(fromDrop&&f!==original&&existing.has(JSON.stringify([f.name,f.size]))&&
      !confirm(f.name+' 优化后与已有素材同名且大小相同，仍要上传此文件吗？'))throw Error('已跳过疑似重复文件')
  }
 }
 const {e,mime,type}=format(f)
 if(f.size>remaining)throw Error('空间不足，当前额度 '+quotaMB+' MB。')
 tell('上传中 · '+f.name,true)
 if(user?.id!==uploader)throw Error('账号已切换，请重新选择文件')
 const uid=uploader,path=uid+'/'+crypto.randomUUID()+'.'+e,s=bucket(type)
 ok(await s.upload(path,f,{contentType:mime,cacheControl:'0'}))
 const insert=db.from(table).insert({file_name:f.name,file_type:type,file_path:path,file_size:f.size,mime_type:mime})
 const result=await (uploadFolder&&uploadFolder!=='none'?insert.select('id'):insert)
 if(result.error){
  if(['ISLE_QUOTA','ISLE_INVALID_FILE'].includes(result.error.message)||result.error.code==='42501'){
   const cleanup=await s.remove([path])
   if(cleanup.error)throw Error('素材未登记，清理失败，请联系管理员。')
  }
  if(result.error.message==='ISLE_QUOTA')throw Error('空间不足，请刷新查看最新额度。')
  throw result.error
 }
 if(initial.e==='png'){
  if(f!==original)webp++
  else kept++
 }
 if(result.data?.[0]?.id)added.push(result.data[0].id)
 remaining-=f.size
 count++
 }catch(err){errors.push(f.name+' · '+err.message)}
 }
 let warning=''
 if(uploadFolder&&uploadFolder!=='none'&&count&&user?.id===uploader){
  try{
   if(added.length!==count)throw Error()
   await folderCall('move',uploadFolder,null,added)
  }catch{warning=' · 已上传，请在全部文件夹核对归类';folderId=''}
 }
 batchMode=false;batchIds.clear()
 select('all');$('search').value='';await refresh()
 tell('已上传 '+count+' / '+files.length+' 份'+warning+(webp?' · '+webp+' 张已无损转为 WebP':'')+(kept?' · '+kept+' 张保留 PNG':'')+(errors.length?'　'+errors[0]:''))
}
$('add').onclick=()=>{if(!busy){if(user)$('picker').click();else account()}}
$('picker').onchange=e=>{const files=[...e.target.files];e.target.value='';run(()=>upload(files))}
const dropLayer=$('dropLayer')
let dropTimer
function clearDrop(){
 clearTimeout(dropTimer)
 dropLayer.hidden=true
}
function draggingFiles(e){
 return Array.from(e.dataTransfer?.types||[]).includes('Files')||e.dataTransfer?.files?.length
}
function dragOver(e){
 if(!draggingFiles(e))return
 e.preventDefault()
 const blocked=busy||panel.open
 e.dataTransfer.dropEffect=blocked?'none':'copy'
 if(blocked){clearDrop();return}
 dropLayer.hidden=false
 clearTimeout(dropTimer)
 dropTimer=setTimeout(clearDrop,1600)
}
document.addEventListener('dragenter',dragOver)
document.addEventListener('dragover',dragOver)
document.addEventListener('dragleave',e=>{
 if(!e.relatedTarget||!document.contains(e.relatedTarget))clearDrop()
})
window.addEventListener('blur',clearDrop)
window.addEventListener('dragend',clearDrop)
document.addEventListener('drop',e=>{
 clearDrop()
 if(!draggingFiles(e))return
 e.preventDefault()
 if(panel.open||busy)return
 const files=Array.from(e.dataTransfer.files)
 if(Array.from(e.dataTransfer.items||[]).some(x=>x.webkitGetAsEntry?.()?.isDirectory)||!files.length){
  tell('请拖入文件，不支持整份文件夹。');return
 }
 const convertOnly=f=>f.type.startsWith('video/')||/\.(mov|m4v|ncm)$/i.test(f.name)||(!f.type.startsWith('audio/')&&/\.(mp4|webm)$/i.test(f.name))
 if(files.some(convertOnly)){
  if(files.length!==1){tell('请把录屏或 NCM 单独拖入转换。这批文件尚未上传。');return}
  openConverter(files[0],/\.ncm$/i.test(files[0].name)?'music':'movie')
  return
 }
 if(!user){account();return}
 run(()=>upload(files,true))
})
document.onpaste=e=>{if(!panel.open&&e.clipboardData.files.length)run(()=>upload([...e.clipboardData.files]))}
function select(k){kind=k;document.querySelectorAll('nav button').forEach(el=>el.classList.toggle('on',el.dataset.kind===k))}
document.querySelectorAll('nav button').forEach(el=>el.onclick=()=>{select(el.dataset.kind);draw()})
$('search').oninput=draw
function save(url,name){const a=document.createElement('a');a.href=url;a.download=name;a.click()}
async function revoke(r){
 ok(await db.from('isle_shares').delete().eq('asset_id',r.id))
}
async function checkSharing(){
 if(['localhost','127.0.0.1'].includes(location.hostname))throw Error('请在正式网址上分享。')
 const endpoint='https://rfjyxgbgqwkvahcmdtzi.supabase.co/functions/v1/isle-share/'
 const health=await fetch(endpoint+'health',{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)}).catch(()=>null)
 if(!health?.ok||await health.text()!=='isle-share ready')throw Error('分享服务暂不可用，本次未申请直链。')
 return endpoint
}
async function longLink(r,batch){
 const owner=user?.id
 const endpoint=await (batch?(batch.ready??=checkSharing()):checkSharing())
 if(!owner||owner!==user?.id||(batch&&!batch.live()))throw Error('操作已停止')
 const code=ok(await db.rpc('isle_long_link',{p_asset:r.id}))
 const link=endpoint+code+'.'+r.file_path.split('.').pop()
 const check=await fetch(link,{method:'HEAD',credentials:'omit',signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error'}).catch(()=>null)
 if(!check?.ok||!check.headers.get('content-type')?.startsWith(r.file_type+'/'))throw Error('直链已生成但暂时无法访问，可在分享管理中撤销。')
 return link
}
function linkField(output,link){
 output.innerHTML='<p>持有链接的人均可查看，直至你撤销分享。</p><input readonly aria-label="分享直链"><button id="copy">复制链接</button>'
 const field=output.querySelector('input');field.value=link;field.onclick=()=>field.select()
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(link);output.querySelector('button').textContent='已复制'}catch{field.select();output.querySelector('p').textContent='请手动复制下方直链'}}
}
async function quickCopy(r,btn){
 btn.disabled=true;btn.textContent='获取中…'
 try{
 const pending=longLink(r)
 let copied=false
 if(navigator.clipboard?.write&&window.ClipboardItem){
 try{
 const data=pending.then(link=>new Blob([link],{type:'text/plain'}))
 data.catch(()=>{})
 await navigator.clipboard.write([new ClipboardItem({'text/plain':data})])
 copied=true
 }catch{}
 }
 const link=await pending
 if(!copied)try{await navigator.clipboard.writeText(link);copied=true}catch{}
 if(copied)tell('直链已复制，持有链接的人均可查看')
 else{show('<h2>请手动复制直链</h2><div id="output"></div>');linkField($('output'),link);$('output').querySelector('input').select()}
 }finally{btn.disabled=false;btn.textContent='复制直链'}
}
function renameAsset(r){
 show('<h2>重命名</h2><form><label>素材名称<input id="stem" maxlength="100" required autocomplete="off"></label><p></p><button class="solid">保存名称</button></form>')
 const stem=$('stem'),form=stem.form
 stem.value=r.file_name.replace(/\.[a-z0-9]{1,8}$/i,'')
 form.querySelector('p').textContent='自动保留文件扩展名，已有直链不变。'
 stem.select()
 form.onsubmit=e=>{
 e.preventDefault()
 const name=stem.value.trim()
 if(!name||/[\\/:*?"<>|]|\.$/.test(name)){$('problem').textContent='请输入有效名称，请勿使用路径符号或以点结尾。';return}
 run(async()=>{
 const result=await db.rpc('isle_rename_asset',{p_asset:r.id,p_stem:name})
 if(result.error?.code==='PGRST202')throw Error('尚未安装重命名功能，请运行 Isle-Rename.sql。')
 r.file_name=ok(result)
 if(form.isConnected)panel.close()
 draw();tell('名称已保存，已有直链不变')
 })
 }
}
function share(r){
 show('<h2>长期分享</h2><p>持有直链的人都可以查看或转发这份素材。新链接不设到期日，再次获取会沿用同一网址。撤销会关闭这份素材的所有屿间直链，无法收回已缓存或下载的内容。</p><button id="make" class="solid">获取长期直链</button> <button id="revoke">撤销全部链接</button><div id="output"></div>')
 const output=$('output')
 $('make').onclick=()=>run(async()=>{
 const link=await longLink(r)
 if(output.isConnected)linkField(output,link)
 })
 $('revoke').onclick=()=>run(async()=>{
 if(!confirm('确认撤销所有直链？已嵌入其他网站的这份素材也将失效。'))return
 await revoke(r);if(output.isConnected)panel.close();tell('已撤销，重新分享会生成新网址')
 })
}
let previousObserver
function draw(){
 previousObserver?.disconnect()
 const rev=++revision;urls.forEach(url=>URL.revokeObjectURL(url));urls=[]
 $('total').textContent=user&&loaded?'已用 '+size(usage().total):''
 if(!user||user.id!==folderOwner||!loaded)resetFolders()
 const rows=items.filter(r=>(!folderId||(places[r.id]||'none')===folderId)&&(kind==='all'||kind===r.file_type)&&r.file_name.toLowerCase().includes($('search').value.trim().toLowerCase()))
 $('summary').textContent=rows.length+' 份素材'+(kind==='all'&&!$('search').value.trim()?'':' · '+size(rows.reduce((a,x)=>a+Number(x.file_size),0)))
 $('grid').replaceChildren();$('empty').hidden=!!rows.length
 const searching=!!$('search').value.trim()
 $('hint').textContent=searching?'没有匹配的素材':kind==='image'?'还没有收藏的图片':kind==='audio'?'还没有收藏的音乐':'还没有收藏的素材'
 if(!searching&&folderId)$('hint').textContent='此分类下暂无匹配素材'
 $('help').hidden=searching
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);entry.target.loadMedia()}})
 batchDraw(rows)
 paintFolders()
 previousObserver=observer
 for(const r of rows){
 const el=document.createElement('article'),image=r.file_type==='image',s=bucket(r.file_type)
 el.innerHTML='<div class="cover">加载中…</div><strong></strong><p></p><div class="quick"><button class="direct solid">复制直链</button><button class="rename">重命名</button></div><div class="row"><button>下载</button><button>分享管理</button><button class="danger">删除</button></div><div class="notice">复制即开启长期分享，持有链接的人均可查看。</div>'
 el.querySelector('strong').textContent=r.file_name
 el.querySelector('p').textContent=size(r.file_size)+'　·　'+new Date(r.created_at).toLocaleDateString('zh-CN')
 const cover=el.firstChild,[direct,rename,download,shareBtn,del]=el.querySelectorAll('button')
 direct.onclick=()=>run(()=>quickCopy(r,direct))
 rename.onclick=()=>{if(!busy)renameAsset(r)}
 const get=async()=>{const url=URL.createObjectURL(ok(await s.download(r.file_path)));urls.push(url);return url}
 el.loadMedia=async()=>{
 try{
 if(image){
 const url=await get();if(revision!==rev){URL.revokeObjectURL(url);return}
 const img=new Image();img.src=url;img.alt=r.file_name;img.onclick=()=>{show('<h2>查看图片</h2><img alt="原图">');body.querySelector('img').src=url};cover.replaceChildren(img)
 }else{
 cover.classList.add('sound');cover.innerHTML='<div class="wave"></div><button>点击试听</button>'
 for(let i=0;i<35;i++){const bar=document.createElement('i');bar.style.height=8+Math.abs(Math.sin(i*4)*Math.sin(i*.32))*56+'px';cover.firstChild.append(bar)}
 cover.lastChild.onclick=()=>run(async()=>{const audio=new Audio(await get());audio.controls=true;cover.lastChild.replaceWith(audio);await audio.play()})
 }
 }catch{cover.textContent='预览失败，请刷新重试'}
 }
 download.onclick=()=>run(async()=>save(await get(),r.file_name))
 shareBtn.onclick=()=>{if(!busy)share(r)}
 del.onclick=()=>run(async()=>{
 if(!confirm('删除「'+r.file_name+'」及其分享链接？此操作无法撤销。'))return
 ok(await s.remove([r.file_path]));ok(await db.from(table).delete().eq('id',r.id));await refresh();tell('已删除')
 })
 if((image||batchMode==='move')&&batchMode)batchCard(el,r)
 $('grid').append(el);observer.observe(el)
 }
}
$('convert').onclick=()=>{
 if(busy)return
 show('<div class="identity"><small>ISLE SPACE　/　声音</small><h2>转为 MP3</h2><p>标准音质 · 128 kbps　每分钟约 0.96 MB</p><button id="audioChoice" class="wide solid">选择音频文件</button><button id="videoChoice" class="wide">从录屏或视频提取声音</button><p>在本机处理，原视频不会上传。仅转换有权使用的内容。视频限 8 分钟以内。常规 MP4 / MOV（AAC 音轨）支持至 2 GB，其他格式限 150 MB。</p></div>')
 $('audioChoice').onclick=()=>$('music').click()
 $('videoChoice').onclick=()=>$('movie').click()
}
for(const id of ['music','movie'])$(id).onchange=e=>{
 const f=e.target.files[0];e.target.value='';if(!f||busy)return
 openConverter(f,id)
}
function openConverter(f,id,stem=''){
 const video=id==='movie'||f.type.startsWith('video/')||/\.(mov|mp4|webm|m4v)$/i.test(f.name)
 const ncm=!video&&/\.ncm$/i.test(f.name)
 show('<div class="identity"><small>ISLE SPACE　/　标准音质 · 128 kbps</small><h2>'+(video?'提取声音':'转为 MP3')+'</h2><p id="track"></p><div class="clipFields"><label>开始（秒）<input id="clipA" type="number" min="0" step="0.1" inputmode="decimal" value="0"></label><label>结束（秒）<input id="clipB" type="number" min="0" step="0.1" inputmode="decimal" placeholder="到结尾"></label></div><p id="estimate">留空结束时间可转换至结尾。</p><button class="solid wide" id="encode">本机转换</button><p>只转换音轨。完成后可试听、下载，或手动上传 MP3。编码器 <a href="https://lame.sourceforge.net/" target="_blank" rel="noopener">LAME</a> / lamejs。</p></div>')
 $('track').textContent=f.name+' · '+size(f.size)
 if(stem)$('track').textContent+=' → '+stem+'.mp3'
 const start=$('clipA'),end=$('clipB'),btn=$('encode'),info=$('estimate')
 let length=0
 const estimate=()=>{
  const span=(Number(end.value)||length)-Number(start.value)
  info.textContent=(length?'全长 '+length.toFixed(1)+' 秒 · ':'')+(span>0?'预计 '+size(span*16000):'结束留空可转换至结尾。')
 }
 start.oninput=end.oninput=estimate
 if(!ncm){
  const sample=document.createElement(video?'video':'audio'),src=URL.createObjectURL(f)
  sample.preload='metadata';sample.playsInline=true
  const clean=()=>{sample.onloadedmetadata=sample.onerror=null;sample.removeAttribute('src');URL.revokeObjectURL(src);panel.removeEventListener('close',clean)}
  panel.addEventListener('close',clean,{once:true})
  sample.onerror=clean
  sample.onloadedmetadata=()=>{if(Number.isFinite(sample.duration)){length=sample.duration;estimate()}clean()}
  sample.src=src
 }
 btn.onclick=()=>run(async()=>{
 if(!f.size)throw Error('文件为空，请重新选择。')
 if(video&&f.size>2048*mb)throw Error('视频超过 2 GB，请先导出音频。')
 if(!video&&f.size>50*mb)throw Error('请选择 50 MB 以内的音频')
 if(video&&length>480)throw Error('请先在相册剪到 8 分钟以内，避免手机内存不足。')
 const a=Number(start.value),b=end.value===''?Infinity:Number(end.value)
 if(start.validity.badInput||end.validity.badInput||a<0||!(b>a))throw Error('请检查起止时间，结束时间要大于开始时间。')
 const kbps=128
 btn.disabled=start.disabled=end.disabled=true;btn.textContent='正在读取…'
 let worker
 try{
 const ctx=new OfflineAudioContext(2,1,44100)
 let buffer
 const help='请确认录屏有声音，或用快捷指令「编码媒体 → 仅音频」导出 M4A 后再选音频文件。'
 if(video){
  btn.textContent='正在提取音轨…'
  try{
   const track=await isleAudioTrack(f)
   if(!btn.isConnected)return
   buffer=await ctx.decodeAudioData(track)
  }catch{
   if(f.size>150*mb)throw Error('无法单独读取这个大视频的音轨。'+help)
  }
 }
 if(!btn.isConnected)return
 if(!buffer){
  let data=await f.arrayBuffer().catch(()=>{throw Error('读取失败，请先将文件保存到本机。')})
  const wrapped=new TextDecoder().decode(new Uint8Array(data,0,Math.min(8,data.byteLength)))==='CTENFDAM'
  if(ncm||wrapped)data=await readNcm(data)
  if(!btn.isConnected)return
  btn.textContent='正在读取音轨…'
  buffer=await ctx.decodeAudioData(data).catch(()=>{throw Error(video?'未找到可解码的音轨。'+help:'无法解码音频，请检查文件或改用 MP3、WAV。')})
 }
 if(!btn.isConnected)return
 if(video&&buffer.duration>480.1)throw Error('请先在相册剪到 8 分钟以内，避免手机内存不足。')
 length=buffer.duration;estimate()
 const lo=Math.floor(a*buffer.sampleRate),hi=Math.min(buffer.length,Math.round(b*buffer.sampleRate))
 if(hi<=lo)throw Error('开始时间已经超出音轨，请重新选择。')
 const channels=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i).slice(lo,hi))
 if(!channels.some(c=>c.some(x=>Math.abs(x)>0.00001)))throw Error('选中的片段没有声音，请检查原录屏和起止时间。')
 btn.textContent='正在转换…'
 worker=new Worker('encode.js?v=060')
 const blob=await new Promise((resolve,reject)=>{worker.onmessage=e=>resolve(e.data);worker.onerror=()=>reject(Error('编码失败'));worker.postMessage({channels,rate:buffer.sampleRate,kbps},channels.map(c=>c.buffer))})
 if(!btn.isConnected)return
 const result=new File([blob],(stem||f.name.replace(/\.[^.]+$/,''))+'.mp3',{type:'audio/mpeg'})
 preview=URL.createObjectURL(result)
 show('<div class="identity"><small>ISLE SPACE　/　128 kbps</small><h2>转换完成</h2><audio controls></audio><p id="resultInfo"></p><button class="wide solid" id="local">下载 MP3</button><button class="wide" id="store">上传到素材库</button><p>本机下载不占屿间空间。</p></div>')
 body.querySelector('audio').src=preview;$('resultInfo').textContent=result.name+' · '+size(blob.size)
 $('local').onclick=()=>save(preview,result.name)
 if(!user){$('store').textContent='登录后可上传';$('store').disabled=true}
 $('store').onclick=()=>run(async()=>{panel.close();await upload([result])})
 }finally{worker?.terminate();btn.disabled=start.disabled=end.disabled=false;btn.textContent='本机转换'}
 })
}

// Batch selection is scoped to the visible images and the current account.
let batchMode=false,batchOwner=null,batchRows=[]
const batchIds=new Set()
function batchDraw(rows){
 if(!user||batchOwner!==user.id||(kind==='audio'&&batchMode!=='move')){
  batchIds.clear();batchMode=false
  if($('packList')&&panel.open)panel.close()
 }
 batchRows=rows.filter(r=>user&&r.user_id===user.id&&(batchMode==='move'||r.file_type==='image'))
 const visible=new Set(batchRows.map(r=>r.id))
 for(const id of batchIds)if(!visible.has(id))batchIds.delete(id)
 $('batch').hidden=!batchMode&&!batchRows.length
 $('batchOpen').hidden=!!batchMode
 $('batchTools').hidden=!batchMode
 syncBatch()
}
function syncBatch(){
 const n=batchIds.size
 $('batchAll').disabled=!batchRows.length
 $('batchAll').textContent=n&&n===batchRows.length?'取消全选':batchMode==='move'?'全选当前素材':'全选当前图片'
 $('batchReview').disabled=!n
 $('batchReview').textContent=(batchMode==='move'?'移动到 · ':'生成直链 · ')+n
}
function batchCard(el,r){
 if(r.user_id!==user?.id)return
 const label=document.createElement('label'),input=document.createElement('input')
 input.type='checkbox';input.checked=batchIds.has(r.id)
 input.setAttribute('aria-label','选择 '+r.file_name)
 label.append(input,batchMode==='move'?'选择素材':'选择图片');label.className='batchChoice'
 el.classList.add('batchCard')
 el.prepend(label)
 input.onchange=()=>{
  if(input.checked)batchIds.add(r.id);else batchIds.delete(r.id)
  syncBatch()
 }
}
$('batchOpen').onclick=()=>{
 if(busy||!user)return
 batchOwner=user.id;batchMode=true;batchIds.clear();select('image');draw()
}
$('batchExit').onclick=()=>{batchMode=false;batchIds.clear();draw()}
$('batchAll').onclick=()=>{
 const all=batchIds.size===batchRows.length
 batchIds.clear()
 if(!all)for(const r of batchRows)batchIds.add(r.id)
 document.querySelectorAll('.batchChoice input').forEach(input=>input.checked=!all)
 syncBatch()
}
$('batchReview').onclick=()=>{
 const owner=user?.id
 if(!owner||owner!==batchOwner||busy)return
 const files=batchRows.filter(r=>batchIds.has(r.id)&&r.user_id===owner)
 if(!files.length)return
 if(batchMode==='move'){moveFolder(files);return}
 const links=new Map()
 show(`<div class="pack"><small>ISLE SPACE　 /　 图片</small><h2>批量分享</h2>
 <p id="packNote">将为选中的 ${files.length} 张图片开启长期分享。已有直链会沿用。持有链接的人都能查看图片，直到你在单张图片的分享管理中撤销。</p>
 <details><summary>核对文件名</summary><ol id="packList"></ol></details>
 <p role="status" id="packStatus"></p><button class="solid wide" id="packStart">确认分享并生成</button>
 <button class="wide" id="packStop" hidden>处理完当前图片后停止</button>
 <div id="packOutput" hidden>
 <button class="solid wide" id="packCopy">复制全部 URL</button>
 <label>导出格式<select id="packFormat"><option value="pairs">文件名 + URL（TXT）</option><option value="urls">仅 URL（TXT）</option><option value="json">表情包清单（JSON）</option></select></label>
 <textarea readonly rows="5" id="packText" aria-label="导出预览"></textarea>
 <div class="split"><button id="packClip">复制清单</button><button id="packSave">下载清单</button></div>
 <p role="status" id="packHint"></p></div></div>`)
 panel.scrollTop=0
 const list=$('packList'),start=$('packStart'),stop=$('packStop'),status=$('packStatus'),format=$('packFormat'),area=$('packText'),hint=$('packHint')
 const live=()=>panel.open&&list.isConnected&&user?.id===owner
 const labels=files.map(r=>{
  const li=document.createElement('li');li.textContent=r.file_name;list.append(li);return li
 })
 let stopped=false
 stop.onclick=()=>{stopped=true;stop.disabled=true}
 const exportText=mode=>{
  const rows=files.filter(r=>links.has(r.id)).map(r=>({name:r.file_name,url:links.get(r.id)}))
  if(mode==='json')return JSON.stringify(rows,null,2)
  return rows.map(row=>mode==='urls'?row.url:row.name.replace(/[\t\r\n]/g,' ')+'\t'+row.url).join('\n')
 }
 format.onchange=()=>{area.value=exportText(format.value);hint.textContent=''}
 async function copy(mode){
  const value=exportText(mode)
  if(!live()||!value)return
  try{
   await navigator.clipboard.writeText(value)
   hint.textContent=mode==='urls'?'已复制 '+links.size+' 条直链。':'已复制清单。'
  }catch{
   format.value=mode;format.onchange();area.focus();area.select()
   hint.textContent='已选中内容，请手动复制。'
  }
 }
 $('packCopy').onclick=()=>copy('urls')
 $('packClip').onclick=()=>copy(format.value)
 $('packSave').onclick=()=>{
  if(!live()||!links.size)return
  const json=format.value==='json'
  const blob=new Blob([exportText(format.value)],{type:json?'application/json':'text/plain;charset=utf-8'})
  const url=URL.createObjectURL(blob)
  save(url,'屿间-'+format.value+(json?'.json':'.txt'))
  setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
 start.onclick=()=>run(async()=>{
  if(!live())return
  stopped=false;stop.disabled=false;stop.hidden=false;start.hidden=true;$('packOutput').hidden=true
  $('packNote').textContent='关闭窗口会停止后续处理。已开启的分享不会自动撤销。'
  const request={live}
  for(let i=0;i<files.length&&live()&&!stopped;i++){
   const r=files[i]
   if(links.has(r.id))continue
   status.textContent='正在处理 '+(i+1)+' / '+files.length+' · '+r.file_name
   try{
    const url=await longLink(r,request)
    if(!live())return
    links.set(r.id,url);labels[i].textContent='已验证 · '+r.file_name
   }catch{
    labels[i].textContent='未验证 · '+r.file_name
   }
  }
  if(!live())return
  const remain=files.length-links.size
  status.textContent='已验证 '+links.size+' / '+files.length+' 条直链。'+(remain?'仅导出已验证项。未验证项可能已开启分享，请核对文件名或到分享管理查看。':'')
  stop.hidden=true;start.hidden=!remain;start.textContent='重试未完成的 '+remain+' 张'
  $('packOutput').hidden=!links.size;format.onchange()
 })
}

// Only membership is stored. Neither the object path nor the share code changes.
let folders=[],places={},folderId='',folderOwner=null,folderError=false
async function folderCall(action,folder=null,name=null,assets=null){
 const owner=user?.id
 if(!owner)throw Error('请重新登录')
 const {data,error}=await db.rpc('isle_folders91',{p_action:action,p_folder:folder,p_name:name,p_assets:assets})
 if(user?.id!==owner)throw Error('账号已切换')
 if(error||!Array.isArray(data?.folders)||!data.map){
  const messages={ISLE_FOLDER:'文件夹已变动，请刷新后重试。',ISLE_ITEMS:'素材已变动，请刷新后重试。',ISLE_NAME:'请换一个名称，最多 40 字，不能使用「未分类」和「全部文件夹」。',ISLE_DENIED:'当前账号无法操作。'}
  throw Error(error?.code==='23505'?'已有同名文件夹。':messages[error?.message]||'文件夹暂时不可用，请刷新后核对。')
 }
 return data
}
function resetFolders(){
 folderOwner=null;folderId='';folders=[];places={};folderError=false
}
function takeFolders(owner,data){
 folderOwner=owner;folders=data.folders;places=data.map;folderError=false
 if(folderId!=='none'&&!folders.some(f=>f.id===folderId))folderId=''
}
async function readFolders(owner){
 if(owner!==folderOwner)resetFolders()
 if(!owner)return
 try{const data=await folderCall('list');if(user?.id===owner)takeFolders(owner,data)}
 catch{if(user?.id===owner){resetFolders();folderOwner=owner;folderError=true}}
}
function paintFolders(){
 const bar=$('folderBar'),view=$('folderView')
 if(!user||user.id!==folderOwner||!loaded){resetFolders();bar.hidden=true;return}
 bar.hidden=false
 const counts=new Map()
 for(const r of items){const id=places[r.id]||'none';counts.set(id,(counts.get(id)||0)+1)}
 view.replaceChildren(new Option(folderError?'文件夹暂不可用':'全部文件夹 · '+items.length,''))
 if(!folderError){
  view.add(new Option('未分类 · '+(counts.get('none')||0),'none'))
  for(const f of folders)view.add(new Option(f.name+' · '+(counts.get(f.id)||0),f.id))
 }
 view.value=folderId;view.disabled=folderError
 $('folderEdit').textContent=folderError?'重新加载':'管理文件夹'
 $('folderMove').hidden=folderError||!!batchMode||!items.length
}
$('folderView').onchange=e=>{folderId=e.target.value;batchIds.clear();draw()}
$('folderMove').onclick=()=>{
 if(!user||busy||folderError)return
 if(!folders.length){folderManager();return}
 batchOwner=user.id;batchMode='move';batchIds.clear();draw()
}
$('folderEdit').onclick=()=>{
 if(busy||!user)return
 if(folderError){run(async()=>{await refresh();if(folderError)tell('请核对文件夹 SQL 是否已安装，原素材仍可使用。')});return}
 folderManager()
}
function folderManager(){
 show(`<div class="identity"><small>ISLE SPACE　/　整理</small><h2>管理文件夹</h2>
 <form id="folderForm"><label>新文件夹<input id="folderName" placeholder="例如，表情包" required maxlength="40"></label><button class="solid wide">新建文件夹</button></form>
 <p>选中文件夹后，上传的素材会自动归入这里。删除文件夹会将素材移回未分类，已有直链保留。</p>
 <div id="folderList"></div></div>`)
 panel.scrollTop=0
 const form=$('folderForm'),input=$('folderName')
 form.onsubmit=e=>{e.preventDefault();changeFolder('create',null,input.value.trim())}
 for(const f of folders){
  const line=document.createElement('div'),name=document.createElement('button'),edit=document.createElement('button'),del=document.createElement('button')
  line.className='folderLine';name.textContent=f.name;edit.textContent='改名';del.textContent='删除';del.className='danger'
  name.onclick=()=>{if(!busy){folderId=f.id;batchIds.clear();panel.close();draw()}}
  edit.onclick=()=>{
   if(busy)return
   show('<h2>重命名文件夹</h2><form id="renameFolder"><input aria-label="新名称" required maxlength="40"><button class="solid wide">保存</button></form>')
   const form=$('renameFolder'),input=form.querySelector('input')
   input.value=f.name;input.select()
   form.onsubmit=e=>{e.preventDefault();changeFolder('rename',f.id,input.value.trim())}
  }
  del.onclick=()=>{if(!busy&&confirm('删除文件夹「'+f.name+'」？里面的素材会移回未分类，已有分享保持不变。'))changeFolder('remove',f.id)}
  line.append(name,edit,del);$('folderList').append(line)
 }
}
function moveFolder(files){
 show('<h2>移动 '+files.length+' 份素材</h2><label>目标文件夹<select id="folderTarget"></select></label><p>每份素材属于一个文件夹。移动后已有直链保持不变。</p><button id="folderGo" class="solid wide">确认移动</button>')
 const dest=$('folderTarget')
 dest.add(new Option('请选择目标',''));dest.add(new Option('未分类','none'))
 for(const f of folders)dest.add(new Option(f.name,f.id))
 $('folderGo').onclick=()=>{
  if(!dest.value){$('problem').textContent='请先选择目标文件夹。';return}
  changeFolder('move',dest.value==='none'?null:dest.value,null,files.map(f=>f.id))
 }
}
function changeFolder(action,id,name=null,ids=null){
 const owner=user?.id,origin=body.firstElementChild
 run(async()=>{
  const data=await folderCall(action,id,name,ids)
  if(user?.id!==owner)return
  takeFolders(owner,data)
  if(action==='move'){
   folderId=id||'none';select('all');$('search').value=''
  }
  if(action==='create'){folderId='';select('all');$('search').value=''}
  batchMode=false;batchIds.clear();draw()
  if(origin?.isConnected&&panel.open)panel.close()
  tell(action==='move'?'已移动 '+ids.length+' 份素材':action==='remove'?'已删除文件夹，素材已保留':action==='create'?'已新建，可用「批量移动」整理素材':'文件夹已改名')
 })
}
run(initAccount).then(versionNotice)
