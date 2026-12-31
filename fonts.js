'use strict'
const fontMime={woff2:'font/woff2',woff:'font/woff',ttf:'font/ttf',otf:'font/otf'}
let fontsReady=false
async function fontRpc(op,options={}){
 const owner=user?.id
 if(!owner)throw Error('请先登录')
 const response=await db.rpc('isle_font92',{op,...options})
 if(user?.id!==owner)throw Error('账号已切换')
 return response
}
async function readFonts(){
 try{
  const data=ok(await fontRpc('list'))
  if(Array.isArray(data))return data
 }catch{}
 return null
}
async function parseFace(file,ext){
 const bytes=await file.arrayBuffer()
 const magic=bytes.byteLength>=4?new DataView(bytes).getUint32(0):0
 if(magic!==({woff2:0x774f4632,woff:0x774f4646,ttf:0x00010000,otf:0x4f54544f})[ext]&&!(ext==='ttf'&&magic===0x74727565))
  throw Error('字体格式与扩展名不符。')
 try{return await new FontFace('Isle'+crypto.randomUUID().replaceAll('-',''),bytes).load()}
 catch{throw Error('此浏览器无法读取该字体，请检查文件。')}
}
async function previewFont(r){
 const owner=user.id
 show(`<div class="identity fontDialog"><small>ISLE SPACE　/　字样</small><h2>字体预览</h2>
 <p id="fontName"></p><div id="fontSample" role="status">正在读取字体…</div>
 <label>试写文字<input id="sampleInput" maxlength="160" placeholder="输入你想看的文字"></label>
 <label>字号　<output id="fontSize">32 px</output><input type="range" id="sizeRange" min="14" max="80" value="32"></label>
 <p>缺少的字形可能由系统字体补齐。</p></div>`)
 const sample=$('fontSample'),input=$('sampleInput'),slider=$('sizeRange')
 $('fontName').textContent=r.file_name
 const file=ok(await bucket('font').download(r.file_path))
 const face=await parseFace(file,r.file_path.split('.').pop())
 if(!sample.isConnected||!panel.open||user?.id!==owner)return
 document.fonts.add(face)
 panel.addEventListener('close',()=>document.fonts.delete(face),{once:true})
 sample.style.fontFamily=face.family+', sans-serif'
 const update=()=>{
  sample.textContent=input.value||'屿间 · 月色正好\nAa Bb 0123'
  sample.style.fontSize=slider.value+'px';$('fontSize').value=slider.value+' px'
 }
 input.oninput=slider.oninput=update;update()
}
function fontCSS(link){
 const m=link.match(/\/([a-f0-9-]{36})[.](woff2?|otf|ttf)$/)
 if(!m)throw Error('字体直链格式异常')
 const id='Isle-'+m[1].slice(0,12)
 const format={ttf:'truetype',otf:'opentype',woff:'woff',woff2:'woff2'}[m[2]]
 return '@font-face {\n  font-family: "'+id+'";\n  src: url("'+link+'") format("'+format+'");\n  font-display: swap;\n}\n\n.isle-font-'+m[1].slice(0,12)+' {\n  font-family: "'+id+'", sans-serif;\n}'
}
function fontShare(r,css){
 show(`<div class="identity pack"><small>ISLE SPACE　/　字体</small><h2>${css?'复制 CSS':'复制直链'}</h2><p id="publicName"></p>
 <p>确认后会开启长期分享，持有链接的人都能下载字体。请确认字体允许公开分发及网页嵌入。可在分享管理中撤销。</p>
 <button id="publicFont" class="solid wide">确认分享并复制${css?' CSS':'直链'}</button>
 <div id="fontResult" hidden><textarea readonly rows="${css?9:4}" aria-label="分享内容"></textarea><p role="status"></p></div></div>`)
 $('publicName').textContent=r.file_name
 const btn=$('publicFont'),out=$('fontResult'),area=out.querySelector('textarea')
 btn.onclick=()=>run(async()=>{
  if(!area.value){
   const link=await longLink(r)
   if(!area.isConnected)return
   area.value=css?fontCSS(link):link
  }
  out.hidden=false;btn.textContent='再次复制'
  try{await navigator.clipboard.writeText(area.value);out.lastChild.textContent='已复制'+(css?'，请把示例类名替换为目标选择器。':'。')}
  catch{area.focus();area.select();out.lastChild.textContent='已选中内容，请手动复制或再点一次。'}
 })
}
function fontCard(el,r){
 const cover=el.querySelector('.cover')
 cover.classList.add('fontCover')
 cover.innerHTML='<span aria-hidden="true">Aa　字</span><small></small><button>试写预览</button>'
 cover.querySelector('small').textContent=r.file_path.split('.').pop().toUpperCase()
 cover.querySelector('button').onclick=()=>run(()=>previewFont(r))
 const css=document.createElement('button')
 css.textContent='复制 CSS';css.onclick=()=>{if(!busy)fontShare(r,true)}
 el.querySelector('.direct').onclick=()=>{if(!busy)fontShare(r,false)}
 el.querySelector('.quick').append(css)
 el.querySelector('.notice').textContent='预览仅自己可见，确认分享后才开放直链。'
}
