import type {AssetDto} from '@prismforge/shared'
import {modelLabel,sourceLabel} from '../lib/workspace'
import {copy} from './Toast'
import {IconButton} from './UI'
export function AssetInfo({asset:a}:{asset:AssetDto}){
 return <dl className="kv"><dt>asset_id</dt><dd><button className="mono link" title="复制 asset_id" onClick={()=>copy(a.id)}>{a.id}</button></dd>
 <dt>来源</dt><dd><span className={'badge '+(a.source==='mcp'?'agent':'')}>{sourceLabel(a)}</span></dd>
 <dt>模型</dt><dd>{modelLabel(a)}</dd><dt>参数</dt><dd>{a.params}</dd>
 <dt>渠道</dt><dd>{a.model==='upload'?<span className="badge">上传 · 0 积分</span>:a.channelTier==='own'?<span className="badge own">自有 Key · 0 积分</span>:<span className="badge credit">系统渠道 · {a.cost} 积分</span>}{a.isDemo&&' 演示沙箱'}</dd>
 <dt>保留</dt><dd>{a.favorite?'已收藏，不会被清理':'未收藏，'+(a.daysLeft??'—')+' 天后自动清理'}</dd></dl>
}
export function Prompt({asset,expanded}:{asset:AssetDto;expanded?:boolean}){return <><div className="sec-head"><span className="lbl">{asset.op==='create'?'提示词':'本次修改'}</span><IconButton icon="copy" label="复制提示词" size={16} disabled={!asset.prompt} onClick={()=>copy(asset.prompt)}/></div><p className={expanded===undefined?'d-prompt':'prompt-box'+(expanded?' open':'')}>{asset.prompt||'暂无提示词'}</p></>}
