import {useState} from 'react'
import type {RedeemResponse} from '@prismforge/shared'
import {api} from '../lib/api'
import {useAction} from '../lib/hooks'
import {Modal} from './Modal'
import {toast} from './Toast'
export function RechargeModal({onClose,onRedeem}:{onClose:()=>void;onRedeem:(credits:number)=>void}){
 const [code,setCode]=useState('');const {busy,run}=useAction()
 return <Modal title="充值或兑换" busy={busy} onClose={onClose}>
 <form className="sec" onSubmit={e=>{e.preventDefault();run(async()=>{
 const result=await api<RedeemResponse>('/wallet/redeem','POST',{code:code.trim()});onRedeem(result.creditsRemaining);toast('到账 '+result.creditsAdded+' 积分');onClose()
 })}}><label htmlFor="redeem" className="lbl">兑换码</label><div className="row"><input id="redeem" className="input mono" style={{flex:1}} placeholder="PRISM-XXXX" value={code} required onChange={e=>setCode(e.target.value)}/><button className="btn primary" disabled={busy||!code.trim()}>兑换</button></div><p className="hint">演示体验码：PRISM-500，管理员可在后台批量生成新兑换码</p></form>
 <span className="lbl">套餐预览</span><div className="packs">{['500','1,500','5,000'].map(value=><div className="pack" key={value}><b>{value}</b>积分</div>)}</div><p className="note">在线支付接口预留给自托管部署。当前请使用兑换码，或联系管理员充值。</p></Modal>
}
