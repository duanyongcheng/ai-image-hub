import {useCallback,useEffect,useRef,useState} from 'react'
import {toast} from '../components/Toast'
import {api} from './api'

export const messageOf=(error:unknown)=>error instanceof Error?error.message:'操作失败，请重试'
export function useAction(){
 const [busy,setBusy]=useState(false)
 const running=useRef(false)
 async function run(action:()=>Promise<void>){
  if(running.current) return
  running.current=true; setBusy(true)
  try {await action()} catch(error){toast(messageOf(error),true)} finally{running.current=false;setBusy(false)}
 }
 return {busy,run}
}
export function useQuery<T>(path:string,version=0){
 const [data,setData]=useState<T>()
 const [error,setError]=useState('')
 const [revision,bump]=useState(0)
 const reload=useCallback(()=>bump(n=>n+1),[])
 useEffect(()=>{
  const request=new AbortController()
  setError('')
  api<T>(path,'GET',undefined,request.signal).then(value=>{if(!request.signal.aborted)setData(value)}).catch(e=>{if(!request.signal.aborted)setError(messageOf(e))})
  return ()=>request.abort()
 },[path,revision,version])
 return {data,setData,error,reload}
}
export function useDismiss(close:()=>void){
 const ref=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close()}
  const outside=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))close()}
  document.addEventListener('keydown',key);document.addEventListener('pointerdown',outside)
  return ()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside)}
 },[close]);return ref
}
