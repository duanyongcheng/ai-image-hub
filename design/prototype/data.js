/* PrismForge UI prototype — data, icons, helpers, store. No build step. */
const PF = (window.PF = { actions: {}, views: {} })

/* ---------- icons ---------- */
const P = {
  sparkles: '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  grid: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  sliders: '<path d="M4 6h9M19 6h1M4 12h3M13 12h7M4 18h10M20 18h0"/><circle cx="16" cy="6" r="2.2"/><circle cx="10" cy="12" r="2.2"/><circle cx="17" cy="18" r="2.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  brush: '<path d="M18 3l3 3-9.5 9.5-3-3z"/><path d="M8.5 12.5C6 12.5 5 14 5 16c0 1.5-1 2.5-2 3 3 1 7 .5 8-2.5"/>',
  eraser: '<path d="M8 20h12M5 15l9-9a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-8 8H9z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  invert: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  wallet: '<path d="M4 7a2 2 0 0 1 2-2h12v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 14h2"/>',
  send: '<path d="M4 12l16-8-6 16-3-7z"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  wand: '<path d="M5 19L17 7M15 5l4 4M19 3v2M20 4h-2M6 5v2M7 6H5"/>',
  compare: '<rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  chevronR: '<path d="M9 6l6 6-6 6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  upload: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
  bot: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 5v4h4M4 13a8 8 0 0 0 14 4l2-2M20 19v-4h-4"/>',
  pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-7.8-9-7.8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
}
PF.icon = (name, size = 18, cls = '') =>
  `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`

/* ---------- tiny helpers ---------- */
PF.$ = (s, r = document) => r.querySelector(s)
PF.$$ = (s, r = document) => Array.from(r.querySelectorAll(s))
PF.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
PF.uid = () => 'pf_' + Math.random().toString(16).slice(2, 8)
PF.sleep = (ms) => new Promise((r) => setTimeout(r, ms))
PF.fmt = (n) => Number(n).toLocaleString('en-US')
PF.ago = (ts) => {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60000))
  if (m < 1) return '刚刚'
  if (m < 60) return m + ' 分钟前'
  if (m < 60 * 24) return Math.round(m / 60) + ' 小时前'
  return Math.round(m / 1440) + ' 天前'
}
PF.clock = (ts) => new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
PF.ratioNum = (r) => { const [a, b] = String(r).split('/').map(Number); return a / b }
PF.titleOf = (t) => { let s = (String(t).split(/[,.，。\n]/)[0] || '').trim(); if (!s) return '未命名'; if (s.length > 22) { s = s.slice(0, 22); const i = s.lastIndexOf(' '); if (i > 10) s = s.slice(0, i); s += '…' } return s }
const mins = (m) => Date.now() - m * 60000
const IMG = (n) => `../../web/public/showcase/art-${n}.png`

PF.toast = (msg, kind = '') => {
  const root = PF.$('#toasts')
  const el = document.createElement('div')
  el.className = 'toast ' + kind
  el.innerHTML = (kind === 'err' ? PF.icon('info', 16) : PF.icon('check', 16)) + `<span>${PF.esc(msg)}</span>`
  root.appendChild(el)
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 220) }, 3200)
}
PF.copy = async (text, label = '已复制') => {
  try { await navigator.clipboard.writeText(text) } catch (e) { /* file:// fallback */ }
  PF.toast(label + ' · ' + (text.length > 28 ? text.slice(0, 28) + '…' : text))
}

/* modal: PF.modal({title, body, buttons:[{label, primary, onClick(close)}], wide}) */
PF.modal = ({ title, body, buttons = [], wide = false, onMount }) => {
  const root = PF.$('#modal-root')
  const wrap = document.createElement('div')
  wrap.className = 'modal-backdrop'
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${PF.esc(title)}">
    <header><h2>${PF.esc(title)}</h2><button class="icon-btn" data-close aria-label="关闭">${PF.icon('x', 18)}</button></header>
    <div class="modal-body">${body}</div>
    ${buttons.length ? `<footer>${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : 'ghost'}" data-btn="${i}">${PF.esc(b.label)}</button>`).join('')}</footer>` : ''}
  </div>`
  root.appendChild(wrap)
  const prev = document.activeElement
  const close = () => { document.removeEventListener('keydown', onKey); wrap.remove(); prev && prev.focus && prev.focus() }
  const onKey = (e) => { if (e.key === 'Escape') close() }
  document.addEventListener('keydown', onKey)
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close() })
  wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close))
  wrap.querySelectorAll('[data-btn]').forEach((b) => b.addEventListener('click', () => buttons[b.dataset.btn].onClick?.(close, wrap)))
  onMount && onMount(wrap, close)
  const f = wrap.querySelector('input,textarea,select,button.primary') || wrap.querySelector('.modal')
  f && f.focus && f.focus()
  return { close, el: wrap }
}

