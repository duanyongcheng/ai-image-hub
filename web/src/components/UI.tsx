import type {ReactNode,ButtonHTMLAttributes,InputHTMLAttributes} from 'react'
import {Icon,type IconName} from '../lib/icons'
import {copy} from './Toast'
export function IconButton({icon,label,size,className='',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{icon:IconName;label:string;size?:number}){
 return <button type="button" className={'icon-btn '+className} aria-label={label} title={label} {...props}><Icon name={icon} size={size}/></button>
}
export function Segment<T extends string|number>({options,value,onChange,label,disabled=false}:{options:readonly (readonly [T,ReactNode,boolean?])[];value:T;onChange:(value:T)=>void;label:string;disabled?:boolean}){
 return <div className="seg" role="group" aria-label={label}>{options.map(([key,text,off])=><button type="button" key={key} aria-pressed={value===key} disabled={disabled||off} onClick={()=>onChange(key)}>{text}</button>)}</div>
}
export function Toggle({children,...props}:InputHTMLAttributes<HTMLInputElement>){return <label className="switch"><input type="checkbox" {...props}/><i/>{children}</label>}
export function Field({label,...props}:InputHTMLAttributes<HTMLInputElement>&{label:string}){return <label className="field"><span>{label}</span><input className="input" {...props}/></label>}
export function Code({value}:{value:string}){return <div className="code-wrap"><pre className="code mono">{value}</pre><IconButton className="copy-fab" icon="copy" label="复制" size={16} onClick={()=>copy(value)}/></div>}
export function Table({headers,children}:{headers:string[];children:ReactNode}){
 return <div className="tbl-wrap"><table className="tbl"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{Array.isArray(children)&&children.length===0?<tr><td colSpan={headers.length} className="hint">暂无记录</td></tr>:children}</tbody></table></div>
}
export function Loading({error,reload}:{error:string;reload:()=>void}){return <div className="empty" role="status">{error||'正在加载…'}{error&&<button className="btn ghost" onClick={reload}>重试</button>}</div>}
export function Heading({title,hint}:{title:string;hint?:string}){return <header className="set-head"><div><h2>{title}</h2>{hint&&<p className="hint">{hint}</p>}</div></header>}
