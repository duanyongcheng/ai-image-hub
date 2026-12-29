import {useState} from 'react'
import {PALETTES} from '@prismforge/shared'
import {Icon} from '../lib/icons'
import {useDismiss} from '../lib/hooks'
import {IconButton,Segment} from './UI'
export function PalettePopover(){
 const [open,setOpen]=useState(false)
 const ref=useDismiss(()=>setOpen(false))
 const [theme,setTheme]=useState<'dark'|'light'>(document.documentElement.dataset.theme==='light'?'light':'dark')
 const [palette,setPalette]=useState(document.documentElement.dataset.palette)
 function change(value:'dark'|'light'){
  document.documentElement.dataset.theme=value;localStorage.setItem('pf-theme',value);setTheme(value)
 }
 const dark=theme==='dark'
 return <><div ref={ref} className="pop-anchor"><IconButton id="pal-btn" icon="palette" size={19} label="配色" aria-expanded={open} onClick={()=>setOpen(!open)}/>
 {open&&<div className="pal-pop"><h2>配色</h2><Segment label="明暗" value={theme} onChange={change} options={[["dark",<><Icon name="moon" size={15}/>深色</>],["light",<><Icon name="sun" size={15}/>浅色</>]]}/>
 {PALETTES.map(p=><button key={p.id} className="pal-row" aria-pressed={palette===p.id} onClick={()=>{document.documentElement.dataset.palette=p.id;localStorage.setItem('pf-palette',p.id);setPalette(p.id)}}><span className="sw">{p[theme].map((color,i)=><i key={i} style={{background:color}}/>)}</span><span><b>{p.name}</b><small>{p.desc}</small></span></button>)}</div>}</div>
 <IconButton id="theme-btn" icon={dark?'sun':'moon'} size={19} label={dark?'切换到浅色':'切换到深色'} onClick={()=>change(dark?'light':'dark')}/></>
}
