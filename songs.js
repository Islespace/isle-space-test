'use strict'
;(()=>{
 const services=[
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
 let lastQuery=0
 $('songOpen').onclick=()=>{
  if(busy||panel.open)return
  show(`<div class="identity songs"><small>ISLE SPACE　 /　 声屿</small><h2>搜音乐</h2>
  <label for="songQuery">歌名、歌手或分享链接</label>
  <input type="search" id="songQuery" autocomplete="off" maxlength="2048" placeholder="搜索我的音乐，或粘贴分享文案">
  <p class="songNote">支持网易云音乐、QQ 音乐和酷狗音乐</p>
  <div id="sourceCard" hidden><a id="songOrigin" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"></a><p id="sourceHint"></p></div>
  <div class="songFields"><label>歌名<input maxlength="100" id="songName" placeholder="可编辑"></label><label>歌手<input maxlength="80" id="songArtist" placeholder="选填"></label></div>
  <button id="chooseTrack" class="solid wide">选本机文件转 MP3</button>
  <p class="songNote">选择有权使用的音频或录屏，自动用歌名和歌手命名。</p>
  <div class="songHead"><b id="songCount">我的音乐</b><button id="catalog">查公开曲目</button></div>
  <div id="publicSongs" aria-live="polite"></div>
  <div id="mySongs"></div><button id="moreSongs" hidden>显示更多</button>
  <p class="songNote">点「查公开曲目」只把上方歌名、歌手发给 MusicBrainz 查询资料。试听仅限自己的素材。</p>
  <a class="externalSong" href="https://music.iqwq.cn/" target="_blank" rel="noopener noreferrer">原站外搜歌入口 ↗</a></div>`)
  panel.scrollTop=0
  const q=$('songQuery'),name=$('songName'),by=$('songArtist'),list=$('mySongs'),pub=$('publicSongs'),more=$('moreSongs'),lookup=$('catalog')
  const owner=user?.id
  let audio,url,seq=0,controller,limit=6
  const stop=()=>{seq++;if(audio){audio.pause();audio.removeAttribute('src');audio.remove();audio=null}if(url)URL.revokeObjectURL(url);url=null}
  const clear=()=>{controller?.abort();controller=null;pub.replaceChildren();lookup.disabled=false}
  const cleanup=()=>{stop();clear();panel.removeEventListener('close',cleanup)}
  panel.addEventListener('close',cleanup,{once:true})
  function row(host,title,subtitle,label,fn){
   const box=document.createElement('div'),words=document.createElement('div'),text=document.createElement('strong'),sub=document.createElement('span'),btn=document.createElement('button')
   box.className='songRow';text.textContent=title;sub.textContent=subtitle;words.append(text,sub)
   btn.textContent=label;btn.onclick=()=>fn(box,btn)
   box.append(words,btn);host.append(box)
  }
  function render(reset=true){
   $('problem').textContent=''
   if(reset)limit=6
   stop();list.replaceChildren()
   const keys=[name.value,by.value].flatMap(s=>s.split(/\s+/)).map(norm).filter(Boolean)
   const matches=items.filter(r=>r.file_type==='audio'&&keys.every(k=>norm(r.file_name).includes(k)))
   $('songCount').textContent='我的音乐 · '+matches.length
   more.hidden=matches.length<=limit
   if(!owner||!matches.length)list.textContent=!owner?'登录后可以搜索和试听自己的音乐。':keys.length?'素材库里没有匹配的文件。':'还没有上传音乐。'
   if(!owner)return
   for(const r of matches.slice(0,limit))row(list,r.file_name,size(r.file_size),'试听',async(box,btn)=>{
    stop();const ticket=seq
    btn.disabled=true;btn.textContent='加载中'
    try{
     const blob=ok(await bucket('audio').download(r.file_path))
     if(ticket!==seq||!box.isConnected||!panel.open||owner!==user?.id)return
     url=URL.createObjectURL(blob);audio=new Audio(url);audio.controls=true;box.append(audio)
     await audio.play()
    }catch(e){
     if(ticket===seq&&box.isConnected)$('problem').textContent=e.name==='NotAllowedError'?'请点播放器的播放键。':'无法试听，请检查网络或刷新素材库。'
    }finally{btn.disabled=false;btn.textContent='试听'}
   })
  }
  function update(){
   clear();$('problem').textContent=''
   const meta=parse(q.value.trim()),card=$('sourceCard'),link=$('songOrigin')
   link.removeAttribute('href');link.hidden=!meta.url;card.hidden=!meta.url&&!meta.bad
   if(meta.url){link.href=meta.url;link.textContent=meta.service+(meta.id?' · '+meta.id:'')+' ↗'}
   $('sourceHint').textContent=meta.bad?'未识别此网址，请直接输入歌名。':meta.title?'已提取分享文字，请核对歌名和歌手。':'链接没有附带歌名，请打开原页核对或补填。'
   name.value=meta.title.slice(0,100);by.value=meta.artist;render()
  }
  q.oninput=update
  name.oninput=by.oninput=()=>{clear();render()}
  more.onclick=()=>{limit+=10;render(false)}
  lookup.onclick=async()=>{
   const terms=[name.value.trim(),by.value.trim()]
   if(!terms.some(Boolean)||terms.some(t=>/https?:|www\.|:\/\//i.test(t))){pub.textContent='请先填入歌名或歌手。';return}
   if(Date.now()-lastQuery<1200){pub.textContent='请稍候再查询。';return}
   lastQuery=Date.now()
   const active=controller=new AbortController(),timer=setTimeout(()=>active.abort(),10000)
   lookup.disabled=true;pub.textContent='正在查询曲目资料…'
   const quote=x=>'"'+x.replace(/["\\]/g,' ')+'"'
   const query=terms[1]?[terms[0]&&'recording:'+quote(terms[0]),'artist:'+quote(terms[1])].filter(Boolean).join(' AND '):quote(terms[0])
   try{
    const res=await fetch('https://musicbrainz.org/ws/2/recording/?'+new URLSearchParams({query,fmt:'json',limit:'6'}),{signal:active.signal,credentials:'omit',referrerPolicy:'no-referrer'})
    if(!res.ok)throw Error()
    const {recordings}=await res.json()
    if(controller!==active||!pub.isConnected)return
    pub.textContent=recordings.length?'公开曲目 · MusicBrainz':'没有找到曲目，试试只填歌名。'
    for(const r of recordings){
     const artist=(r['artist-credit']||[]).map(a=>(a.name||a.artist?.name||'')+(a.joinphrase||'')).join('')
     row(pub,r.title,[artist,r['first-release-date']?.slice(0,4)].filter(Boolean).join(' · '),'填入',()=>{
      name.value=r.title.slice(0,100);by.value=artist.slice(0,80);clear();render()
     })
    }
   }catch{if(controller===active)pub.textContent='曲目服务暂时连不上。仍可搜自己的音乐或手动填写。'}
   finally{clearTimeout(timer);if(controller===active)lookup.disabled=false}
  }
  $('chooseTrack').onclick=()=>{
   const picker=document.createElement('input')
   picker.type='file';picker.accept='audio/*,video/*,.ncm,.flac,.mov,.mp4,.m4v'
   picker.onchange=()=>{
    const f=picker.files[0]
    if(!f||!q.isConnected||!panel.open||busy)return
    const stem=name.value.trim()?[name.value.trim(),by.value.trim()].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').slice(0,96).trim():''
    cleanup();openConverter(f,f.type.startsWith('video/')?'movie':'music',stem)
   }
   picker.click()
  }
  update()
 }
})()
