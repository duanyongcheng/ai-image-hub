import type { AssetDetailResponse, AssetDto } from '@prismforge/shared'

export const tokenKey = 'pf-token'
export class ApiError extends Error {
  constructor(message:string, readonly status:number){super(message)}
}
export async function api<T>(path:string, method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE'='GET', body?:unknown,signal?:AbortSignal):Promise<T> {
  const token = localStorage.getItem(tokenKey)
  const headers = new Headers()
  if(token) headers.set('Authorization','Bearer '+token)
  if(body!==undefined) headers.set('Content-Type','application/json')
  const response=await fetch('/api'+path,{method,signal,headers,credentials:'include',body:JSON.stringify(body)})
  const data=await response.json().catch(()=>null)
  if(response.status===401 && !path.startsWith('/auth/') && token===localStorage.getItem(tokenKey)) window.dispatchEvent(new Event('pf-expired'))
  if(!response.ok || data===null) throw new ApiError(data?.error || '服务暂时不可用，请检查连接后重试',response.status)
  return data
}
export function readImage(file:File){
  return new Promise<string>((resolve,reject)=>{
    if(!file.type.startsWith('image/')) return reject(new Error('请选择图片文件'))
    const reader=new FileReader()
    reader.onerror=()=>reject(new Error('无法读取图片'))
    reader.onload=()=>resolve(String(reader.result))
    reader.readAsDataURL(file)
  })
}
export async function upload(file:File){
  return api<AssetDetailResponse>('/assets/upload','POST',{title:file.name.slice(0,200),dataUrl:await readImage(file)})
}
export function favorite(asset:AssetDto){
  return api<{asset:AssetDto}>('/assets/'+encodeURIComponent(asset.id)+'/favorite','PATCH',{favorite:!asset.favorite})
}
