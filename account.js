'use strict'
// All auth calls use the site's existing PKCE client.
const auth=db.auth
let ready=false,transition=false,loaded=false
function usage(){
 const audio=items.filter(x=>x.file_type==='audio')
 const images=items.filter(x=>x.file_type==='image')
 const bytes=a=>a.reduce((t,x)=>t+Number(x.file_size),0)
 return {audio,images,bytes,total:bytes(items)}
}
function displayUser(){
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
 email_address_not_authorized:'测试期间仅限已授权邮箱收信，请联系站点管理员。'
 }
 return errors[e.code]||(/anonymous sign-ins.*disabled/i.test(e.message)?errors.anonymous_provider_disabled:/signups.*not allowed/i.test(e.message)?errors.signup_disabled:e.status===429?errors.over_request_rate_limit:'操作未完成，请检查网络或稍后重试。'+(e.code?' ('+e.code+')':''))
}
function screen(title,html){
 show('<div class="identity"><small>ISLE SPACE　/　账号</small><h2>'+title+'</h2>'+html+'</div>')
}
function wipe(){
 user=null;items=[];loaded=false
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
 const {images,audio,bytes,total}=usage()
 screen(guest?'游客空间':'我的账号','<p id="who"></p><section class="usage"><span>已用容量</span><strong>'+ (loaded?size(total):'读取失败')+'</strong>'+
 (loaded?'<div class="meter" '+(total?'':'hidden')+'><i style="width:'+(total?100*bytes(images)/total:0)+'%"></i></div><div class="split"><span>图片 '+images.length+' 份 · '+size(bytes(images))+'</span><span>音乐 '+audio.length+' 份 · '+size(bytes(audio))+'</span></div>':'<button id="retry">重新读取</button>')+
 '</section><p>'+(guest?'退出会失去游客身份。绑定未注册的邮箱即可保留当前素材和直链。':'容量按全部素材的文件大小合计，色条表示图片与音乐的占比。')+'</p><button class="solid wide" id="edit">'+(guest?'绑定新邮箱':'设置 / 修改密码')+'</button><button class="wide" id="out">退出登录</button>')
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
function recoveryCode(email=''){
 screen('输入重置验证码','<p>请在最新的重置邮件里查看数字验证码。可以用手机收信，在这里输入。请勿向任何人提供验证码。</p>'+
 '<form id="verifyReset"><label>注册邮箱<input id="mail" type="email" autocomplete="email" required></label>'+
 '<label>邮件验证码<input id="otp" type="text" inputmode="numeric" autocomplete="one-time-code" required placeholder="输入邮件中的数字"></label>'+
 '<button class="solid wide">验证并设置新密码</button></form><button class="wide" id="retryReset">重新申请邮件</button>')
 $('mail').value=email
 $('retryReset').onclick=()=>formView('recover',$('mail').value)
 $('verifyReset').onsubmit=e=>{
  e.preventDefault()
  const token=$('otp').value.replace(/\s/g,''),email=$('mail').value.trim()
  if(!/^[0-9]{6,10}$/.test(token)){$('problem').textContent='请输入最新邮件中的完整数字验证码。';return}
  task(async()=>{
   const {data,error}=await auth.verifyOtp({email,token,type:'recovery'})
   if(error){
    if(error.status===429)throw Error('验证太频繁，请稍后再试。')
    if(error.status===0||error.status>=500)throw Error('暂时无法连接验证服务，请稍后重试。')
    throw Error('验证失败，请核对注册邮箱和最新验证码。若已过期，请重新申请邮件。')
   }
   if(!data?.session?.user)throw Error('没有取得登录状态，请重新申请邮件。')
   user=data.session.user;displayUser()
   formView('password')
   try{await refresh()}catch{tell('素材加载失败，可稍后刷新。')}
  })
 }
}
function sent(mode){
 screen('请查看邮箱','<p>请在发起请求的同一浏览器中打开最新邮件的链接。请留意垃圾邮件和 Supabase Auth 发件人。</p><p>'+
 (mode==='bind'?'确认前请保留游客会话。完成验证后，在「我的账号」设置密码。':mode==='recover'?'如果邮箱已注册，你将收到重置密码的链接。':'请勿将登录链接转发给他人。')+'</p><button class="solid wide" id="done">知道了</button>')
 $('done').onclick=()=>panel.close()
}
function formView(mode,email=''){
 const login=mode==='login',reg=mode==='register',passwd=mode==='password',bind=mode==='bind'
 const [title,label,desc]={
 login:['欢迎回来','登录',''],
 register:['创建账号','注册','注册后请在此浏览器打开验证邮件。'],
 magic:['邮箱链接登录','发送登录链接','使用已有账号的邮箱，无需密码。'],
 recover:['找回密码','发送重置邮件','输入注册邮箱，收到邮件后在这里填写验证码。'],
 bind:['绑定新邮箱','发送验证邮件','保留游客素材和直链。请输入尚未注册的邮箱，验证后再设置密码。'],
 password:['设置新密码','保存新密码','请使用至少 8 位的独立密码。'],
 guest:['游客模式','以游客身份继续','游客素材与当前浏览器绑定。清理网站数据或更换设备前，请先绑定邮箱。']
 }[mode]
 const guest=mode==='guest'
 screen(title,(desc?'<p>'+desc+'</p>':'')+'<form id="authForm">'+
 (!passwd&&!guest?'<label>邮箱<input id="mail" type="email" autocomplete="email" placeholder="name@example.com" required></label>':'')+
 (login||reg||passwd?'<label>'+(login?'密码':'新密码')+'<input id="pw" type="password" required '+(login?'autocomplete="current-password"':'minlength="8" autocomplete="new-password"')+' placeholder="'+(login?'输入密码':'至少 8 位')+'"></label>':'')+
 (passwd||reg?'<label>确认密码<input id="again" type="password" autocomplete="new-password" required placeholder="再输入一次"></label>':'')+
 '<button class="solid wide">'+label+'</button></form>'+
 (login?'<div class="split"><button data-page="magic">邮箱链接登录</button><button data-page="recover">忘记密码？</button></div><div class="ways"><button data-page="register">注册账号</button><button data-page="guest">游客使用</button></div>':'<button id="back" class="quiet wide">返回'+(user?'我的账号':'登录')+'</button>'))
 if(mode==='recover'){
  const b=document.createElement('button');b.className='wide';b.id='haveCode';b.textContent='我已有验证码'
  b.onclick=()=>recoveryCode($('mail').value);$('authForm').after(b)
 }
 if($('mail'))$('mail').value=email
 if($('back'))$('back').onclick=()=>user?account():formView('login',$('mail')?.value)
 body.querySelectorAll('[data-page]').forEach(btn=>btn.onclick=()=>formView(btn.dataset.page,$('mail').value))
 $('authForm').onsubmit=e=>{
  e.preventDefault()
  const email=$('mail')?.value.trim(),password=$('pw')?.value
  if($('again')&&password!==$('again').value){$('problem').textContent='两次密码不一致，请检查。';return}
  task(async()=>{
   if(guest||login||reg){
    const result=ok(await (guest?auth.signInAnonymously():login?auth.signInWithPassword({email,password}):auth.signUp({email,password,options:{emailRedirectTo:base}})))
    if(!result.session){sent(mode);return}
    await adopt(result.user);panel.close();tell(guest?'已进入游客空间':'登录成功')
   }else if(passwd){
    user=ok(await auth.updateUser({password})).user
    panel.close();displayUser();tell('密码已更新')
   }else{
    if(bind)ok(await auth.updateUser({email},{emailRedirectTo:base}))
    else if(mode==='recover')ok(await auth.resetPasswordForEmail(email,{redirectTo:base}))
    else ok(await auth.signInWithOtp({email,options:{emailRedirectTo:base,shouldCreateUser:false}}))
    if(mode==='recover')recoveryCode(email);else sent(mode)
   }
  })
 }
}
async function initAccount(){
 const q=new URLSearchParams(location.search)
 let flow,notice
 if(q.has('code')){
  const code=q.get('code')
  history.replaceState(null,'',base)
  const response=await auth.exchangeCodeForSession(code).catch(()=>({error:true}))
  if(response.error)notice='链接失效，请在发起请求的浏览器重新申请。'
  else flow=response.data.redirectType
 }else if(q.has('error')||location.hash.includes('error=')){
  history.replaceState(null,'',base);notice='验证链接失效，请重新申请。'
 }
 const session=ok(await auth.getSession()).session
 if(session){
  const res=await auth.getUser()
  if(res.error)throw Error('无法验证登录状态，请刷新页面后再试。')
  user=res.data.user
 }
 displayUser();ready=true
 auth.onAuthStateChange((event,session)=>{
  if(!ready||event==='INITIAL_SESSION')return
  const next=session?.user
  if(event==='SIGNED_OUT'||(!transition&&(next?.id!==user?.id||next?.is_anonymous!==user?.is_anonymous))){
   ready=false;wipe();location.replace(base)
  }
 })
 if(user&&flow==='recovery')formView('password')
 if(notice){
  screen('邮件验证未完成','<p>链接可能已失效，或浏览器缺少验证信息。请使用最新邮件。</p><button class="wide" id="reopen">返回账号</button>'+(user?'':'<button class="solid wide" id="retryEmail">重新找回密码</button>'))
  $('reopen').onclick=account
  if($('retryEmail'))$('retryEmail').onclick=()=>formView('recover')
 }
 await refresh()
}
window.addEventListener('pageshow',e=>{if(e.persisted){wipe();location.reload()}})
