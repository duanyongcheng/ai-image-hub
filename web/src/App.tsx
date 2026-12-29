import {useEffect,useState} from 'react'
import type {AssetDto,AuthStatusResponse,StudioCatalogResponse,UserDto} from '@prismforge/shared'
import {api,tokenKey} from './lib/api'
import {Icon,Logo} from './lib/icons'
import {useAction,useDismiss,useQuery} from './lib/hooks'
import {WorkspaceContext,fmt} from './lib/workspace'
import {Toast} from './components/Toast'
import {Loading} from './components/UI'
import {AuthScreen} from './components/AuthScreen'
import {PalettePopover} from './components/PalettePopover'
import {RechargeModal} from './components/RechargeModal'
import {LibraryView} from './views/LibraryView'
import {StudioView} from './views/StudioView'
import {SettingsView} from './views/SettingsView'
import {AdminView} from './views/AdminView'

const navigation=[['studio','sparkles','工作台'],['library','grid','资产库'],['settings','sliders','设置'],['admin','shield','管理']] as const
const settings=[['channels','plug','渠道'],['mcp','bot','WorkBuddy 连接'],['wallet','wallet','钱包与账单']] as const
const admin=[['channels','server','系统渠道与定价'],['users','users','用户与兑换码'],['storage','layers','存储驱动与清理'],['logs','log','全局双审计日志']] as const

export default function App(){return <><Session/><Toast/></>}
function Session(){
 const status=useQuery<AuthStatusResponse>('/auth/status')
 const {reload,setData,data}=status
 useEffect(()=>{
  const reset=()=>{localStorage.removeItem(tokenKey);setData(undefined);reload()}
  window.addEventListener('pf-expired',reset);return ()=>window.removeEventListener('pf-expired',reset)
 },[setData,reload])
 if(!data)return <Loading {...status}/>
 if(!data.user)return <AuthScreen status={data} onAuth={user=>setData({...data,user})}/>
 const user=data.user
 return <Shell key={user.id} user={user} refreshUser={reload} updateCredits={credits=>setData(prev=>prev?.user?.id===user.id?{...prev,user:{...prev.user,credits}}:prev)}/>
}
function Account({user}:{user:UserDto}){
 const [open,setOpen]=useState(false);const ref=useDismiss(()=>setOpen(false));const {busy,run}=useAction()
 return <div ref={ref} className="pop-anchor"><button className="avatar" title={user.displayName} aria-label="账号" aria-expanded={open} onClick={()=>setOpen(!open)}>{Array.from(user.displayName)[0]}</button>
 {open&&<div className="pal-pop account"><div className="row"><b>{user.displayName}</b><span className="badge">{user.role==='admin'?'管理员':'普通用户'}</span></div><p className="hint">{user.email}</p><button className="btn ghost" disabled={busy} onClick={()=>run(async()=>{await api('/auth/logout','POST');location.hash='#/studio';window.dispatchEvent(new Event('pf-expired'))})}>退出登录</button></div>}</div>
}
function Shell({user,refreshUser,updateCredits}:{user:UserDto;refreshUser:()=>void;updateCredits:(value:number)=>void}){
 const [hash,setHash]=useState(location.hash)
 const [recharge,setRecharge]=useState(false)
 const [currentId,select]=useState('')
 const catalog=useQuery<StudioCatalogResponse>('/studio/catalog')
 const gallery=useQuery<{assets:AssetDto[]}>('/assets')
 useEffect(()=>{
 const change=()=>setHash(location.hash)
 window.addEventListener('hashchange',change);return ()=>window.removeEventListener('hashchange',change)
 },[])
 const [path,query]=hash.slice(2).split('?'),[route,tab]=path.split('/')
 const params=new URLSearchParams(query)
 const nav=navigation.filter(([id])=>id!=='admin'||user.role==='admin')
 const [view,,title]=nav.find(([id])=>id===route)??navigation[0]
 const tabs=view==='admin'?admin:settings
 const sub=tabs.find(([id])=>id===tab)??tabs[0]
 const assets=gallery.data?.assets??[]
 const active=assets.find(a=>a.id===currentId)??assets[0]
 const crumb=view==='studio'?active?.title||'新建作品':view==='library'?'Web 工作台与 MCP 的全部作品':sub[2]
 return <div className="app"><nav className="rail" aria-label="主导航"><Logo/>{nav.map(([key,icon,label])=><a className="rail-link" key={key} href={'#/'+key} aria-current={key===view?'page':undefined}><Icon name={icon} size={21}/><span>{label}</span></a>)}<div className="rail-foot"><PalettePopover/><Account user={user}/></div></nav>
 <div className="main"><header className="topbar"><h1>{title}</h1><span className="crumb">/　{crumb}</span><span className="sp"/><button className="pill" aria-label="积分余额，点击充值" onClick={()=>setRecharge(true)}><Icon name="bolt" size={16}/><span id="credits">{fmt(user.credits)}</span><span className="hint">积分</span></button></header>
 <main className="view" key={view}>{catalog.data&&gallery.data?<WorkspaceContext.Provider value={{user,assets,currentId:currentId||active?.id||'',select,catalog:catalog.data,refreshUser,updateCredits,refreshCatalog:catalog.reload,refreshAssets:gallery.reload,recharge:()=>setRecharge(true)}}>
 {view==='studio'?<StudioView key={hash} requested={params.get('asset')} tool={params.get('tool')}/>:view==='library'?<LibraryView open={params.get('open')}/>:<div className="settings"><nav className="set-nav" aria-label={title+'分区'}>{tabs.map(([id,icon,label])=><a key={id} href={'#/'+view+'/'+id} aria-current={id===sub[0]?'page':undefined}><Icon name={icon} size={17}/>{label}</a>)}</nav><div className="set-body" key={sub[0]}>{view==='admin'&&user.role==='admin'?<AdminView tab={sub[0]}/>:<SettingsView tab={sub[0]}/>}</div></div>}
 </WorkspaceContext.Provider>:<Loading error={catalog.error||gallery.error} reload={()=>{catalog.reload();gallery.reload()}}/>}</main></div>
 {recharge&&<RechargeModal onClose={()=>setRecharge(false)} onRedeem={updateCredits}/>}</div>
}
