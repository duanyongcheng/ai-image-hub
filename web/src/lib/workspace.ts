import {createContext,useContext} from 'react'
import type {AssetDto,StudioCatalogResponse,UserDto} from '@prismforge/shared'
export interface Workspace {
 user:UserDto
 catalog:StudioCatalogResponse
 assets:AssetDto[]
 currentId:string
 select:(id:string)=>void
 updateCredits:(credits:number)=>void
 refreshCatalog:()=>void
 refreshAssets:()=>void
 refreshUser:()=>void
 recharge:()=>void
}
export const WorkspaceContext=createContext<Workspace|null>(null)
export function useWorkspace(){
 const workspace=useContext(WorkspaceContext)
 if(!workspace)throw Error('Missing workspace')
 return workspace
}
export const fmt=(n:number)=>n.toLocaleString('en-US')
export const date=(value:string)=>new Date(value).toLocaleString('zh-CN',{hour12:false})
export function ago(value:string){
 const minutes=Math.round((Date.now()-Date.parse(value))/60000)
 if(minutes<1)return '刚刚'
 if(minutes<60)return minutes+' 分钟前'
 return minutes<1440?Math.round(minutes/60)+' 小时前':Math.round(minutes/1440)+' 天前'
}
export const sourceLabel=(asset:AssetDto)=>asset.source==='mcp'?'MCP · '+(asset.agentName||'WorkBuddy'):'Web 工作台'
export const opLabel={create:'新建',refine:'对话微调',mask:'局部重绘'}
export const modelLabel=(asset:AssetDto)=>asset.model==='upload'?'本地上传':asset.modelName
