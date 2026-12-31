'use strict'
// All auth calls use the site's existing PKCE client.
const auth=db.auth
let ready=false,transition=false,loaded=false
function usage(){
 const audio=items.filter(x=>x.file_type==='audio')
 const images=items.filter(x=>x.file_type==='image')
 const bytes=a=>a.reduce((t,x)=>t+Number(x.file_size),0)
 return {fonts:items.filter(x=>x.file_type==='font'),audio,images,bytes,total:bytes(items)}
}
function displayUser(){
 $('dropTitle').textContent=user?'松开即可上传到素材库':'登录后可拖入上传'
 $('dropText').textContent=(user?'拖到页面即可批量上传图片、音乐和字体':'登录后可拖入图片、音乐或字体上传')+' · 单独拖入录屏可转 MP3'
 $('account').textContent=!user?'登录 / 注册':user.is_anonymous?'游客 · 绑定邮箱':'我的账号'
 $('privacy').textContent=!user?'登录后可跨设备管理素材。':user.is_anonymous?'游客请在切换设备或清理浏览器前绑定邮箱。':'已登录 · 仅你能管理自己的素材'
}
function authMessage(e){
 const errors={
 invalid_credentials:'邮箱或密码不正确，请重新输入。',
 email_not_confirmed:'请先打开邮箱里的确认链接。',
 anonymous_provider_disabled:'游客模式暂未开放，请使用已有账号登录。',
 signup_disabled:'暂未开放注册，请使用已有账号登录。',
 over_email_send_rate_limit:'邮件发送次数已达上限，请稍后再试。',
 over_request_rate_limit:'操作太频繁，请稍后再试。',
 email_exists:'该邮箱已有账号，无法直接合并游客素材。请换一个新邮箱。',
 user_already_exists:'该邮箱可能已经注册，请尝试登录。',
 weak_password:'密码强度不足，请使用更长且不易猜测的密码。',
 same_password:'新密码不能与原密码相同。',
 reauthentication_needed:'请先重新登录，再修改密码。',
 email_address_not_authorized:'内测发信仅限项目授权邮箱。若你已登录其他设备，可在「我的账号」中修改密码。'
 }
 return errors[e.code]||(/anonymous sign-ins.*disabled/i.test(e.message)?errors.anonymous_provider_disabled:/signups.*not allowed/i.test(e.message)?errors.signup_disabled:e.status===429?errors.over_request_rate_limit:'操作未完成，请检查网络或稍后重试。'+(e.code?' ('+e.code+')':''))
}
function screen(title,html){
 show('<div class="identity"><small>ISLE SPACE　/　账号</small><h2>'+title+'</h2>'+html+'</div>')
}
function wipe(){
 quotaMB=null;user=null;items=[];loaded=false
 if(panel.open)panel.close()
 body.replaceChildren();$('problem').textContent='';$('toast').hidden=true
 $('search').value='';select('all');displayUser();draw()
}
async function adopt(next){
 if(next?.id!==user?.id)wipe()
 user=next;displayUser()
 await refresh()
}
function task(fn){
 return run(async()=>{
  const container=body.firstElementChild
  const controls=[...body.querySelectorAll('button,input')]
  controls.forEach(b=>b.disabled=true)
  transition=true
  try{await fn()}
  catch(e){
   if($('invite')&&(e.status===500||e.code==='unexpected_failure'))throw Error('注册未完成。请核对受邀邮箱、邀请码和有效期。仍失败请联系管理员。')
   if(e.code||e.name?.startsWith('Auth'))throw Error(authMessage(e))
   throw e
  }finally{
   transition=false
   if(container?.isConnected)controls.forEach(b=>b.disabled=false)
  }
 })
}
function account(){
 if(!user)return formView('login')
 const guest=user.is_anonymous
 const {images,audio,fonts,bytes,total}=usage()
 const pct=quotaMB?100*total/(quotaMB*mb):0
 const label=pct>0&&pct<0.01?'<0.01%':pct<100&&pct>99.99?'>99.99%':Number(pct.toFixed(2))+'%'
 screen(guest?'游客空间':'我的账号','<p id="who"></p><section class="usage"><span>已用容量 · 个人额度 '+(quotaMB===null?'暂未读取':quotaMB+' MB')+'</span><strong><span class="percent" id="pct"></span>'+ (loaded?size(total):'读取失败')+'</strong>'+
 (loaded?'<div class="meter" '+(quotaMB?'':'hidden')+'><i style="width:'+Math.min(pct,100)+'%"></i></div><div class="split"><span>图片 '+images.length+' 份 · '+size(bytes(images))+'</span><span>音乐 '+audio.length+' 份 · '+size(bytes(audio))+'</span><span>字体 '+fonts.length+' 份 · '+size(bytes(fonts))+'</span></div>'+(!fontsReady?'<p>字体用量未载入，剩余额度以服务器为准。</p>':''):'<button id="retry">重新读取</button>')+
 '</section><p>'+(guest?'退出会失去游客身份。绑定未注册的邮箱即可保留当前素材和直链。':'进度条显示素材占个人额度的比例。达到上限后可下载或删除已有素材。')+'</p><button class="solid wide" id="edit">'+(guest?'绑定新邮箱':'设置 / 修改密码')+'</button><button class="wide" id="out">退出登录</button>')
 if(loaded&&quotaMB)$('pct').textContent=label
 if(typeof attachManager==='function')attachManager()
 else $('problem').textContent='管理模块未加载，请强制刷新页面。'
 if(loaded){
  const used=document.createElement('p')
  used.id='quotaMessage'
  used.textContent=quotaMB===null?'额度读取失败，刷新后再上传。':total>quotaMB*mb?'已超出 '+size(total-quotaMB*mb)+'，原素材保留，暂停新增。':(total>=quotaMB*mb?'已达上限，上传前请先清理素材。':(quotaMB!==null&&total>=quotaMB*mb*0.8?'空间快满了 · ':'')+'剩余 '+size(quotaMB*mb-total))
  if(quotaMB!==null&&total>=quotaMB*mb*0.8)used.style.color='#ffdf9f'
  body.querySelector('.usage').append(used)
 }
 $('who').insertAdjacentHTML('afterend','<small>v0.9.2.1</small>')
 $('who').textContent=guest?'仅当前浏览器可访问':user.email
 if($('retry'))$('retry').onclick=()=>task(async()=>{await refresh();account()})
 $('edit').onclick=()=>formView(guest?'bind':'password')
 $('out').onclick=()=>task(async()=>{
  if(guest){
   await refresh()
   if(items.length||user.new_email)throw Error('请先绑定邮箱，或备份并移除游客素材后再退出。')
   if(!confirm('退出后无法恢复此游客身份，确定退出吗？'))return
  }
  ok(await auth.signOut({scope:'local'}))
  wipe();tell('已退出本机账号')
 })
}
function sent(mode){
 screen('请查看邮箱','<p>请在发起请求的同一浏览器中打开最新邮件的链接。请留意垃圾邮件和 Supabase Auth 发件人。</p><p>'+
 (mode==='bind'?'确认前请保留游客会话。完成验证后，在「我的账号」设置密码。':mode==='recover'?'点击最新邮件里的 Reset password。请勿切换设备或在邮件 App 内置浏览器打开。旧链接可能已失效。':'请勿将登录链接转发给他人。')+'</p><button class="solid wide" id="done">知道了</button>')
 $('done').onclick=()=>panel.close()
}
function formView(mode,email=''){
 const login=mode==='login',reg=mode==='register',passwd=mode==='password',bind=mode==='bind'
 const [title,label,desc]={
 login:['欢迎回来','登录',''],
 register:['创建账号','注册','屿间内测中。请用收到邀请的邮箱和一次性邀请码注册。'],
 magic:['邮箱链接登录','发送登录链接','内测期间仅项目授权邮箱可用。请用同一浏览器打开最新邮件。'],
 recover:['找回密码','发送重置邮件','内测期间，仅项目授权邮箱能收到邮件。请用同一设备和浏览器打开最新邮件。'],
 bind:['绑定新邮箱','发送验证邮件','保留游客素材和直链。请输入尚未注册的邮箱，验证后再设置密码。'],
 password:['设置新密码','保存新密码','请使用至少 8 位的独立密码。'],
 guest:['游客模式','以游客身份继续','游客素材与当前浏览器绑定。清理网站数据或更换设备前，请先绑定邮箱。']
 }[mode]
 const guest=mode==='guest'
 screen(title,(desc?'<p>'+desc+'</p>':'')+'<form id="authForm">'+
 (!passwd&&!guest?'<label>邮箱<input id="mail" type="email" autocomplete="email" placeholder="name@example.com" required></label>':'')+
 (reg?'<label>邀请码<input id="invite" required autocapitalize="none" spellcheck="false" autocomplete="off" placeholder="粘贴 32 位邀请码"></label>':'')+
 (login||reg||passwd?'<label>'+(login?'密码':'新密码')+'<input id="pw" type="password" required '+(login?'autocomplete="current-password"':'minlength="8" autocomplete="new-password"')+' placeholder="'+(login?'输入密码':'至少 8 位')+'"></label>':'')+
 (passwd||reg?'<label>确认密码<input id="again" type="password" autocomplete="new-password" required placeholder="再输入一次"></label>':'')+
 '<button class="solid wide">'+label+'</button></form>'+
 (login?'<div class="split"><button data-page="magic">邮箱链接登录</button><button data-page="recover">忘记密码？</button></div><button class="wide" data-page="register">凭邀请码注册</button>':'<button id="back" class="quiet wide">返回'+(user?'我的账号':'登录')+'</button>'))
 if($('mail'))$('mail').value=email
 if($('back'))$('back').onclick=()=>user?account():formView('login',$('mail')?.value)
 body.querySelectorAll('[data-page]').forEach(btn=>btn.onclick=()=>formView(btn.dataset.page,$('mail').value))
 $('authForm').onsubmit=e=>{
  e.preventDefault()
  const email=$('mail')?.value.trim(),password=$('pw')?.value
  const invite=$('invite')?.value.trim().toLowerCase()
  if(reg&&!/^[a-f0-9]{32}$/.test(invite)){$('problem').textContent='请粘贴完整的 32 位邀请码。';return}
  if($('again')&&password!==$('again').value){$('problem').textContent='两次密码不一致，请检查。';return}
  task(async()=>{
   if(guest||login||reg){
    const result=ok(await (guest?auth.signInAnonymously():login?auth.signInWithPassword({email,password}):auth.signUp({email,password,options:{emailRedirectTo:base,data:{isle_invite:invite}}})))
    if(!result.session){sent(mode);return}
    await adopt(result.user);panel.close();tell(guest?'已进入游客空间':'登录成功')
   }else if(passwd){
    user=ok(await auth.updateUser({password})).user
    panel.close();displayUser();tell('密码已更新')
   }else{
    if(bind)ok(await auth.updateUser({email},{emailRedirectTo:base}))
    else if(mode==='recover')ok(await auth.resetPasswordForEmail(email,{redirectTo:base}))
    else ok(await auth.signInWithOtp({email,options:{emailRedirectTo:base,shouldCreateUser:false}}))
    sent(mode)
   }
  })
 }
}
function mailIssue(error){
 const code=error?.code
 if(code==='pkce_code_verifier_not_found'||error?.name==='AuthPKCECodeVerifierMissingError')return 'R01 · 当前浏览器找不到申请记录。请使用原设备、原浏览器和同一个用户配置，避免无痕窗口或邮件内置浏览器。'
 if(code==='bad_code_verifier')return 'R02 · 链接与申请记录不匹配。请只使用最近一次申请的邮件。'
 if(['otp_expired','flow_state_expired','flow_state_not_found'].includes(code))return 'R03 · 验证记录已过期、已使用或不存在。请重新申请，收到后只打开一次。'
 if(error?.status===429||code==='over_request_rate_limit')return 'R04 · 请求过于频繁，请稍后再试。'
 if(error?.name==='AuthRetryableFetchError'||error?.status>=500||error?.status===0)return 'R05 · 验证服务暂时不可用，请检查网络后再试。'
 return 'R06 · 验证没有完成。请勿转发邮件或链接，联系管理员核对验证日志。'
}
async function initAccount(){
 const q=new URLSearchParams(location.search)
 let flow,notice
 const fragment=new URLSearchParams(location.hash.slice(1))
 if(q.has('error')||q.has('error_code')||fragment.has('error')||fragment.has('error_code')||fragment.has('access_token')){
  history.replaceState(null,'',base)
  notice=mailIssue({code:q.get('error_code')||fragment.get('error_code')})
 }else if(q.has('code')){
  const code=q.get('code')
  history.replaceState(null,'',base)
  try{
   const flowId=q.get('sb_flow_id')
   const response=await auth.exchangeCodeForSession(code,flowId?{flowId}:undefined)
   if(response.error||!response.data?.session)notice=mailIssue(response.error)
   else flow=response.data.redirectType
  }catch(error){notice=mailIssue(error)}
 }
 try{
  const session=ok(await auth.getSession()).session
  if(session)user=ok(await auth.getUser()).user
  if(flow==='recovery'&&!user)notice='R07 · 未取得有效登录状态，请重新申请重置邮件。'
 }catch{
  screen('无法确认登录状态','<p>请检查网络后重试。</p><button class="wide" id="reload">重新加载</button>')
  $('reload').onclick=()=>location.reload()
  return
 }
 displayUser();ready=true
 auth.onAuthStateChange((event,session)=>{
  if(!ready||event==='INITIAL_SESSION')return
  const next=session?.user
  if((event==='SIGNED_OUT'&&!transition)||(!transition&&(next?.id!==user?.id||next?.is_anonymous!==user?.is_anonymous))){
   ready=false;wipe();location.replace(base)
  }
 })
 if(user&&flow==='recovery')formView('password')
 else if(user&&q.has('code')&&!notice){
  screen('邮箱验证成功','<p id="verified"></p><button class="solid wide" id="openAccount">我的账号</button>')
  $('verified').textContent='已登录 '+(user.email||'')+'。如需修改密码，进入「我的账号」选择「设置 / 修改密码」。'
  $('openAccount').onclick=account
 }
 if(notice){
  screen('邮件验证未完成','<p id="why"></p><button class="wide" id="reopen">返回账号</button>'+(user?'':'<button class="solid wide" id="retryEmail">重新找回密码</button>'))
  $('why').textContent=notice
  $('reopen').onclick=account
  if($('retryEmail'))$('retryEmail').onclick=()=>formView('recover')
 }
 await refresh()
}
window.addEventListener('pageshow',e=>{if(e.persisted){wipe();location.reload()}})
