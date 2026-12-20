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
async function openManager(){
 const owner=user?.id,old=body.firstElementChild
 const data=await manageCall('list')
 if(!panel.open||owner!==user?.id||!old?.isConnected)return
 screen('管理中心','<div class="management"><div class="mTabs"><button id="invTab">邀请记录</button><button id="capTab">个人额度</button></div><section id="mBody"></section><button id="mBack" class="wide">返回我的账号</button></div>')
 $('mBack').onclick=account
 const host=$('mBody')
 const switchTab=cap=>{
  $('invTab').classList.toggle('solid',!cap);$('capTab').classList.toggle('solid',cap)
  $('problem').textContent=''
 }
 function invites(){
  switchTab(false)
  host.innerHTML='<form id="newInv"><label>受邀邮箱<input id="recipient" type="email" maxlength="254" placeholder="name@example.com" required autocomplete="off"></label><button class="solid wide">生成七天邀请码</button></form><p id="invSummary"></p>'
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
  for(const i of data.invites){
   const card=document.createElement('div');card.className='invRow'
   card.innerHTML='<b></b><span></span><small></small>'
   const active=i.state==='可用'&&Date.parse(i.expires)>Date.now()
   card.querySelector('b').textContent=i.email
   card.querySelector('span').textContent=i.state==='可用'&&!active?'已过期':i.state
   card.querySelector('small').textContent=active?remainingTime(i.expires)+' · '+localDate(i.expires):'有效期截止 '+localDate(i.expires)
   if(active){
    const btn=document.createElement('button');btn.textContent='撤销'
    btn.onclick=()=>{if(confirm('撤销 '+i.email+' 的这张邀请码？'))run(async()=>{
     await manageCall('revoke',i.id);if(host.isConnected)await openManager()
    })}
    card.append(btn)
   }
   host.append(card)
  }
 }
 function caps(){
  switchTab(true)
  host.innerHTML='<form id="limitForm"><label>选择账号<select id="member" required><option value="">选择要调整的账号</option></select></label><p id="memberInfo"></p><label>个人额度（MB）<input type="number" min="1" max="1024" step="1" id="limitInput" required></label><p>默认 100 MB。调低额度会保留已有文件，超额后暂停新增。所有账号共享存储空间。</p><button class="solid wide">保存额度</button></form>'
  const member=$('member'),field=$('limitInput'),info=$('memberInfo')
  for(const u of data.accounts)member.add(new Option(u.email+(owner===u.id?'（我）':''),u.id))
  const current=()=>data.accounts.find(u=>u.id===member.value)
  member.onchange=()=>{
   const u=current()
   field.value=u?.limit??''
   info.textContent=u?'已用 '+size(u.used)+' · 当前额度 '+u.limit+' MB':''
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
  if(localStorage.getItem('isle-update-085'))return
  tell('屿间 0.8.5 已更新 · 在「我的账号」查看实际空间使用比例和剩余额度。')
  localStorage.setItem('isle-update-085','1')
 }catch{}
}
