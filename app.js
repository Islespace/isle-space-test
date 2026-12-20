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
 let limit=null
 if(owner){
  try{
   const value=ok(await db.rpc('isle_my_quota_mb'))
   if(Number.isSafeInteger(value)&&value>=1&&value<=1024)limit=value
  }catch{}
 }
 if(owner)for(let offset=0;;offset+=500){
 const batch=ok(await db.from(table).select('*').eq('user_id',owner).order('created_at',{ascending:false}).order('id').range(offset,offset+499))
 list.push(...batch);if(batch.length<500)break
 }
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
async function upload(files){
 if(!files.length)return
 if(!user){account();return}
 const uploader=user.id
 await refresh()
 if(user?.id!==uploader)throw Error('请重新登录')
 if(quotaMB===null)throw Error('暂时无法读取个人额度，请稍后重试。已有素材仍可查看。')
 let remaining=quotaMB*mb-usage().total
 const errors=[];let count=0
 for(const f of files){
 try{
 const {e,mime,type}=format(f)
 if(f.size>remaining)throw Error('空间不足，当前额度 '+quotaMB+' MB。')
 tell('上传中 · '+f.name,true)
 if(type==='image'){const img=new Image();img.src=URL.createObjectURL(f);try{await img.decode()}finally{URL.revokeObjectURL(img.src)}}
 if(user?.id!==uploader)throw Error('账号已切换，请重新选择文件')
 const uid=uploader,path=uid+'/'+crypto.randomUUID()+'.'+e,s=bucket(type)
 ok(await s.upload(path,f,{contentType:mime,cacheControl:'0'}))
 const result=await db.from(table).insert({file_name:f.name,file_type:type,file_path:path,file_size:f.size,mime_type:mime})
 if(result.error){
  if(['ISLE_QUOTA','ISLE_INVALID_FILE'].includes(result.error.message)||result.error.code==='42501'){
   const cleanup=await s.remove([path])
   if(cleanup.error)throw Error('素材未登记，清理失败，请联系管理员。')
  }
  if(result.error.message==='ISLE_QUOTA')throw Error('空间不足，请刷新查看最新额度。')
  throw result.error
 }
 remaining-=f.size
 count++
 }catch(err){errors.push(f.name+' · '+err.message)}
 }
 select('all');$('search').value='';await refresh()
 tell('已上传 '+count+' / '+files.length+' 份'+(errors.length?'　'+errors[0]:''))
}
$('add').onclick=()=>{if(!busy){if(user)$('picker').click();else account()}}
$('picker').onchange=e=>{const files=[...e.target.files];e.target.value='';run(()=>upload(files))}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();if(!panel.open)run(()=>upload([...e.dataTransfer.files]))}
document.onpaste=e=>{if(!panel.open&&e.clipboardData.files.length)run(()=>upload([...e.clipboardData.files]))}
function select(k){kind=k;document.querySelectorAll('nav button').forEach(el=>el.classList.toggle('on',el.dataset.kind===k))}
document.querySelectorAll('nav button').forEach(el=>el.onclick=()=>{select(el.dataset.kind);draw()})
$('search').oninput=draw
function save(url,name){const a=document.createElement('a');a.href=url;a.download=name;a.click()}
async function revoke(r){
 ok(await db.from('isle_shares').delete().eq('asset_id',r.id))
}
async function longLink(r){
 if(['localhost','127.0.0.1'].includes(location.hostname))throw Error('请在正式网址上分享。')
 const endpoint='https://rfjyxgbgqwkvahcmdtzi.supabase.co/functions/v1/isle-share/'
 const health=await fetch(endpoint+'health',{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)}).catch(()=>null)
 if(!health?.ok||await health.text()!=='isle-share ready')throw Error('分享服务暂不可用，本次未申请直链。')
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
 const rows=items.filter(r=>(kind==='all'||kind===r.file_type)&&r.file_name.toLowerCase().includes($('search').value.trim().toLowerCase()))
 $('summary').textContent=rows.length+' 份素材'+(kind==='all'&&!$('search').value.trim()?'':' · '+size(rows.reduce((a,x)=>a+Number(x.file_size),0)))
 $('grid').replaceChildren();$('empty').hidden=!!rows.length
 const searching=!!$('search').value.trim()
 $('hint').textContent=searching?'没有匹配的素材':kind==='image'?'还没有收藏的图片':kind==='audio'?'还没有收藏的音乐':'还没有收藏的素材'
 $('help').hidden=searching
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);entry.target.loadMedia()}})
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
 $('grid').append(el);observer.observe(el)
 }
}
$('convert').onclick=()=>{if(!busy)$('music').click()}
$('music').onchange=e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return
 show('<h2>转为 MP3</h2><p id="track"></p><select aria-label="音质"><option value="128">标准 · 128 kbps</option><option value="192" selected>高清 · 192 kbps</option><option value="320">高音质 · 320 kbps</option></select><button class="solid" id="encode">本机转换</button><p>支持常见 NCM 和浏览器可解码的音频。仅在本机转换，请使用有权处理的文件。编码器 <a href="https://lame.sourceforge.net/" target="_blank" rel="noopener">LAME</a> / lamejs。</p>')
 const ncm=/\.ncm$/i.test(f.name)
 $('track').textContent=f.name+(ncm?' · NCM 本机读取':'')
 $('encode').onclick=()=>run(async()=>{
 if(f.size>50*mb)throw Error('请选择 50 MB 以内的音频')
 const btn=$('encode'),kbps=Number(body.querySelector('select').value)
 btn.textContent='正在转换…';btn.disabled=true
 const ctx=new OfflineAudioContext(2,1,44100)
 let worker
 try{
 let data=await f.arrayBuffer().catch(()=>{throw Error('文件读取失败，请将文件保存到本机后重试。')})
 const wrapped=new TextDecoder().decode(new Uint8Array(data,0,Math.min(8,data.byteLength)))==='CTENFDAM'
 if(ncm||wrapped){
  btn.textContent='正在读取 NCM…'
  data=await readNcm(data)
 }
 if(!btn.isConnected)return
 btn.textContent='正在转换…'
 const buffer=await ctx.decodeAudioData(data).catch(()=>{throw Error((wrapped?'已读取 NCM，但浏览器无法解码其中的音频。':'浏览器无法解码这份音频。')+'请检查文件是否完整，或选择可播放的 MP3、FLAC 或 WAV。')})
 if(!btn.isConnected)return
 const channels=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i))
 worker=new Worker('encode.js?v=060')
 const blob=await new Promise((resolve,reject)=>{worker.onmessage=e=>resolve(e.data);worker.onerror=()=>reject(Error('编码失败'));worker.postMessage({channels,rate:buffer.sampleRate,kbps})})
 if(!btn.isConnected)return
 const result=new File([blob],f.name.replace(/\.[^.]+$/,'')+'.mp3',{type:'audio/mpeg'})
 preview=URL.createObjectURL(result)
 show('<h2>转换完成</h2><audio controls></audio><p></p><button id="local">下载 MP3</button> <button class="solid" id="store">上传到素材库</button>')
 if(!user){$('store').textContent='登录后可上传';$('store').disabled=true;body.insertAdjacentHTML('beforeend','<p>请先下载保存，登录后再上传。</p>')}
 body.querySelector('audio').src=preview;body.querySelector('p').textContent=result.name+' · '+size(blob.size)
 $('local').onclick=()=>save(preview,result.name);$('store').onclick=()=>run(async()=>{panel.close();await upload([result])})
 }finally{worker?.terminate();btn.disabled=false;btn.textContent='本机转换'}
 })
}
run(initAccount).then(versionNotice)
