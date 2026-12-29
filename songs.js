'use strict'
;(()=>{
 const services=[
  ['夸克网盘',/^pan\.quark\.cn$/i],
  ['网易云音乐',/^(?:[a-z0-9-]+\.)*music\.163\.com$|^(?:y\.)?163cn\.tv$/i],
  ['QQ 音乐',/^(?:[a-z0-9-]+\.)?y\.qq\.com$|^i\.y\.qq\.com$|^music\.qq\.com$|^url\.cn$/i],
  ['酷狗音乐',/^(?:[a-z0-9-]+\.)*kugou\.com$/i]
 ]
 function parse(raw){
  const match=raw.match(/https?:\/\/[^\s<>「」《》【】（）。，、！？“”]+/i)
  if(!match)return /(?:^|\s)(?:www\.|[a-z0-9.-]+\.[a-z]{2,}\/)/i.test(raw)?{bad:true,title:'',artist:''}:{title:raw.trim(),artist:''}
  const bad={bad:true,title:'',artist:''}
  let u
  try{u=new URL(match[0].replace(/[.,;!)\]]+$/,''))}catch{return bad}
  const service=services.find(([,re])=>re.test(u.hostname))
  if(/https?:\/\//i.test(raw.replace(match[0],''))||!service||u.username||u.password||u.port||u.hostname==='url.cn')return bad
  u.protocol='https:'
  if(service[0]==='夸克网盘'){
   if(!/^\/s\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname))return bad
   return {service:'打开夸克分享页',cloud:true,url:u.href,title:'',artist:''}
  }
  const path=u.pathname+' '+u.hash
  const id=(service[0]==='网易云音乐'?path.match(/\/song\/(\d+)/)?.[1]||(/\/song(?:\b|$)/.test(path)&&(u.searchParams.get('id')||new URLSearchParams(u.hash.split('?')[1]||'').get('id'))):
    service[0]==='QQ 音乐'?path.match(/\/(?:songDetail|song)\/([a-zA-Z0-9]+)/i)?.[1]||u.searchParams.get('songmid')||u.searchParams.get('songid'):
    u.searchParams.get('hash')||u.searchParams.get('album_audio_id')||path.match(/\/song\/(\w+)/i)?.[1])
  const desc=raw.replace(match[0],' ').replace(/[（(]来自[^）)]*[）)]/g,'').replace(/(?:分享自|来自|@)(?:网易云音乐|QQ音乐|酷狗音乐).*$/i,'').trim()
  const quoted=desc.match(/《([^》]+)》/)
  const tidy=x=>x.replace(/^(?:我正在听的是|我正在听|我在听|分享单曲|分享|推荐|正在播放)[：: ]*/,'').replace(/(?:的单曲|的歌曲|的音乐|的|[：:!！。-])+$/,'').trim()
  let title='',artist=''
  if(quoted){
   title=quoted[1].trim()
   artist=tidy(desc.slice(0,quoted.index).trim())
   if(!artist)artist=tidy(desc.slice(quoted.index+quoted[0].length).replace(/^[\s—–-]+/,''))
  }else{
   const parts=tidy(desc).split(/\s+[-—–]\s+/)
   if(parts.length===2)[artist,title]=parts
   else if(parts[0]&&!/音乐|打开|分享|点击|歌曲|听歌/.test(parts[0]))title=parts[0]
  }
  return {service:service[0],url:u.href,id:id&&/^[a-z\d_-]{1,80}$/i.test(id)?id:'',title:title.slice(0,100),artist:artist.slice(0,80)}
 }
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_.·—–-]/g,'')
 let lastQuery=0,blockedUntil=0,reason=''
 const readSession=k=>{try{return JSON.parse(sessionStorage.getItem(k))}catch{return null}}
 const saveSession=(k,v)=>{try{sessionStorage.setItem(k,JSON.stringify(v))}catch{}}
 const backoffKey='isle.mb.pause'
 const pause=readSession(backoffKey)
 if(pause?.until>Date.now()){blockedUntil=pause.until;reason=pause.reason}
 
 $('songOpen').onclick=()=>{
  if(busy||panel.open)return
  show(`<div class="identity songs"><small>ISLE SPACE　 /　 声屿</small><h2>搜音乐</h2>
  <label for="songQuery">歌名、歌手或分享链接</label>
  <input type="search" id="songQuery" autocomplete="off" maxlength="2048" placeholder="搜索我的音乐，或粘贴分享文案">
  <p class="songNote">支持网易云、QQ 音乐、酷狗分享文案，也可打开夸克网盘分享页。</p>
  <div id="sourceCard" hidden><a id="songOrigin" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"></a><p id="sourceHint"></p></div>
  <div id="chosenSong" role="status" hidden></div>
  <div id="songPlayer" hidden></div>
  <b id="songCount">我的音乐</b><div id="mySongs"></div><button id="moreSongs" hidden>显示更多</button>
  <div class="songHead"><button id="catalog">查公开曲目</button><button id="sameTitle">查同名歌</button><button id="showMatches" hidden>重看结果</button></div>
  <p class="songNote">查询词会发给 MusicBrainz，仅获取资料。「查同名歌」只发送歌名。</p>
  <div id="publicSongs" aria-live="polite"></div>
  <div class="songFields"><label>歌名<input maxlength="100" id="songName" placeholder="可编辑"></label><label>歌手<input maxlength="80" id="songArtist" placeholder="选填"></label></div>
  <a class="externalSong" href="https://music.iqwq.cn/" target="_blank" rel="noopener noreferrer">站外搜歌 ↗</a></div>`)
  panel.scrollTop=0
  const q=$('songQuery'),name=$('songName'),by=$('songArtist'),list=$('mySongs'),pub=$('publicSongs'),more=$('moreSongs'),lookup=$('catalog')
  const same=$('sameTitle')
  const owner=user?.id
  const key='isle.mb.results.'+(owner||'guest')
  const cache=new Map()
  const recent=readSession(key)
  if(Array.isArray(recent))for(const item of recent){
   if(item?.expires>Date.now()&&Array.isArray(item.rows))cache.set(item.query,item)
  }
  let audio,url,coverURL,seq=0,controller,limit=6
  const stop=()=>{seq++;playBox.hidden=true;playBox.replaceChildren()
   if(coverURL)URL.revokeObjectURL(coverURL);coverURL=null
   if(audio){audio.pause();audio.removeAttribute('src');audio.remove();audio=null}if(url)URL.revokeObjectURL(url);url=null}
  const clear=()=>{controller?.abort();controller=null;pub.replaceChildren();same.disabled=lookup.disabled=false}
  const cleanup=()=>{stop();clear();panel.removeEventListener('close',cleanup)}
  panel.addEventListener('close',cleanup,{once:true})
  function row(host,title,subtitle,label,fn){
   const box=document.createElement('div'),words=document.createElement('div'),text=document.createElement('strong'),sub=document.createElement('span'),btn=document.createElement('button')
   box.className='songRow';text.textContent=title;sub.textContent=subtitle;words.append(text,sub)
   btn.textContent=label;btn.onclick=()=>fn(box,btn)
   box.append(words,btn);host.append(box)
  }
  const playBox=$('songPlayer')
  const owned=r=>owner&&owner===user?.id&&(!r.user_id||r.user_id===owner)
  const basename=r=>r.file_name.replace(/\.[^.]+$/,'')
  function localResults(){
   const title=norm(name.value),artist=norm(by.value)
   const terms=name.value.split(/\s+/).map(norm).filter(Boolean)
   return items.filter(r=>owned(r)&&r.file_type==='audio').map(r=>{
    const s=norm(basename(r))
    const haveTitle=terms.every(k=>s.includes(k)),haveArtist=!artist||s.includes(artist)
    const rank=!haveTitle?4:!haveArtist?3:s===title||s===artist+title||s===title+artist?0:1
    return {r,rank}
   }).filter(x=>x.rank<3||(x.rank===3&&title)).sort((a,b)=>a.rank-b.rank)
  }
  function render(reset=true){
   $('problem').textContent=''
   if(reset)limit=6
   stop();list.replaceChildren()
   const matches=localResults()
   $('songCount').textContent='我的音乐 · '+matches.length
   more.hidden=matches.length<=limit
   if(!owner||!matches.length)list.textContent=!owner?'登录后可以试听和分享自己的音乐。':name.value||by.value?'素材库没有匹配的音频。公开曲目只提供资料。':'还没有上传音乐。'
   for(const {r,rank} of matches.slice(0,limit)){
    row(list,basename(r),(rank===3?'请核对歌手 · ':'')+r.file_name.split('.').pop().toUpperCase()+' · '+size(r.file_size),'试听',()=>listen(r))
    const tile=document.createElement('i')
    tile.className='songDisc';tile.setAttribute('aria-hidden','true')
    list.lastChild.prepend(tile)
   }
  }
  async function listen(r){
   if(!owned(r)||busy)return
   stop()
   const ticket=seq
   const valid=()=>ticket===seq&&playBox.isConnected&&panel.open&&owned(r)
   playBox.hidden=false
   playBox.innerHTML='<div class="playing"><i class="songDisc" aria-hidden="true"></i><div><strong></strong><span></span></div></div><div class="audioSlot"></div><button class="wide solid" disabled>生成直链</button><div class="outLink" role="status"></div>'
   const label=playBox.querySelector('span'),share=playBox.querySelector('button'),out=playBox.lastChild
   playBox.querySelector('strong').textContent=r.file_name
   label.textContent='正在读取私人素材…'
   playBox.scrollIntoView({block:'nearest'})
   const cover=items.find(x=>owned(x)&&x.file_type==='image'&&norm(basename(x))===norm(basename(r)))
   if(cover)bucket('image').download(cover.file_path).then(res=>{
    if(!valid()||res.error||!res.data)return
    coverURL=URL.createObjectURL(res.data)
    const img=new Image();img.alt='';img.src=coverURL
    img.onload=()=>{if(valid())playBox.querySelector('i').replaceWith(img)}
   }).catch(()=>{})
   try{
    const blob=ok(await bucket('audio').download(r.file_path))
    if(!valid())return
    url=URL.createObjectURL(blob);audio=new Audio(url);audio.controls=true
    playBox.querySelector('.audioSlot').append(audio)
    label.textContent='我的素材 · '+size(r.file_size)
    share.disabled=false
    share.onclick=()=>{
     if(!valid()||busy||!confirm('分享「'+r.file_name+'」？持有直链的人都可以播放和下载，直到你在分享管理中撤销。'))return
     run(async()=>{
      share.disabled=true;share.textContent='正在验证直链…'
      try{
       const link=await longLink(r)
       if(!valid())return
       linkField(out,link)
       label.textContent='已开启分享 · 可在素材库撤销'
       share.hidden=true;out.scrollIntoView({block:'nearest'})
      }catch(e){
       if(valid()){share.disabled=false;share.textContent='重新获取直链';out.textContent=e.message||'获取失败，请检查分享管理。'}
      }
     })
    }
    audio.onerror=()=>{if(valid())label.textContent='浏览器无法播放这个格式。'}
    try{await audio.play()}catch{if(valid())label.textContent='请轻触下方播放键试听。'}
   }catch{if(valid())label.textContent='读取失败，请重新登录或检查网络。'}
  }
  function update(){
   clear();$('problem').textContent=''
   const meta=parse(q.value.trim()),card=$('sourceCard'),link=$('songOrigin')
   link.removeAttribute('href');link.hidden=!meta.url;card.hidden=!meta.url&&!meta.bad
   if(meta.url){link.href=meta.url;link.textContent=meta.service+(meta.id?' · '+meta.id:'')+' ↗'}
   $('sourceHint').textContent=meta.cloud?'这是网盘分享页，不能直接用作播放器音源。':meta.bad?'未识别此网址，请直接输入歌名。':meta.title?'已提取分享文字，请核对歌名和歌手。':'链接里只有编号。请打开原页查看歌名，再填到下方。'
   name.value=meta.title.slice(0,100);by.value=meta.artist;render()
  }
  const selected=$('chosenSong'),again=$('showMatches')
  let selectedTerms=null
  const stem=()=>name.value.trim()?[name.value.trim(),by.value.trim()].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').slice(0,96).trim():''
  function forget(){
   selected.hidden=true;selected.textContent='';selectedTerms=null
   pub.hidden=false;again.hidden=true
  }
  function useTrack(r,terms,button){
   name.value=r.title.slice(0,100);by.value=r.artist.slice(0,80)
   selectedTerms=terms[2]?[r.title,'']:terms
   selected.textContent='已选资料 · '+stem()+(localResults().length?'。请选择下方文件试听。':'。素材库暂无这首歌。')
   selected.hidden=false
   for(const b of pub.querySelectorAll('button')){b.textContent=b===button?'已选':'选用资料';b.setAttribute('aria-pressed',String(b===button))}
   pub.hidden=true;again.hidden=false;again.textContent='重看结果'
   render();panel.scrollTop=0
  }
  again.onclick=()=>{
   pub.hidden=!pub.hidden;again.textContent=pub.hidden?'重看结果':'收起结果'
   if(!pub.hidden)pub.scrollIntoView({block:'nearest'})
  }
  q.oninput=()=>{forget();update()}
  name.oninput=by.oninput=()=>{forget();clear();render()}
  more.onclick=()=>{limit+=10;render(false)}
  const quote=x=>'"'+x.replace(/["\\]/g,' ')+'"'
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const simplify=t=>norm(t).replace(/[《》「」'’"“”!?，,、()\[\]]/g,'')
  function matchRows(records,[t,a,exact]){
   const seen=new Map(),title=simplify(t),artist=simplify(a)
   for(const rec of records){
    if(!rec?.title||typeof rec.title!=='string')continue
    const singer=(rec['artist-credit']||[]).map(c=>(c.name||c.artist?.name||'')+(c.joinphrase||'')).join('')
    const nt=simplify(rec.title),na=simplify(singer)
    if(artist&&!na.includes(artist))continue
    let rank=nt===title?0:nt.includes(title)?1:!artist&&na===title?2:!artist&&na.includes(title)?3:4
    if(rank===4||(exact&&rank!==0))continue
    const key=JSON.stringify([norm(rec.title),norm(singer)]),year=rec['first-release-date']?.slice(0,4)
    if(!seen.has(key))seen.set(key,{title:rec.title,artist:singer,rank,year})
    else if(year&&(!seen.get(key).year||year<seen.get(key).year))seen.get(key).year=year
   }
   return [...seen.values()].sort((x,y)=>x.rank-y.rank)
  }
  function present(records,terms){
   const results=matchRows(records,terms)
   const exact=terms[2]
   pub.textContent=results.length?(exact?'同名曲目':'曲目资料')+' · '+results.length+' 条 · 不含音频':exact?'本次没有查到同名曲目，可试试简繁体或去掉版本后缀。':'没有匹配的曲目。试试只搜歌名、更换简繁体，或手动填写。'
   let host=pub
   results.forEach((r,i)=>{
    if(i===12){
     host=document.createElement('details')
     const summary=document.createElement('summary')
     summary.textContent='更多结果（'+(results.length-i)+'）'
     host.append(summary);pub.append(host)
    }
    row(host,r.title,[r.artist||'歌手未知',r.year].filter(Boolean).join(' · '),'选用资料',(_,button)=>useTrack(r,terms,button))
   })
  }
  async function search(exact=false){
   const terms=exact?[name.value.trim(),'',true]:selectedTerms||[name.value.trim(),by.value.trim()]
   clear();pub.hidden=false;again.hidden=true
   if(!terms.slice(0,2).some(simplify)||terms.some(t=>/https?:|www\.|:\/\//i.test(t))){pub.textContent=exact?'请先填入歌名。':'请先填入歌名或歌手。';return}
   const [title,artist]=terms
   const query=exact?'recording:'+quote(title):artist?[title&&'recording:'+quote(title),'artist:'+quote(artist)].filter(Boolean).join(' AND '):
     '(recording:'+quote(title)+' OR artist:'+quote(title)+')'
   const saved=cache.get(query)
   if(saved?.expires>Date.now()){present(saved.rows,terms);return}
   function paused(){
    const seconds=Math.ceil((blockedUntil-Date.now())/1000)
    pub.textContent=reason+'，请约 '+seconds+' 秒后再查。也可以直接在下方填写歌名和歌手。'
   }
   if(blockedUntil>Date.now()){paused();return}
   const active=controller=new AbortController()
   const valid=()=>controller===active&&pub.isConnected&&panel.open
   same.disabled=lookup.disabled=true;pub.textContent='正在查询曲目资料…'
   let timer
   try{
    for(let attempt=0;attempt<2;attempt++){
     const gap=lastQuery+1600-Date.now()
     if(gap>0)await wait(gap)
     if(!valid())return
     if(blockedUntil>Date.now()){paused();return}
     lastQuery=Date.now()
     timer=setTimeout(()=>active.abort(),12000)
     const res=await fetch('https://musicbrainz.org/ws/2/recording/?'+new URLSearchParams({query,fmt:'json',limit:exact?'100':'50'}),{signal:active.signal,credentials:'omit',referrerPolicy:'no-referrer'})
     if(!valid())return
     if(res.status===429||res.status===503){
      clearTimeout(timer)
      const header=res.headers.get('retry-after')
      const delay=header?(/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-Date.now()):0
      const ms=Math.max(attempt?15000:4000,Number.isFinite(delay)?delay:0)
      reason=res.status===429?'曲库暂时限制查询频率（429）':'曲库暂时不可用（503）'
      blockedUntil=Date.now()+ms
      saveSession(backoffKey,{until:blockedUntil,reason})
      if(attempt||ms>8000){paused();return}
      pub.textContent=reason+'，约 '+Math.ceil(ms/1000)+' 秒后自动重试一次。'
      await wait(ms);continue
     }
     if(!res.ok)throw Error()
     const {recordings}=await res.json()
     if(!valid())return
     if(!Array.isArray(recordings))throw Error()
     present(recordings,terms)
     if(recordings.length){
      if(cache.size>=20)cache.delete(cache.keys().next().value)
      const rows=matchRows(recordings,terms).map(r=>({title:r.title,'artist-credit':[{name:r.artist}],'first-release-date':r.year}))
      if(rows.length){
       cache.set(query,{query,rows,expires:Date.now()+3600000})
       saveSession(key,[...cache.values()])
      }
     }
     return
    }
   }catch{if(valid())pub.textContent=active.signal.aborted?'查询超时，可重试或手动填写。':'曲目服务暂时连不上。仍可搜自己的音乐或手动填写。'}
   finally{clearTimeout(timer);if(controller===active)same.disabled=lookup.disabled=false}
  }
  lookup.onclick=()=>search()
  same.onclick=()=>search(true)
  for(const field of [q,name,by])field.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){
    e.preventDefault();field.blur();if(!lookup.disabled)search()
   }
  }
  update()
 }
})()