/* ---------- catalogue ---------- */
PF.models = {
  gemini: [
    { id: 'gemini-3-pro-image-preview', name: 'Gemini 3 Pro Image', price: 14 },
    { id: 'gemini-nano-banana-3', name: 'Nano Banana 3', price: 10 },
    { id: 'gemini-3.1-flash-image', name: 'Gemini 3.1 Flash Image', price: 8 },
    { id: 'gemini-2.5-flash-image', name: 'Gemini 2.5 Flash Image', price: 6 },
  ],
  openai: [
    { id: 'gpt-image-2', name: 'GPT Image 2', price: 18 },
    { id: 'gpt-image-1.5', name: 'GPT Image 1.5', price: 14 },
    { id: 'gpt-image-1', name: 'GPT Image 1', price: 10 },
  ],
}
PF.familyName = { gemini: 'Google Gemini', openai: 'OpenAI GPT Image' }
PF.protocol = { gemini: 'Google /v1beta · generateContent', openai: 'OpenAI /v1/images' }
PF.modelName = (id) => { for (const f of Object.values(PF.models)) { const m = f.find((x) => x.id === id); if (m) return m.name } return id }
PF.ASPECTS = ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16']
PF.OPENAI_SIZES = [['auto', '自动'], ['1024x1024', '1024 × 1024'], ['1536x1024', '1536 × 1024 横版'], ['1024x1536', '1024 × 1536 竖版']]

/* ---------- state ---------- */
PF.channels = [
  { id: 'ch_g', name: '我的 Google AI Studio', kind: 'Google 官方 Key', base: 'https://generativelanguage.googleapis.com', key: 'AIza••••••••9f2a', families: ['gemini'], custom: [], latency: 218 },
  { id: 'ch_r', name: '公司 New API 中转', kind: 'New API 中转站', base: 'https://api.newapi.example.com', key: 'sk-••••••••41bd', families: ['gemini', 'openai'], custom: ['studio-flora-v2'], latency: 342 },
]
PF.state = {
  credits: 1280,
  theme: localStorage.getItem('pf-theme') || 'dark', palette: localStorage.getItem('pf-palette') || 'graphite',
  cur: 'pf_c71d90',
  tool: 'create', // create | refine | mask
  family: 'gemini', model: 'gemini-3-pro-image-preview',
  aspect: '3:2', imageSize: '2K',
  size: '1536x1024', quality: 'high', background: 'auto', format: 'png', compression: 80,
  count: 1, refs: [],
  prompts: { create: 'A quiet reading room inside a glass conservatory in the clouds, brass shelving, soft morning haze, architectural photography', refine: '', mask: '' },
  channel: 'system', ownId: 'ch_g',
  busy: false, brush: 40, maskTool: 'brush',
  lib: { q: '', source: 'all', model: 'all', fav: false, open: null },
  settingsTab: 'channels',
}

