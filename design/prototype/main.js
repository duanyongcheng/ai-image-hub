/* Shell, router, theme, global action dispatch */
;(() => {
  const S = PF.state
  const { $, $$, icon } = PF
  let current = null

  PF.route = () => current
  PF.go = (path) => { location.hash = '#/' + path }
  PF.setTitle = (t, crumb) => { $('#tb-title').textContent = t; $('#tb-crumb').textContent = crumb ? '/  ' + crumb : '' }
  PF.updateCredits = () => { const el = $('#credits'); if (el) el.textContent = PF.fmt(S.credits); document.dispatchEvent(new Event('pf-credits')); PF.refreshSettings && PF.refreshSettings() }

  const applyTheme = () => { document.documentElement.dataset.theme = S.theme; localStorage.setItem('pf-theme', S.theme); const b = $('#theme-btn'); if (b) b.innerHTML = icon(S.theme === 'dark' ? 'sun' : 'moon', 19); if (b) b.setAttribute('aria-label', S.theme === 'dark' ? '切换到浅色' : '切换到深色') }
  PF.actions.theme = () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); renderPop() }

  /* ---------- palettes ---------- */
  const PALS = [
    { id: 'graphite', name: '石墨', desc: '中性灰 + 反白按钮（原方案）', dark: ['#121315', '#191a1d', '#353538', '#f1f1f3'], light: ['#e9e9ec', '#f6f6f7', '#c9c9cc', '#17181a'] },
    { id: 'vermilion', name: '朱砂', desc: '墨黑底 + 印章红，偏东方', dark: ['#141210', '#1b1816', '#38332e', '#e24a2e'], light: ['#ebe5d9', '#f6f2ea', '#d3cbbb', '#c8381f'] },
    { id: 'safelight', name: '暗房', desc: '暖黑 + 安全灯琥珀', dark: ['#120e0b', '#1a1410', '#3a2f26', '#ffa23a'], light: ['#ece4da', '#f7f1e9', '#d5c8b6', '#c76a00'] },
    { id: 'mint', name: '薄荷', desc: '深青灰 + 薄荷绿，清爽', dark: ['#0c1314', '#121b1c', '#2c3a3c', '#5ee0c0'], light: ['#e4eeed', '#f1f7f6', '#c5d6d4', '#0f8f78'] },
    { id: 'glacier', name: '冰川', desc: '蓝灰 + 天空蓝，冷静专业', dark: ['#0e131b', '#141a24', '#2e3644', '#5aa2ff'], light: ['#e6ecf4', '#f3f6fb', '#c8d2e0', '#1f6feb'] },
    { id: 'dusk', name: '暮光', desc: '深紫 + 淡紫，柔和', dark: ['#12101c', '#181525', '#332e48', '#b69cff'], light: ['#ece8f4', '#f6f3fb', '#d0c9e0', '#6a49e0'] },
  ]
  const applyPalette = () => { document.documentElement.dataset.palette = S.palette; localStorage.setItem('pf-palette', S.palette) }
  let pop
  function renderPop() {
    if (!pop) return
    pop.innerHTML = `<h2>配色</h2><div class="seg" role="group" aria-label="明暗"><button data-act="pal-theme" data-v="dark" aria-pressed="${S.theme === 'dark'}">${icon('moon', 15)}深色</button><button data-act="pal-theme" data-v="light" aria-pressed="${S.theme === 'light'}">${icon('sun', 15)}浅色</button></div>
      ${PALS.map((p) => `<button class="pal-row" data-act="pal-pick" data-v="${p.id}" aria-pressed="${S.palette === p.id}"><span class="sw">${p[S.theme].map((c) => `<i style="background:${c}"></i>`).join('')}</span><span><b>${p.name}</b><small>${p.desc}</small></span></button>`).join('')}`
  }
  const closePop = () => { if (pop) pop.hidden = true; const b = $('#pal-btn'); b && b.setAttribute('aria-expanded', 'false') }
  PF.actions.palette = () => {
    if (!pop) { pop = document.createElement('div'); pop.className = 'pal-pop'; pop.id = 'pal-pop'; pop.hidden = true; document.body.appendChild(pop) }
    pop.hidden = !pop.hidden; renderPop(); $('#pal-btn').setAttribute('aria-expanded', String(!pop.hidden))
  }
  PF.actions['pal-pick'] = (el) => { S.palette = el.dataset.v; applyPalette(); renderPop() }
  PF.actions['pal-theme'] = (el) => { S.theme = el.dataset.v; applyTheme(); renderPop() }
  document.addEventListener('click', (e) => { if (pop && !pop.hidden && !e.target.closest('#pal-pop') && !e.target.closest('#pal-btn')) closePop() })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop && !pop.hidden) closePop() })

  const NAV = [['studio', 'sparkles', '工作台'], ['library', 'grid', '资产库'], ['settings', 'sliders', '设置']]
  function shell() {
    $('#root').innerHTML = `<div class="app">
      <nav class="rail" aria-label="主导航">
        <svg class="logo" viewBox="0 0 32 32" role="img" aria-label="PrismForge"><rect width="32" height="32" rx="8" fill="#808080"/><path d="M0 32L32 0V24a8 8 0 0 1-8 8z" fill="#17181a"/><circle cx="16" cy="16" r="5" fill="#f0f0f0"/></svg>
        ${NAV.map(([k, ic, l]) => `<a class="rail-link" href="#/${k}" data-nav="${k}">${icon(ic, 21)}<span>${l}</span></a>`).join('')}
        <div class="rail-foot"><button class="icon-btn" id="pal-btn" data-act="palette" aria-label="配色" aria-expanded="false" title="配色">${icon('palette', 19)}</button><button class="icon-btn" id="theme-btn" data-act="theme"></button><div class="avatar" title="林深">林</div></div>
      </nav>
      <div class="main"><header class="topbar"><h1 id="tb-title"></h1><span class="crumb" id="tb-crumb"></span><span class="sp"></span>
        <button class="pill" data-act="recharge" aria-label="积分余额，点击充值">${icon('bolt', 16)}<span id="credits">${PF.fmt(S.credits)}</span><span class="hint" style="font-weight:400">积分</span></button></header>
        <main class="view" id="view"></main></div></div>`
    applyTheme()
  }

  function parse() {
    const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?')
    const [name, sub] = path.split('/')
    return { name: PF.views[name] ? name : 'studio', params: { ...Object.fromEntries(new URLSearchParams(qs)), sub } }
  }
  function route() {
    const { name, params } = parse()
    if (current && PF.views[current].unmount) PF.views[current].unmount()
    current = name
    $$('.rail-link').forEach((a) => a.setAttribute('aria-current', a.dataset.nav === name ? 'page' : 'false'))
    const el = $('#view'); el.innerHTML = ''
    PF.views[name].mount(el, params)
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return
    const fn = PF.actions[el.dataset.act]; if (!fn) return
    if (el.tagName === 'A') e.preventDefault()
    fn(el, e)
  })
  window.addEventListener('hashchange', route)
  shell(); route()
})()
