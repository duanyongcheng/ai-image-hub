import {useEffect,useRef,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {Icon} from '../lib/icons'
import {useAction} from '../lib/hooks'

interface Props { title:string;children:ReactNode;onClose:()=>void;wide?:boolean;footer?:ReactNode;busy?:boolean }
export function Modal({title,children,onClose,wide,footer,busy}:Props){
 const ref=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const previous=document.activeElement
  const box=ref.current!
  const first=box.querySelector<HTMLElement>('input,textarea,select,button.primary,button.pick')
  ;(first??box).focus({preventScroll:true})
  return ()=>{if(previous instanceof HTMLElement)previous.focus({preventScroll:true})}
 },[])
 function close(){if(!busy)onClose()}
 return createPortal(<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}
 onKeyDown={e=>{
 if(e.key==='Escape'){e.stopPropagation();close()}
 if(e.key!=='Tab')return
 const targets=Array.from(ref.current!.querySelectorAll<HTMLElement>('button:enabled,input:enabled,select:enabled,textarea:enabled,a[href]'))
 const first=targets[0],last=targets[targets.length-1]
 if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
 if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 }}>
 <div ref={ref} tabIndex={-1} className={wide?'modal wide':'modal'} role="dialog" aria-modal="true" aria-label={title}>
 <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="关闭" disabled={busy} onClick={close}><Icon name="x"/></button></header>
 <div className="modal-body">{children}</div>{footer&&<footer>{footer}</footer>}</div></div>,document.body)
}
export function Confirm({title,children,onClose,onConfirm,label='确认'}:Props&{onConfirm:()=>Promise<void>;label?:string}){
 const {busy,run}=useAction()
 return <Modal title={title} onClose={onClose} busy={busy} footer={<><button className="btn ghost" disabled={busy} onClick={onClose}>取消</button><button className="btn danger" disabled={busy} onClick={()=>run(async()=>{await onConfirm();onClose()})}>{label}</button></>}>{children}</Modal>
}
