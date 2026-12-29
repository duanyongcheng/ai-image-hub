import {useState,useEffect} from 'react'
import {Icon} from '../lib/icons'
interface Notice {id:number;message:string;error:boolean}
let nextId=1
export function toast(message:string,error=false){
  window.dispatchEvent(new CustomEvent<Notice>('pf-toast',{detail:{id:nextId++,message,error}}))
}
export async function copy(value:string){
 try{ await navigator.clipboard.writeText(value);toast('已复制') }catch{toast('无法访问剪贴板，请手动复制',true)}
}
export function Toast(){
 const [items,setItems]=useState<Notice[]>([])
 useEffect(()=>{
   function receive(event:Event){const item=(event as CustomEvent<Notice>).detail
    setItems(list=>[...list,item]);window.setTimeout(()=>setItems(list=>list.filter(n=>n.id!==item.id)),3400)}
   window.addEventListener('pf-toast',receive);return ()=>window.removeEventListener('pf-toast',receive)
 },[])
 return <div id="toasts" aria-live="polite">{items.map(item=><div key={item.id} className={item.error?'toast err':'toast'}><Icon name={item.error?'info':'check'} size={16}/><span>{item.message}</span></div>)}</div>
}
