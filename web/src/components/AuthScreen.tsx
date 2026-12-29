import {useState,type FormEvent} from 'react'
import type {AuthStatusResponse,AuthSuccessResponse,UserDto} from '@prismforge/shared'
import {api,tokenKey} from '../lib/api'
import {messageOf} from '../lib/hooks'
import {Logo,Icon} from '../lib/icons'
import {Field,Segment} from './UI'
import {PalettePopover} from './PalettePopover'
export function AuthScreen({status,onAuth}:{status:AuthStatusResponse;onAuth:(user:UserDto)=>void}){
 const [mode,setMode]=useState<'login'|'register'>('login')
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[displayName,setName]=useState('')
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const registration=mode==='register'
 const blocked=registration&&!status.openRegistration
 async function submit(event:FormEvent){
 event.preventDefault();if(busy||blocked)return
 setBusy(true);setError('')
 try{
 const result=await api<AuthSuccessResponse>('/auth/'+mode,'POST',{email,password,displayName:registration?displayName:undefined})
 localStorage.setItem(tokenKey,result.token);onAuth(result.user)
 }catch(e){setError(messageOf(e))}finally{setBusy(false)}
 }
 return <main className="auth"><div className="auth-tools"><PalettePopover/></div>
 <section className="auth-lightbox"><div className="frame reveal"><img src="/showcase/art-4.png" alt="玻璃温室"/></div></section>
 <section className="auth-panel"><div className="auth-inner"><header className="row"><Logo/><h1>PrismForge</h1></header>
 <Segment label="账号" disabled={busy} options={[["login","登录"],["register","注册账号"]]} value={mode} onChange={v=>{setMode(v);setError('');setPassword('')}}/>
 <p className="hint">{status.openRegistration?<><i className="dot own"/> 开放注册中 · 新账号赠送 {status.signupBonusCredits} 体验积分</>:'站点当前已关闭开放注册，请联系管理员'}</p>
 <form className="form" onSubmit={submit}>
 {registration&&<Field label="显示名称" required maxLength={100} value={displayName} autoComplete="nickname" onChange={e=>setName(e.target.value)}/>}
 <Field label="邮箱" type="email" required autoComplete="username" placeholder="name@example.com" value={email} onChange={e=>setEmail(e.target.value)}/>
 <Field label="密码" type="password" required minLength={registration?6:1} placeholder={registration?'至少 6 位':'输入密码'} autoComplete={registration?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/>
 {error&&<p role="alert" className="error">{error}</p>}
 <button className="btn primary" disabled={busy||blocked}>{busy?'正在提交…':registration?'注册账号':'登录'}<Icon name="chevronR" size={16}/></button></form>
 {!registration&&<button className="hint" disabled={busy} onClick={()=>{setEmail('admin@prismforge.local');setPassword('admin123456');setError('')}}>一键填入默认管理员 (admin@prismforge.local)</button>}
 </div></section></main>
}
