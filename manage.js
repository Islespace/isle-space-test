'use strict'
async function manageCall(op,target='',amount=null){
 const {data,error}=await db.rpc('isle_manage_v85',{op,target,amount})
 if(error)throw Error(({ISLE_MEMBER:'这个邮箱已有账号，无需再邀请。',ISLE_MAIL:'请核对邮箱地址。',ISLE_STALE:'邀请码状态已变，请重新打开管理中心。',ISLE_LIMIT:'请核对账号与额度。',ISLE_DENIED:'此账号没有管理权限。'})[error.message]||'未能确认结果，请刷新管理中心核对后再操作。')
 return data
}
async function attachManager(){
 const owner=user?.id,host=$('out')
 if(!owner||!host||user.is_anonymous)return
 const row=document.createElement('div')
 row.setAttribute('aria-live','polite')
 row.style.cssText='font-size:13px;margin:8px 0;overflow-wrap:anywhere'
 host.before(row)
 const active=()=>owner===user?.id&&host.isConnected&&row.isConnected
 const check=async()=>{
  if(!active())return
  row.textContent='正在确认账号权限…'
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000)
  let reason='网络连接异常'
  try{
   const {data,error}=await db.rpc('isle_manage_v85',{op:'check',target:'',amount:null}).abortSignal(ctrl.signal)
   if(!active())return
   if(!error&&data===true){
    const button=document.createElement('button')
    button.id='manage';button.className='solid wide';button.textContent='管理中心'
    button.onclick=()=>run(openManager)
    row.replaceChildren(button)
    return
   }
   if(!error&&data===false){
    row.textContent='普通账号 · 末六位 '+owner.slice(-6)
    return
   }
   const code=String(error?.code||'')
   reason=ctrl.signal.aborted?'连接超时':!error?'返回格式异常':/^[A-Z0-9]{4,14}$/.test(code)?code:'网络或服务异常'
  }catch{if(ctrl.signal.aborted)reason='连接超时'}
  finally{clearTimeout(timer)}
  if(!active())return
  const retry=document.createElement('button')
  retry.className='wide';retry.id='retryAccess';retry.textContent='重新检查权限'
  retry.onclick=check
  row.replaceChildren('权限检查未完成 · '+reason,retry)
 }
 await check()
}
const localDate=s=>new Date(s).toLocaleString('zh-CN',{hour12:false})
function remainingTime(s){
 const m=Math.ceil((Date.parse(s)-Date.now())/60000)
 return m<=0?'已到期':m>=1440?'剩余 '+Math.floor(m/1440)+' 天 '+Math.floor(m%1440/60)+' 小时':m>=60?'剩余 '+Math.floor(m/60)+' 小时 '+m%60+' 分钟':'剩余 '+m+' 分钟'
}
async function extraTools(op,target=null){
 const {data,error}=await db.rpc('isle_tools_v86',{op,target})
 if(error)throw Error(error.message==='ISLE_STALE'?'记录状态已改变，无法删除。':'无法确认操作结果，请重新打开管理中心核对。')
 return data
}
async function siteUsage(card){
 try{
  const info=await extraTools('usage')
  if(!card.isConnected)return
  if(![info.total,info.images,info.music,info.missing].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error()
  const pct=info.total/1e7
  card.innerHTML='<b>本项目文件占用</b><strong></strong><div class="meter"><i></i></div><div></div><small></small>'
  card.querySelector('strong').textContent=size(info.total)+' · '+pct.toFixed(1)+'%'
  card.querySelector('i').style.width=Math.min(100,pct)+'%'
  card.querySelector('.meter+div').textContent='图片 '+size(info.images)+'　音乐 '+size(info.music)
  card.querySelector('small').textContent=(info.missing?'有 '+info.missing+' 个对象大小未知，统计可能偏低。':'')+(pct>=90?'已达 90%，建议暂停大文件上传。':pct>=80?'已达 80%，建议检查大文件。':'')+'按 1 GB 估算，含本项目其他桶。组织用量和流量请查看 Supabase。'
  if(pct>=80){card.querySelector('i').style.background='#f79e87';card.querySelector('small').style.color='#ffc8b5'}
 }catch{
  if(card.isConnected)card.textContent='项目用量暂不可用，请检查 0.8.6 管理脚本或稍后重试。'
 }
}
async function openManager(){
 const owner=user?.id,old=body.firstElementChild
 const data=await manageCall('list')
 let fontTotals
 try{fontTotals=ok(await fontRpc('admin'))}catch{}
 if(fontTotals)for(const u of data.accounts)u.used+=Number(fontTotals[u.id]||0)
 if(!panel.open||owner!==user?.id||!old?.isConnected)return
 screen('管理中心','<div class="management"><div id="siteSize" class="usage">正在统计项目用量…</div><div class="mTabs"><button id="invTab">邀请记录</button><button id="capTab">额度与状态</button></div><section id="mBody"></section><button id="mBack" class="wide">返回我的账号</button></div>')
 siteUsage($('siteSize'))
 $('mBack').onclick=account
 const host=$('mBody')
 const switchTab=cap=>{
  $('invTab').classList.toggle('solid',!cap);$('capTab').classList.toggle('solid',cap)
  $('problem').textContent=''
 }
 function invites(){
  switchTab(false)
  host.innerHTML='<form id="newInv"><label>受邀邮箱<input id="recipient" type="email" maxlength="254" placeholder="name@example.com" required autocomplete="off"></label><button class="solid wide">生成七天邀请码</button></form><p id="invSummary"></p><select id="invFilter" aria-label="筛选邀请状态"><option value="">全部状态</option><option>可用</option><option>已使用</option><option>已过期</option><option>已撤销</option></select>'
  $('newInv').onsubmit=e=>{
   e.preventDefault()
   const mail=$('recipient').value.trim().toLowerCase()
   if(!confirm('确认邀请 '+mail+' ？同一邮箱原有的可用邀请码将失效。'))return
   run(async()=>{
    const result=await manageCall('issue',mail)
    if(!host.isConnected||user?.id!==owner||!panel.open)return
    screen('邀请已生成','<p id="toMail"></p><label>邀请码 · 仅本次显示<input id="newCode" readonly></label><p id="until"></p><button id="copyInvite" class="solid wide">复制邀请码</button><button class="wide" id="returnInv">返回管理中心</button>')
    $('toMail').textContent=mail;$('newCode').value=result.code
    $('until').textContent='有效至 '+localDate(result.expires)+'。请私下发送，关闭后只能重新生成。'
    $('copyInvite').onclick=async e=>{
     const btn=e.currentTarget,field=$('newCode')
     try{await navigator.clipboard.writeText(field.value);btn.textContent='已复制'}catch{field.select();btn.textContent='已选中，请手动复制'}
    }
    $('returnInv').onclick=()=>run(openManager)
   })
  }
  $('invSummary').textContent='共 '+data.invites.length+' 条记录 · '+data.invites.filter(i=>i.state==='可用'&&Date.parse(i.expires)>Date.now()).length+' 张可用'
  const filter=$('invFilter')
  const list=document.createElement('section')
  host.append(list)
  function render(){
   list.replaceChildren()
   for(const i of data.invites){
    const active=i.state==='可用'&&Date.parse(i.expires)>Date.now()
    const state=i.state==='可用'&&!active?'已过期':i.state
    if(filter.value&&filter.value!==state)continue
    const card=document.createElement('div');card.className='invRow'
    card.innerHTML='<b></b><span></span><small></small>'
    card.querySelector('b').textContent=i.email
    card.querySelector('span').textContent=state
    card.querySelector('small').textContent=active?remainingTime(i.expires)+' · '+localDate(i.expires):'有效期截止 '+localDate(i.expires)
    if(active||['已过期','已撤销'].includes(state)){
     const btn=document.createElement('button')
     btn.textContent=active?'撤销':'删除'
     if(!active)btn.className='purge'
     btn.onclick=()=>{
      if(!confirm(active?'撤销 '+i.email+' 的这张邀请码？':'永久删除 '+i.email+' 的这条'+state+'邀请记录？此操作无法撤销。'))return
      run(async()=>{
       if(active)await manageCall('revoke',i.id)
       else if(await extraTools('purge',i.id)!==true)throw Error('未确认删除，请刷新。')
       if(host.isConnected)await openManager()
      })
     }
     card.append(btn)
    }
    list.append(card)
   }
   if(!list.childElementCount)list.textContent='暂无匹配的邀请记录'
  }
  filter.onchange=render;render()
 }
 function caps(){
  switchTab(true)
  host.innerHTML='<form id="limitForm"><label>选择账号<select id="member" required><option value="">选择要调整的账号</option></select></label><p id="memberInfo"></p><label>个人额度（MB）<input type="number" min="1" max="1024" step="1" id="limitInput" required></label><p>默认 100 MB。调低额度会保留已有文件，超额后暂停新增。所有账号共享存储空间。</p><button class="solid wide">保存额度</button></form><section id="stateBox" hidden><p id="stateInfo" role="status"></p><button type="button" class="wide" id="stateBtn" hidden></button></section>'
  const member=$('member'),field=$('limitInput'),info=$('memberInfo')
  for(const u of data.accounts)member.add(new Option(u.email+(owner===u.id?'（我）':''),u.id))
  const current=()=>data.accounts.find(u=>u.id===member.value)
  const box=$('stateBox'),label=$('stateInfo'),btn=$('stateBtn')
  let request=0
  async function status(u,action='read'){
   const seq=++request
   btn.hidden=true;box.hidden=!u||u.id===owner
   if(box.hidden)return
   label.textContent=action==='read'?'正在读取账号状态…':'正在更新…'
   const active=()=>seq===request&&member.isConnected&&current()===u&&user?.id===owner
   try{
    const res=await db.rpc('isle_status_v87',{action,member:u.id})
    if(!active())return
    if(res.error||typeof res.data!=='boolean')throw Error()
    const paused=res.data
    label.textContent=paused?'已停用 · 素材保留，原分享链接暂停访问':'正常 · 停用后会暂停素材访问及对外分享'
    btn.textContent=paused?'恢复账号':'停用账号'
    btn.style.color=paused?'var(--moon)':'#ffc6b6'
    btn.hidden=false
    btn.onclick=()=>{
     if(busy||!active())return
     const note=paused?'恢复后，原来有效的分享链接会重新开放。':'将暂停素材访问和对外分享，保留文件和额度。'
     if(!confirm((paused?'确认恢复 ':'确认停用 ')+u.email+'？'+note))return
     run(async()=>{
      member.disabled=true
      try{await status(u,paused?'resume':'pause')}finally{member.disabled=false}
     })
    }
   }catch{
    if(active())label.textContent='无法确认账号状态，请检查 0.8.7 管理脚本或重新选择账号。'
   }
  }
  member.onchange=()=>{
   const u=current()
   status(u)
   field.value=u?.limit??''
   info.textContent=u?'已用 '+size(u.used)+(fontTotals?'':'（不含字体）')+' · 当前额度 '+u.limit+' MB':''
  }
  $('limitForm').onsubmit=e=>{
   e.preventDefault()
   const u=current(),n=field.valueAsNumber
   if(!u||!confirm('将 '+u.email+' 的额度从 '+u.limit+' MB 调整为 '+n+' MB？'))return
   run(async()=>{
    const saved=await manageCall('quota',u.id,n)
    u.limit=saved
    if(owner===u.id&&user?.id===owner)quotaMB=saved
    if(member.isConnected&&current()===u){member.onchange();info.textContent+=' · 已保存'}
   })
  }
 }
 $('invTab').onclick=()=>{if(!busy)invites()};$('capTab').onclick=()=>{if(!busy)caps()}
 invites()
}
function versionNotice(){
 if(panel.open||!ready)return
 try{
  if(localStorage.getItem('isle-update-092'))return
  tell('屿间 0.9.2 · 字体可试写预览、复制直链和 CSS。')
  localStorage.setItem('isle-update-092','1')
 }catch{}
}
