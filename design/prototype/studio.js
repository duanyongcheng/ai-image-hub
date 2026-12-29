/* Studio: create / refine / mask on one canvas, with a version timeline */
;(() => {
  const S = PF.state
  const { $, $$, esc, icon } = PF
  const cur = () => PF.asset(S.cur)
  const FX = ['saturate(1.3) contrast(1.05)', 'hue-rotate(18deg) saturate(1.1)', 'sepia(.3) saturate(1.2) brightness(1.05)', 'hue-rotate(-30deg) brightness(.95)', 'contrast(1.12) saturate(.9)']
  const MASK_RGB = 'rgb(255,92,72)'
  let root, ro, compare = false, promptOpen = false, fresh = new Set(), maskCv = null, undo = [], hasMask = false

  /* ---------- pricing & availability ---------- */
  const allModels = () => [...PF.models.gemini, ...PF.models.openai]
  const ownCh = () => PF.channels.find((c) => c.id === S.ownId)
  const compatOwn = () => PF.channels.filter((c) => c.families.includes(S.family))
  const modelOptions = () => {
    const base = PF.models[S.family].map((m) => ({ id: m.id, name: m.name + (S.channel === 'system' ? ` · ${m.price} 积分` : '') }))
    if (S.channel === 'own' && ownCh()) ownCh().custom.forEach((c) => base.push({ id: c, name: c + '（自定义）' }))
    return base
  }
  const unit = () => {
    if (S.channel === 'own') return 0
    const m = allModels().find((x) => x.id === S.model)
    let p = m ? m.price : 0
    if (S.family === 'gemini' && S.imageSize === '4K') p *= 1.5
    if (S.family === 'openai') p *= { low: 0.5, medium: 0.75, high: 1 }[S.quality]
    return Math.ceil(p)
  }
  const count = () => (S.tool === 'create' ? S.count : 1)
  const price = () => unit() * count()
  function fixSelection() {
    if (S.channel === 'own') {
      if (!compatOwn().length) { S.channel = 'system' } else if (!compatOwn().find((c) => c.id === S.ownId)) S.ownId = compatOwn()[0].id
    }
    if (!modelOptions().find((m) => m.id === S.model)) S.model = modelOptions()[0].id
  }

  /* ---------- controls ---------- */
  const setBtns = (k, opts, v, extra = '') => `<div class="seg ${extra}" role="group">${opts.map(([val, label]) => `<button data-act="set" data-k="${k}" data-v="${val}" aria-pressed="${String(v) === String(val)}">${label}</button>`).join('')}</div>`
  const aspectBtn = (r) => {
    const [a, b] = r.split(':').map(Number), m = 24
    const w = a >= b ? m : (m * a) / b, h = a >= b ? (m * b) / a : m
    return `<button data-act="set" data-k="aspect" data-v="${r}" aria-pressed="${S.aspect === r}" aria-label="比例 ${r}"><i style="width:${w}px;height:${h}px"></i>${r}</button>`
  }
  function renderControls() {
    fixSelection()
    const box = $('#controls'), keep = $('.controls-scroll', box)?.scrollTop || 0
    const t = S.tool, a = cur(), gem = S.family === 'gemini'
    const versions = PF.versionsOf(a)
    const tools = [['create', 'sparkles', '新建'], ['refine', 'wand', '对话微调'], ['mask', 'brush', '局部重绘']]
    const toolSeg = `<div class="seg" role="group" aria-label="创作方式">${tools.map(([k, ic, l]) => `<button data-act="tool" data-v="${k}" aria-pressed="${t === k}">${icon(ic, 15)}${l}</button>`).join('')}</div>`
    let prompt = ''
    if (t === 'create') {
      const lim = gem ? 8 : 16
      prompt = `<div class="sec"><label class="lbl" for="prompt">描述画面</label><textarea id="prompt" class="textarea" data-bind="prompt" placeholder="主体、光线、构图、材质……">${esc(S.prompts.create)}</textarea></div>
      <div class="sec"><div class="sec-head"><span class="lbl">${gem ? '多图融合参考' : '参考图'}</span><span class="hint">${S.refs.length} / ${lim}</span></div>
      <div class="refs">${S.refs.map((id) => `<div class="ref"><img src="${PF.asset(id).img}" alt="${esc(PF.asset(id).title)}" /><button data-act="ref-del" data-id="${id}" aria-label="移除参考图">${icon('x', 12)}</button></div>`).join('')}${S.refs.length < lim ? `<button class="ref-add" data-act="ref-add" aria-label="添加参考图">${icon('plus', 18)}</button>` : ''}</div>
      ${S.refs.length ? `<p class="hint">${gem ? '参考图会一并作为输入交给 Gemini 融合。' : '带参考图时走 /v1/images/edits。'}</p>` : ''}</div>`
    } else {
      const thread = versions.filter((v) => v.op !== 'create').slice(-3).map((v) => `<div class="msg"><b>v${versions.indexOf(v) + 1}</b>${esc(v.prompt)}</div>`).join('')
      prompt = `<div class="sec"><span class="lbl">基于当前版本</span><div class="base-chip"><img src="${a.img}" alt="" style="filter:${a.fx}" /><div><b>v${versions.indexOf(a) + 1} · ${esc(a.title)}</b><small class="mono">${a.id}</small></div></div></div>
      ${t === 'refine' && thread ? `<div class="sec"><span class="lbl">之前的修改</span><div class="thread">${thread}</div></div>` : ''}
      ${t === 'mask' ? `<div class="note">${icon('brush', 16)}<span>在画布上涂抹要修改的区域，再描述它应该变成什么。</span></div>` : ''}
      <div class="sec"><label class="lbl" for="prompt">${t === 'refine' ? '下一步想怎么改' : '涂抹的区域要变成什么'}</label><textarea id="prompt" class="textarea" data-bind="prompt" placeholder="${t === 'refine' ? '例如：把天空换成黄昏，保留建筑不变' : '例如：换成一株开花的海棠'}">${esc(S.prompts[t])}</textarea></div>`
    }
    const endpoint = gem ? 'Google /v1beta · generateContent' : t === 'create' && !S.refs.length ? 'OpenAI /v1/images/generations' : 'OpenAI /v1/images/edits'
    let params = ''
    if (t === 'create') {
      params = gem
        ? `<div class="field full"><span>画面比例</span><div class="aspects">${PF.ASPECTS.map(aspectBtn).join('')}</div></div><div class="field full"><span>清晰度</span>${setBtns('imageSize', [['1K', '1K'], ['2K', '2K'], ['4K', '4K']], S.imageSize)}</div>`
        : `<label class="field full"><span>尺寸</span><select class="select" data-bind="size">${PF.OPENAI_SIZES.map(([v, l]) => `<option value="${v}" ${S.size === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
           <label class="field"><span>质量</span><select class="select" data-bind="quality">${['low', 'medium', 'high'].map((v) => `<option ${S.quality === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
           <label class="field"><span>输出格式</span><select class="select" data-bind="format">${['png', 'webp', 'jpeg'].map((v) => `<option ${S.format === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
           <label class="field full"><span>背景</span><select class="select" data-bind="background"><option value="auto" ${S.background === 'auto' ? 'selected' : ''}>自动</option><option value="opaque" ${S.background === 'opaque' ? 'selected' : ''}>不透明</option><option value="transparent" ${S.background === 'transparent' ? 'selected' : ''} ${S.format === 'jpeg' ? 'disabled' : ''}>透明${S.format === 'jpeg' ? '（需 PNG / WebP）' : ''}</option></select></label>
           ${S.format !== 'png' ? `<div class="field full"><span>压缩质量 <b id="comp-val">${S.compression}%</b></span><input type="range" min="0" max="100" value="${S.compression}" data-bind="compression" aria-label="压缩质量" /></div>` : ''}`
      params += `<div class="field full"><span>生成张数</span>${setBtns('count', [[1, '1 张'], [2, '2 张'], [4, '4 张']], S.count)}</div>`
    } else {
      params = `<p class="hint full">沿用当前版本的比例与清晰度：${esc(a.params)}</p>`
      if (t === 'mask' && gem) params += `<div class="note full">${icon('info', 16)}<span>Gemini 不支持像素级蒙版：涂抹区域只作为位置提示，边缘可能略有变化。需要精确限定范围，请切换到 GPT Image。</span></div>`
    }
    const model = `<div class="sec"><span class="lbl">模型</span>${setBtns('family', [['gemini', 'Gemini'], ['openai', 'GPT Image']], S.family)}
      <select class="select" data-bind="model" aria-label="模型">${modelOptions().map((m) => `<option value="${m.id}" ${S.model === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <p class="hint">${endpoint}</p><div class="params">${params}</div></div>`
    const own = S.channel === 'own'
    const chanLine = !own
      ? `<span>平台代付 · 余额 <b>${PF.fmt(S.credits)}</b> 积分</span><a class="link" data-act="go-wallet">充值</a>`
      : compatOwn().length
        ? `<select class="select" style="min-height:30px;width:auto;max-width:200px" data-bind="ownId" aria-label="个人渠道">${compatOwn().map((c) => `<option value="${c.id}" ${S.ownId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><span>平台不扣积分</span>`
        : `<span>没有支持 ${PF.familyName[S.family]} 的个人渠道</span><a class="link" data-act="go-channels">去添加</a>`
    $('#controls').innerHTML = `<div class="controls-scroll">${toolSeg}${prompt}${model}</div>
      <div class="controls-foot"><div class="seg" role="group" aria-label="渠道">
        <button data-act="channel" data-v="system" aria-pressed="${!own}"><i class="dot credit"></i>系统渠道</button>
        <button data-act="channel" data-v="own" aria-pressed="${own}"><i class="dot own"></i>我的 Key</button></div>
        <div class="chan-line">${chanLine}</div>
        <button class="cta" id="cta" data-act="generate"></button><p class="hint" id="cta-hint" style="min-height:20px"></p></div>`
    $('.controls-scroll', $('#controls')).scrollTop = keep
    updateCta()
  }
  function updateCta() {
    const cta = $('#cta'); if (!cta) return
    const p = price(), own = S.channel === 'own', short = !own && p > S.credits
    const empty = !S.prompts[S.tool].trim() && S.tool !== 'create' ? true : S.tool === 'create' && !S.prompts.create.trim()
    let why = ''
    if (S.busy) why = ''
    else if (empty) why = S.tool === 'create' ? '先写一句画面描述' : '先写下你想要的修改'
    else if (S.tool === 'mask' && !hasMask) why = '先在画布上涂抹要修改的区域'
    else if (short) why = '积分不足 · 充值，或切换到「我的 Key」'
    cta.disabled = S.busy || !!why
    const label = S.busy ? '正在显影…' : { create: '开始创作', refine: '应用修改', mask: '重绘选中区域' }[S.tool]
    const chip = own ? `<span class="cost own">${icon('key', 15)}0 积分 · 自有 Key</span>` : `<span class="cost ${short ? 'bad' : 'credit'}">${icon('bolt', 15)}${short ? '积分不足' : '−' + p + ' 积分'}</span>`
    cta.innerHTML = `<span>${label}</span>${chip}`
    $('#cta-hint').textContent = why
  }

  /* ---------- stage ---------- */
  const mask = () => S.tool === 'mask'
  function renderStage(opts = {}) {
    const a = cur(), vs = PF.versionsOf(a), n = vs.indexOf(a), prev = vs[n - 1]
    if (compare && !prev) compare = false
    const shown = compare && prev ? prev : a
    PF.setTitle('工作台', a.title)
    $('#stagecol').innerHTML = `<div class="stage-bar"><span class="title">${esc(a.title)}</span><span class="badge">v${n + 1}</span><span class="sp"></span>
        ${prev ? `<button class="icon-btn" data-act="compare" aria-pressed="${compare}" title="对比上一版" aria-label="对比上一版">${icon('compare', 18)}</button>` : ''}
        <button class="icon-btn fav" data-act="fav" data-id="${a.id}" aria-pressed="${a.fav}" title="收藏（防清理）" aria-label="收藏">${icon('heart', 18)}</button>
        <button class="icon-btn" data-act="download" data-id="${a.id}" title="下载原图" aria-label="下载原图">${icon('download', 18)}</button></div>
      <div class="stage" id="stage"><div class="frame ${opts.reveal ? 'reveal' : ''}" id="frame"><img src="${shown.img}" alt="${esc(a.title)}" style="filter:${shown.fx}" />${mask() && !compare ? '<canvas id="mask" aria-label="蒙版画布"></canvas>' : ''}</div>
        ${compare ? `<span class="badge" style="position:absolute;top:12px;left:28px">正在看 v${n} · 上一版</span>` : ''}
        ${mask() ? `<div class="mask-bar" role="toolbar" aria-label="蒙版工具"><button class="icon-btn" data-act="mtool" data-v="brush" aria-pressed="${S.maskTool === 'brush'}" aria-label="画笔">${icon('brush', 18)}</button><button class="icon-btn" data-act="mtool" data-v="eraser" aria-pressed="${S.maskTool === 'eraser'}" aria-label="橡皮">${icon('eraser', 18)}</button><input type="range" min="8" max="120" value="${S.brush}" data-bind="brush" aria-label="笔刷大小" /><span class="sep"></span><button class="icon-btn" data-act="mundo" aria-label="撤销">${icon('undo', 18)}</button><button class="icon-btn" data-act="minvert" aria-label="反选蒙版">${icon('invert', 18)}</button><button class="icon-btn" data-act="mclear" aria-label="清空蒙版">${icon('trash', 18)}</button></div>` : ''}</div>
      <div class="stage-foot"><span>v${n + 1} · ${PF.opName[a.op]} · ${esc(PF.srcLabel(a))}</span><span class="sp"></span><span>${esc(PF.modelName(a.model))} · ${esc(a.params)}</span><span class="mono">${a.id}</span></div>`
    fitFrame(); setupMask()
  }
  function fitFrame() {
    const st = $('#stage'), fr = $('#frame'); if (!st || !fr) return
    const ar = PF.ratioNum(cur().ratio), w = st.clientWidth - 48, h = st.clientHeight - 16 - (mask() ? 56 : 0)
    const fw = Math.max(40, Math.min(w, h * ar))
    fr.style.width = fw + 'px'; fr.style.height = fw / ar + 'px'
  }
  function setupMask() {
    maskCv = $('#mask'); undo = []; hasMask = false
    if (!maskCv) return
    const ar = PF.ratioNum(cur().ratio)
    maskCv.width = 1000; maskCv.height = Math.round(1000 / ar); maskCv.style.opacity = '.55'
    const ctx = maskCv.getContext('2d'); let down = false, last = null
    const pt = (e) => { const r = maskCv.getBoundingClientRect(), k = maskCv.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k, k] }
    const stroke = (x, y, k) => {
      ctx.globalCompositeOperation = S.maskTool === 'eraser' ? 'destination-out' : 'source-over'
      ctx.strokeStyle = ctx.fillStyle = MASK_RGB; ctx.lineWidth = S.brush * k; ctx.lineCap = ctx.lineJoin = 'round'
      ctx.beginPath(); ctx.moveTo(...(last || [x, y])); ctx.lineTo(x, y); ctx.stroke(); last = [x, y]
    }
    maskCv.addEventListener('pointerdown', (e) => { maskCv.setPointerCapture(e.pointerId); down = true; undo.push(ctx.getImageData(0, 0, maskCv.width, maskCv.height)); if (undo.length > 20) undo.shift(); const [x, y, k] = pt(e); last = null; stroke(x, y, k) })
    maskCv.addEventListener('pointermove', (e) => { if (!down) return; const [x, y, k] = pt(e); stroke(x, y, k) })
    const end = () => { if (!down) return; down = false; last = null; scanMask() }
    maskCv.addEventListener('pointerup', end); maskCv.addEventListener('pointercancel', end)
  }
  function scanMask() {
    if (!maskCv) return
    const d = maskCv.getContext('2d').getImageData(0, 0, maskCv.width, maskCv.height).data
    hasMask = false
    for (let i = 3; i < d.length; i += 64) if (d[i] > 0) { hasMask = true; break }
    updateCta()
  }
  const maskOps = {
    mundo() { const c = maskCv.getContext('2d'), s = undo.pop(); if (s) { c.globalCompositeOperation = 'source-over'; c.putImageData(s, 0, 0) } scanMask() },
    mclear() { const c = maskCv.getContext('2d'); undo.push(c.getImageData(0, 0, maskCv.width, maskCv.height)); c.clearRect(0, 0, maskCv.width, maskCv.height); scanMask() },
    minvert() {
      const c = maskCv.getContext('2d'), im = c.getImageData(0, 0, maskCv.width, maskCv.height), d = im.data; undo.push(c.getImageData(0, 0, maskCv.width, maskCv.height))
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 0) d[i + 3] = 0; else { d[i] = 255; d[i + 1] = 92; d[i + 2] = 72; d[i + 3] = 255 } }
      c.putImageData(im, 0, 0); scanMask()
    },
  }

  /* ---------- inspector ---------- */
  function renderInspector() {
    const a = cur(), vs = PF.versionsOf(a), n = vs.indexOf(a)
    const items = vs.map((v, i) => ({ v, i })).reverse().map(({ v, i }) => `<button class="tl-item ${v.source === 'mcp' ? 'agent' : ''} ${fresh.has(v.id) ? 'fresh' : ''}" data-act="pick" data-id="${v.id}" aria-current="${v.id === a.id}"><img src="${v.img}" alt="" style="filter:${v.fx}" /><span><b>v${i + 1} · ${PF.opName[v.op]}</b><small>${v.source === 'mcp' ? '<i class="dot agent"></i>MCP' : 'Web'} · ${PF.ago(v.created)}</small></span></button>`).join('')
    const dl = PF.daysLeft(a)
    $('#inspector').innerHTML = `<div class="ins-sec"><div class="sec-head"><span class="lbl">版本</span><span class="hint">${vs.length} 个</span></div><div class="tl-list">${items}</div></div>
      <div class="ins-sec"><span class="lbl">当前版本 v${n + 1}</span>
        <dl class="kv"><dt>asset_id</dt><dd><button class="mono link" data-act="copy" data-text="${a.id}">${a.id}</button></dd>
        <dt>来源</dt><dd><span class="badge ${a.source === 'mcp' ? 'agent' : ''}">${esc(PF.srcLabel(a))}</span></dd>
        <dt>模型</dt><dd>${esc(PF.modelName(a.model))}</dd><dt>参数</dt><dd>${esc(a.params)}</dd>
        <dt>渠道</dt><dd>${a.channel === 'own' ? '<span class="badge own">自有 Key · 0 积分</span>' : `<span class="badge credit">系统渠道 · ${a.cost} 积分</span>`}</dd>
        <dt>保留</dt><dd>${dl === null ? '已收藏，不会被清理' : `未收藏，${dl} 天后自动清理`}</dd></dl></div>
      <div class="ins-sec"><div class="sec-head"><span class="lbl">${a.op === 'create' ? '提示词' : '本次修改'}</span><button class="icon-btn" data-act="copy" data-text="${esc(a.prompt)}" aria-label="复制提示词">${icon('copy', 16)}</button></div>
        <p class="prompt-box ${promptOpen ? 'open' : ''}">${esc(a.prompt)}</p>
        <div class="row"><button class="btn ghost sm" data-act="prompt-more">${promptOpen ? '收起' : '展开'}</button><button class="btn ghost sm" data-act="reuse">${icon('refresh', 15)}复用参数</button><button class="btn ghost sm" data-act="to-lib">${icon('grid', 15)}在资产库查看</button></div></div>`
  }

  /* ---------- generation ---------- */
  const ratioOf = () => (S.family === 'gemini' ? S.aspect.replace(':', '/') : S.size === '1024x1536' ? '2/3' : S.size === '1536x1024' ? '3/2' : '1/1')
  const paramsOf = () => (S.family === 'gemini' ? `${S.aspect} · ${S.imageSize}` : `${S.size === 'auto' ? '自动尺寸' : S.size.replace('x', '×')} · ${S.quality}`)
  async function generate() {
    if (S.busy) return
    const tool = S.tool, cost = price(), n = count(), base = cur(), text = S.prompts[tool].trim()
    if (S.channel === 'system' && cost > S.credits) return PF.toast('积分不足，请先充值或改用「我的 Key」', 'err')
    S.busy = true; updateCta()
    const fr = $('#frame'); fr.classList.add('busy')
    fr.insertAdjacentHTML('beforeend', `<div class="developing" role="status"><b>正在显影…</b><small>${esc(PF.modelName(S.model))}${n > 1 ? ` · ${n} 张` : ''}</small><div class="bar"><i></i></div></div>`)
    await PF.sleep(2400)
    const pool = [...new Set(PF.assets.map((x) => x.img))].filter((i) => i !== base.img)
    let made = []
    for (let i = 0; i < n; i++) {
      const id = PF.uid(), isNew = tool === 'create'
      made.push({ id, root: isNew ? id : base.root, parent: isNew ? undefined : base.id, title: isNew ? PF.titleOf(text) : base.title, op: tool, source: 'web',
        model: S.model, family: S.family, img: isNew ? pool[(Math.random() * pool.length) | 0] : base.img, ratio: isNew ? ratioOf() : base.ratio,
        fx: isNew ? '' : FX[(Math.random() * FX.length) | 0], fav: false, created: Date.now() + i, channel: S.channel, cost: unit(), params: isNew ? paramsOf() : base.params, prompt: text })
    }
    made.forEach((m) => { PF.assets.push(m); PF.ledger.unshift({ t: m.created, label: m.title + (m.op === 'create' ? '' : ' · ' + PF.opName[m.op]), model: m.model, via: 'web', ch: m.channel, delta: -m.cost }) })
    if (S.channel === 'system') S.credits -= cost
    PF.updateCredits(); fresh = new Set(made.map((m) => m.id)); S.cur = made[made.length - 1].id
    S.prompts[tool] = tool === 'create' ? S.prompts.create : ''; hasMask = false; S.busy = false
    renderStage({ reveal: true }); renderInspector(); renderControls()
    PF.toast(`已保存到资产库 · ${S.cur}`)
    setTimeout(() => fresh.clear(), 1500)
  }

  /* ---------- actions ---------- */
  const A = PF.actions
  A.tool = (el) => { S.tool = el.dataset.v; compare = false; renderControls(); renderStage() }
  A.set = (el) => { const k = el.dataset.k, v = el.dataset.v; S[k] = k === 'count' ? +v : v; if (k === 'family') { S.model = PF.models[v][0].id; fixSelection() } renderControls(); if (k === 'family' && S.tool === 'mask') renderStage() }
  A.channel = (el) => { S.channel = el.dataset.v; fixSelection(); renderControls() }
  A.pick = (el) => { S.cur = el.dataset.id; compare = false; renderStage(); renderInspector(); if (S.tool !== 'create') renderControls() }
  A.compare = () => { compare = !compare; renderStage() }
  A.fav = (el) => { const a = PF.asset(el.dataset.id); a.fav = !a.fav; PF.toast(a.fav ? '已收藏，不会被自动清理' : '已取消收藏'); if (PF.route() === 'studio') { renderStage(); renderInspector() } }
  A.download = (el) => PF.toast(`开始下载 ${el.dataset.id}.png（演示）`)
  A.generate = generate
  A.mtool = (el) => { S.maskTool = el.dataset.v; $$('[data-act=mtool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.maskTool)) }
  A.mundo = maskOps.mundo; A.mclear = maskOps.mclear; A.minvert = maskOps.minvert
  A['prompt-more'] = () => { promptOpen = !promptOpen; renderInspector() }
  A.reuse = () => { const a = cur(); S.family = a.family; S.model = a.model; S.prompts.create = a.prompt; S.tool = 'create'; fixSelection(); renderControls(); renderStage(); PF.toast('已把提示词和模型带回新建') }
  A['to-lib'] = () => { S.lib.open = S.cur; PF.go('library') }
  A['go-wallet'] = () => PF.go('settings/wallet')
  A['go-channels'] = () => PF.go('settings/channels')
  A['ref-del'] = (el) => { S.refs = S.refs.filter((x) => x !== el.dataset.id); renderControls() }
  A['ref-add'] = () => {
    const lim = S.family === 'gemini' ? 8 : 16
    PF.modal({ title: '从资产库选择参考图', wide: true, body: `<div class="pick-grid">${PF.assets.filter((x) => !S.refs.includes(x.id)).map((x) => `<button class="pick" data-id="${x.id}"><img src="${x.img}" alt="${esc(x.title)}" style="filter:${x.fx}" /><span>${esc(x.title)}</span></button>`).join('')}</div>`,
      onMount: (w, close) => w.addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (!b) return; if (S.refs.length < lim) S.refs.push(b.dataset.id); close(); renderControls() }) })
  }
  A.copy = (el) => PF.copy(el.dataset.text)
  document.addEventListener('pf-credits', () => { if (PF.route() === 'studio' && $('#cta') && !S.busy) renderControls() })

  function onBind(e) {
    const k = e.target.dataset.bind; if (!k) return
    const v = e.target.value
    if (k === 'prompt') { S.prompts[S.tool] = v; return updateCta() }
    if (k === 'compression') { S.compression = +v; $('#comp-val').textContent = v + '%'; return }
    if (k === 'brush') { S.brush = +v; return }
    S[k] = v
    if (k === 'format' && v === 'jpeg' && S.background === 'transparent') S.background = 'auto'
    renderControls()
  }

  /* ---------- MCP arrival (used by the auto demo and the Settings test console) ---------- */
  PF.simulateMcp = ({ kind = 'edit', prompt, base }) => {
    const b = base || cur(), id = PF.uid(), edit = kind === 'edit'
    const pool = [...new Set(PF.assets.map((x) => x.img))].filter((i) => i !== b.img)
    const a = { id, root: edit ? b.root : id, parent: edit ? b.id : undefined, title: edit ? b.title : PF.titleOf(prompt), op: edit ? 'refine' : 'create', source: 'mcp', agent: 'WorkBuddy',
      model: 'gpt-image-2', family: 'openai', img: edit ? b.img : pool[(Math.random() * pool.length) | 0], ratio: edit ? b.ratio : '3/2', fx: edit ? FX[(Math.random() * FX.length) | 0] : '', fav: false, created: Date.now(),
      channel: 'system', cost: 18, params: edit ? b.params : '1536×1024 · high', prompt }
    PF.assets.push(a); PF.ledger.unshift({ t: a.created, label: a.title + (edit ? ' · 微调' : ''), model: a.model, via: 'mcp', ch: 'system', delta: -18 })
    S.credits = Math.max(0, S.credits - 18); PF.updateCredits()
    if (PF.route() === 'studio' && $('#inspector') && cur().root === a.root) { fresh = new Set([id]); renderInspector(); setTimeout(() => fresh.clear(), 1500) }
    PF.toast(`WorkBuddy ${edit ? '微调了' : '生成了'}「${a.title}」 · ${id}`)
    return a
  }

  /* ---------- lifecycle ---------- */
  PF.views.studio = {
    mount(view, params = {}) {
      root = view
      if (params.asset && PF.asset(params.asset)) S.cur = params.asset
      if (['create', 'refine', 'mask'].includes(params.tool)) S.tool = params.tool
      compare = false
      view.innerHTML = `<div class="studio"><aside class="controls" id="controls" aria-label="创作控制"></aside><section class="stage-col" id="stagecol" aria-label="画布"></section><aside class="inspector" id="inspector" aria-label="版本与详情"></aside></div>`
      view.addEventListener('input', onBind); view.addEventListener('change', onBind)
      renderControls(); renderStage(); renderInspector()
      ro = new ResizeObserver(fitFrame); ro.observe($('#stagecol'))
      if (!PF._mcpAuto) PF._mcpAuto = setTimeout(() => PF.simulateMcp({ kind: 'edit', prompt: '给屋顶加一层薄薄的晨雾，其他保持不变', base: PF.versionsOf(cur()).slice(-1)[0] }), 16000)
    },
    unmount() { ro && ro.disconnect(); root && root.removeEventListener('input', onBind); root && root.removeEventListener('change', onBind) },
  }
})()
