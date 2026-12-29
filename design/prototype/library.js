/* Library: masonry of every asset (Web + MCP), side filters, detail drawer */
;(() => {
  const S = PF.state, L = S.lib
  const { $, $$, esc, icon } = PF
  let view

  const filtered = () => PF.assets
    .filter((a) => (L.source === 'all' || a.source === L.source) && (L.model === 'all' || a.model === L.model) && (!L.fav || a.fav) && (a.title + a.prompt + a.id).toLowerCase().includes(L.q.toLowerCase()))
    .sort((a, b) => b.created - a.created)
  const count = (fn) => PF.assets.filter(fn).length
  const FILTER_BTN = (k, v, label, n) => `<button class="f-btn" data-act="lib-filter" data-k="${k}" data-v="${v}" aria-pressed="${L[k] === v}"><span>${label}</span><small>${n}</small></button>`

  function render(only) {
    const list = filtered(), models = [...new Set(PF.assets.map((a) => a.model))]
    if (only !== 'main') $('#lib-filters').innerHTML = `<label class="field"><span class="sr">搜索</span><div class="search">${icon('search', 16)}<input class="input" id="lib-q" value="${esc(L.q)}" placeholder="搜索标题、提示词、ID" /></div></label>
      <div class="f-group"><span class="lbl">来源</span>${FILTER_BTN('source', 'all', '全部', PF.assets.length)}${FILTER_BTN('source', 'web', 'Web 工作台', count((a) => a.source === 'web'))}${FILTER_BTN('source', 'mcp', 'MCP · WorkBuddy', count((a) => a.source === 'mcp'))}</div>
      <div class="f-group"><span class="lbl">模型</span>${FILTER_BTN('model', 'all', '全部模型', PF.assets.length)}${models.map((m) => FILTER_BTN('model', m, esc(PF.modelName(m)), count((a) => a.model === m))).join('')}</div>
      <label class="switch"><input type="checkbox" data-act="lib-fav" ${L.fav ? 'checked' : ''} /><i></i>只看收藏</label>
      <p class="hint">未收藏的作品保留 30 天后自动清理，收藏后永久保留。</p>`
    const cards = list.map((a) => {
      const vs = PF.versionsOf(a), v = vs.indexOf(a) + 1
      return `<article class="card" style="--ar:${a.ratio}"><button class="card-open" data-act="lib-open" data-id="${a.id}" aria-label="查看 ${esc(a.title)}"><img src="${a.img}" alt="${esc(a.title)}" loading="lazy" style="filter:${a.fx}" /></button>
        ${a.fav ? `<span class="fav-flag" aria-label="已收藏">${icon('heart', 15)}</span>` : ''}
        <div class="ov"><div class="ov-top"><b>${esc(a.title)}${vs.length > 1 ? ` <span class="ver">v${v}</span>` : ''}</b><span>${a.source === 'mcp' ? '<i class="dot agent"></i> ' : ''}${esc(PF.srcLabel(a))} · ${PF.ago(a.created)}</span></div>
        <div class="ov-actions"><button class="icon-btn" data-act="copy" data-text="${a.id}" aria-label="复制 asset_id" title="复制 asset_id">${icon('copy', 16)}</button><button class="icon-btn fav" data-act="lib-fav1" data-id="${a.id}" aria-pressed="${a.fav}" aria-label="收藏" title="收藏">${icon('heart', 16)}</button><button class="icon-btn" data-act="lib-edit" data-tool="refine" data-id="${a.id}" aria-label="对话微调" title="对话微调">${icon('wand', 16)}</button><button class="icon-btn" data-act="lib-edit" data-tool="mask" data-id="${a.id}" aria-label="局部重绘" title="局部重绘">${icon('brush', 16)}</button></div></div></article>`
    }).join('')
    $('#lib-main').innerHTML = `<div class="lib-head"><h2>${list.length} 件作品</h2><button class="btn primary" data-act="lib-new">${icon('plus', 16)}新建作品</button></div>
      ${list.length ? `<div class="masonry">${cards}</div>` : `<div class="empty"><p>没有符合条件的作品</p><button class="btn ghost" data-act="lib-reset">清除筛选</button></div>`}`
    drawer()
  }

  function drawer() {
    const box = $('#drawer'), a = L.open && PF.asset(L.open)
    if (!a) { box.innerHTML = ''; return }
    const vs = PF.versionsOf(a), dl = PF.daysLeft(a)
    box.innerHTML = `<div class="scrim" data-act="lib-close"></div><aside class="drawer" role="dialog" aria-label="作品详情"><header><h2>${esc(a.title)}</h2><button class="icon-btn" data-act="lib-close" aria-label="关闭">${icon('x', 18)}</button></header>
      <div class="drawer-body"><img class="d-img" src="${a.img}" alt="${esc(a.title)}" style="filter:${a.fx};aspect-ratio:${a.ratio}" />
        ${vs.length > 1 ? `<div class="sec"><span class="lbl">版本</span><div class="d-vers">${vs.map((v, i) => `<button data-act="lib-open" data-id="${v.id}" aria-current="${v.id === a.id}" aria-label="v${i + 1}"><img src="${v.img}" alt="" style="filter:${v.fx}" /><small>v${i + 1}</small></button>`).join('')}</div></div>` : ''}
        <div class="sec"><div class="sec-head"><span class="lbl">${a.op === 'create' ? '提示词' : '本次修改'}</span><button class="icon-btn" data-act="copy" data-text="${esc(a.prompt)}" aria-label="复制提示词">${icon('copy', 16)}</button></div><p class="d-prompt">${esc(a.prompt)}</p></div>
        <dl class="kv"><dt>asset_id</dt><dd><button class="mono link" data-act="copy" data-text="${a.id}">${a.id}</button></dd><dt>来源</dt><dd><span class="badge ${a.source === 'mcp' ? 'agent' : ''}">${esc(PF.srcLabel(a))}</span></dd><dt>模型</dt><dd>${esc(PF.modelName(a.model))}</dd><dt>参数</dt><dd>${esc(a.params)}</dd>
          <dt>渠道</dt><dd>${a.channel === 'own' ? '<span class="badge own">自有 Key · 0 积分</span>' : `<span class="badge credit">系统渠道 · ${a.cost} 积分</span>`}</dd><dt>保留</dt><dd>${dl === null ? '已收藏，不会被清理' : `${dl} 天后自动清理`}</dd></dl></div>
      <footer><button class="btn primary" data-act="lib-edit" data-tool="refine" data-id="${a.id}">${icon('wand', 16)}在工作台继续修改</button><button class="btn ghost" data-act="lib-edit" data-tool="mask" data-id="${a.id}">${icon('brush', 16)}局部重绘</button><button class="btn ghost" data-act="lib-reuse" data-id="${a.id}">复用参数</button>
        <button class="icon-btn fav" data-act="lib-fav1" data-id="${a.id}" aria-pressed="${a.fav}" aria-label="收藏">${icon('heart', 18)}</button></footer></aside>`
    requestAnimationFrame(() => $('.drawer', box)?.classList.add('open'))
    $('.drawer .icon-btn', box)?.focus()
  }

  const A = PF.actions
  A['lib-filter'] = (el) => { L[el.dataset.k] = el.dataset.v; render() }
  A['lib-fav'] = (el) => { L.fav = el.checked; render() }
  A['lib-fav1'] = (el) => { const a = PF.asset(el.dataset.id); a.fav = !a.fav; PF.toast(a.fav ? '已收藏，不会被自动清理' : '已取消收藏'); render() }
  A['lib-open'] = (el) => { L.open = el.dataset.id; drawer() }
  A['lib-close'] = () => { L.open = null; drawer() }
  A['lib-edit'] = (el) => { L.open = null; PF.go(`studio?asset=${el.dataset.id}&tool=${el.dataset.tool}`) }
  A['lib-new'] = () => { S.tool = 'create'; PF.go('studio') }
  A['lib-reset'] = () => { Object.assign(L, { q: '', source: 'all', model: 'all', fav: false }); render() }
  A['lib-reuse'] = (el) => { const a = PF.asset(el.dataset.id); S.family = a.family; S.model = a.model; S.prompts.create = a.prompt; S.tool = 'create'; L.open = null; PF.toast('已把提示词和模型带回新建'); PF.go('studio?asset=' + a.id + '&tool=create') }

  const onInput = (e) => { if (e.target.id === 'lib-q') { L.q = e.target.value; render('main') } }
  const onKey = (e) => { if (e.key === 'Escape' && L.open) A['lib-close']() }
  PF.views.library = {
    mount(v, params = {}) {
      view = v; PF.setTitle('资产库', 'Web 工作台与 MCP 的全部作品')
      if (params.open && PF.asset(params.open)) L.open = params.open
      v.innerHTML = `<div class="lib"><aside class="lib-filters" id="lib-filters" aria-label="筛选"></aside><section class="lib-main" id="lib-main"></section><div id="drawer"></div></div>`
      v.addEventListener('input', onInput); document.addEventListener('keydown', onKey); render()
    },
    unmount() { view && view.removeEventListener('input', onInput); document.removeEventListener('keydown', onKey) },
  }
})()