PF.assets = [
  { id: 'pf_022de8', root: 'pf_022de8', title: '玻璃温室', op: 'create', source: 'web', model: 'gemini-3-pro-image-preview', family: 'gemini', img: IMG(4), ratio: '1/1', fx: '', fav: false, created: mins(1560), channel: 'system', cost: 14, params: '1:1 · 2K',
    prompt: 'An isometric Victorian glass greenhouse with brass framing, bioluminescent ferns and monstera glowing softly inside, muted taupe backdrop, miniature diorama, soft studio light' },
  { id: 'pf_0e5a3c', root: 'pf_022de8', parent: 'pf_022de8', title: '玻璃温室', op: 'refine', source: 'web', model: 'gemini-3-pro-image-preview', family: 'gemini', img: IMG(4), ratio: '1/1', fx: 'saturate(1.25) brightness(1.06)', fav: false, created: mins(1490), channel: 'system', cost: 14, params: '1:1 · 2K',
    prompt: '让室内的荧光更亮一点，空气里加一些飘浮的光点' },
  { id: 'pf_c71d90', root: 'pf_022de8', parent: 'pf_0e5a3c', title: '玻璃温室', op: 'refine', source: 'mcp', agent: 'WorkBuddy', model: 'gpt-image-2', family: 'openai', img: IMG(4), ratio: '1/1', fx: 'hue-rotate(-14deg) saturate(1.1) brightness(.9)', fav: false, created: mins(38), channel: 'system', cost: 18, params: '1024×1024 · high',
    prompt: '把玻璃屋顶改成雨后潮湿的样子，整体色调偏冷一点' },
  { id: 'pf_8f20a1', root: 'pf_8f20a1', title: '庭院住宅 · 蓝调时刻', op: 'create', source: 'web', model: 'gemini-3-pro-image-preview', family: 'gemini', img: IMG(1), ratio: '4/3', fx: '', fav: true, created: mins(2900), channel: 'system', cost: 14, params: '4:3 · 4K',
    prompt: 'A modern board-formed concrete and cedar courtyard house at blue hour, reflecting pool, Japanese maple, warm interior glow, architectural photography' },
  { id: 'pf_31ac09', root: 'pf_31ac09', title: '琥珀香水', op: 'create', source: 'mcp', agent: 'WorkBuddy', model: 'gpt-image-2', family: 'openai', img: IMG(2), ratio: '4/5', fx: '', fav: false, created: mins(300), channel: 'system', cost: 18, params: '1024×1536 · high',
    prompt: "Product photo of a frosted amber perfume bottle with a brushed brass cap on travertine blocks, dappled sunlight, label reads 'AMBRE'" },
  { id: 'pf_72be11', root: 'pf_72be11', title: '太空猫手办', op: 'create', source: 'web', model: 'gemini-nano-banana-3', family: 'gemini', img: IMG(3), ratio: '4/5', fx: '', fav: true, created: mins(1700), channel: 'own', cost: 0, params: '4:5 · 2K',
    prompt: 'A glossy white vinyl designer toy of a cat astronaut holding a glowing crystal banana, seamless soft studio backdrop' },
  { id: 'pf_ae4107', root: 'pf_ae4107', title: '薄荷跑鞋', op: 'create', source: 'mcp', agent: 'WorkBuddy', model: 'gpt-image-2', family: 'openai', img: IMG(5), ratio: '3/2', fx: '', fav: false, created: mins(4300), channel: 'system', cost: 18, params: '1536×1024 · high',
    prompt: 'Hero shot of a mint translucent running shoe floating in dark space with luminous wind trails, commercial product render' },
]
PF.asset = (id) => PF.assets.find((a) => a.id === id)
PF.versionsOf = (a) => PF.assets.filter((x) => x.root === a.root).sort((x, y) => x.created - y.created)
PF.opName = { create: '新建', refine: '对话微调', mask: '局部重绘' }
PF.srcLabel = (a) => (a.source === 'mcp' ? 'MCP · ' + (a.agent || 'Agent') : 'Web 工作台')
PF.daysLeft = (a) => (a.fav ? null : Math.max(1, 30 - Math.floor((Date.now() - a.created) / 86400000)))

PF.ledger = [
  { t: mins(38), label: '玻璃温室 · 微调', model: 'gpt-image-2', via: 'mcp', ch: 'system', delta: -18 },
  { t: mins(300), label: '琥珀香水', model: 'gpt-image-2', via: 'mcp', ch: 'system', delta: -18 },
  { t: mins(1490), label: '玻璃温室 · 微调', model: 'gemini-3-pro-image-preview', via: 'web', ch: 'system', delta: -14 },
  { t: mins(1560), label: '玻璃温室', model: 'gemini-3-pro-image-preview', via: 'web', ch: 'system', delta: -14 },
  { t: mins(1700), label: '太空猫手办', model: 'gemini-nano-banana-3', via: 'web', ch: 'own', delta: 0 },
  { t: mins(2900), label: '庭院住宅 · 蓝调时刻', model: 'gemini-3-pro-image-preview', via: 'web', ch: 'system', delta: -14 },
  { t: mins(4200), label: '充值 · 灵感常备', model: '', via: 'web', ch: 'topup', delta: 1500 },
]
PF.tokens = [
  { id: 't1', name: 'WorkBuddy · MacBook', prefix: 'img_pat_8Q2N', created: '12-02', expires: '2027-03-02', last: '38 分钟前' },
  { id: 't2', name: 'Cursor 工作机', prefix: 'img_pat_c1xK', created: '11-18', expires: '永不过期', last: '6 天前' },
]
