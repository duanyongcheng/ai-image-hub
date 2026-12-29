/* Settings: channels, WorkBuddy MCP, wallet */
;(() => {
  const S = PF.state
  const { $, $$, esc, icon } = PF
  let view, mcpTab = 'workbuddy', walletTab = 'ledger', mcpDef = { model: 'gpt-image-2', ret: 'url' }, testOut = null
  const URL_MCP = 'https://mcp.prismforge.studio/mcp'
  const code = (txt, id) => `<div class="code-wrap"><pre class="code mono" id="${id || ''}">${esc(txt)}</pre><button class="icon-btn copy-fab" data-act="copy" data-text="${esc(txt)}" aria-label="复制">${icon('copy', 16)}</button></div>`
  const head = (t, d, right = '') => `<header class="set-head"><div><h2>${t}</h2><p class="hint">${d}</p></div>${right}</header>`

  /* ---------- channels ---------- */
  function channels() {
    const sys = [['Google Gemini', PF.protocol.gemini, PF.models.gemini, 236], ['OpenAI GPT Image', PF.protocol.openai, PF.models.openai, 312]]
    return `${head('渠道', '决定每次创作由谁付费、走哪条线路。')}
    <section class="block"><div class="sec-head"><h3>系统渠道</h3><span class="badge credit"><i class="dot credit"></i>按次扣积分</span></div><p class="hint">由平台维护，密钥对你不可见。</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>渠道</th><th>协议</th><th>模型 · 每次积分</th><th>状态</th></tr></thead><tbody>${sys.map(([n, p, ms, ms2]) => `<tr><td><b>${n}</b></td><td class="mono">${p}</td><td>${ms.map((m) => `<span class="chip">${esc(m.name)} <b>${m.price}</b></span>`).join('')}</td><td><span class="badge own"><i class="dot own"></i>正常 · ${ms2} ms</span></td></tr>`).join('')}</tbody></table></div></section>
    <section class="block"><div class="sec-head"><h3>我的渠道</h3><button class="btn primary sm" data-act="ch-add">${icon('plus', 15)}添加渠道</button></div><p class="hint">用你自己的官方 Key 或中转站，平台不收积分。Key 加密保存，只在请求时解封。</p>
      <div class="list">${PF.channels.map((c) => `<div class="item"><div class="item-main"><b>${esc(c.name)}</b><span class="badge">${esc(c.kind)}</span>${c.families.map((f) => `<span class="badge own">${PF.familyName[f]}</span>`).join('')}
        <small class="mono">${esc(c.base)} · ${esc(c.key)}${c.custom.length ? ' · 自定义：' + esc(c.custom.join(', ')) : ''}</small></div>
        <div class="row"><button class="btn ghost sm" data-act="ch-probe" data-id="${c.id}">${icon('pulse', 15)}测试连接</button><button class="icon-btn" data-act="ch-del" data-id="${c.id}" aria-label="删除渠道">${icon('trash', 16)}</button></div></div>`).join('') || '<p class="hint">还没有个人渠道。</p>'}</div></section>`
  }
  PF.actions['ch-probe'] = async (el) => { const c = PF.channels.find((x) => x.id === el.dataset.id); el.disabled = true; await PF.sleep(700); el.disabled = false; PF.toast(`${c.name} 连接正常 · ${c.latency} ms`) }
  PF.actions['ch-del'] = (el) => { const c = PF.channels.find((x) => x.id === el.dataset.id)
    PF.modal({ title: '删除渠道', body: `<p>删除「${esc(c.name)}」后，使用它的创作会回到系统渠道。已生成的作品不受影响。</p>`, buttons: [{ label: '取消', onClick: (x) => x() }, { label: '删除', primary: true, onClick: (x) => { PF.channels = PF.channels.filter((y) => y.id !== c.id); if (S.ownId === c.id) S.channel = 'system'; x(); render(); PF.toast('渠道已删除') } }] }) }
  PF.actions['ch-add'] = () => {
    const presets = { google: ['https://generativelanguage.googleapis.com', ['gemini']], openai: ['https://api.openai.com', ['openai']], relay: ['https://', ['gemini', 'openai']] }
    PF.modal({ title: '添加个人渠道', body: `<div class="form"><label class="field"><span>渠道类型</span><select class="select" id="m-kind"><option value="google">Google 官方 Key</option><option value="openai">OpenAI 官方 Key</option><option value="relay">New API / One API 中转站</option></select></label>
      <label class="field"><span>名称</span><input class="input" id="m-name" placeholder="例如：我的 OpenAI" /></label><label class="field"><span>Base URL</span><input class="input mono" id="m-base" value="${presets.google[0]}" /></label>
      <label class="field"><span>API Key</span><input class="input mono" id="m-key" type="password" placeholder="sk-…" /></label><label class="field"><span>自定义模型别名（逗号分隔，可选）</span><input class="input" id="m-custom" placeholder="例如：studio-flora-v2" /></label></div>`,
      onMount: (w) => { $('#m-kind', w).addEventListener('change', (e) => { $('#m-base', w).value = presets[e.target.value][0] }) },
      buttons: [{ label: '取消', onClick: (x) => x() }, { label: '保存渠道', primary: true, onClick: (x, w) => {
        const kind = $('#m-kind', w).value, name = $('#m-name', w).value.trim(), key = $('#m-key', w).value.trim()
        if (!name || !key) return PF.toast('请填写名称和 API Key', 'err')
        PF.channels.push({ id: 'ch_' + Math.random().toString(16).slice(2, 6), name, kind: { google: 'Google 官方 Key', openai: 'OpenAI 官方 Key', relay: 'New API 中转站' }[kind], base: $('#m-base', w).value.trim(), key: key.slice(0, 4) + '••••••••' + key.slice(-4), families: presets[kind][1], custom: $('#m-custom', w).value.split(',').map((s) => s.trim()).filter(Boolean), latency: 180 + ((Math.random() * 160) | 0) })
        x(); render(); PF.toast('渠道已保存') } }] })
  }

  /* ---------- mcp ---------- */
  function mcp() {
    const snippet = mcpTab === 'workbuddy' ? `名称：PrismForge\n连接地址：${URL_MCP}\n传输方式：Streamable HTTP\n认证：Bearer Token（粘贴下方创建的令牌）\n\n可用工具：generate_image · edit_image · get_asset · search_assets` : `{\n  "mcpServers": {\n    "prismforge": {\n      "url": "${URL_MCP}",\n      "headers": { "Authorization": "Bearer img_pat_••••••••" }\n    }\n  }\n}`
    const models = [...PF.models.gemini, ...PF.models.openai]
    return `${head('WorkBuddy 连接', '让 WorkBuddy、Cursor 等 Agent 直接调用你的创作能力。生成的图会进入同一个资产库。')}
    <section class="block"><h3>连接方式</h3><div class="seg" style="width:260px" role="group"><button data-act="mcp-tab" data-v="workbuddy" aria-pressed="${mcpTab === 'workbuddy'}">WorkBuddy</button><button data-act="mcp-tab" data-v="json" aria-pressed="${mcpTab === 'json'}">.mcp.json</button></div>${code(snippet)}</section>
    <section class="block"><div class="sec-head"><h3>访问令牌</h3><button class="btn primary sm" data-act="tok-new">${icon('plus', 15)}新建令牌</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>名称</th><th>令牌</th><th>创建</th><th>有效期</th><th>最近使用</th><th></th></tr></thead><tbody>${PF.tokens.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td class="mono">${t.prefix}••••</td><td>${t.created}</td><td>${t.expires}</td><td>${t.last}</td><td><button class="btn danger sm" data-act="tok-revoke" data-id="${t.id}">吊销</button></td></tr>`).join('') || '<tr><td colspan="6" class="hint">没有有效令牌</td></tr>'}</tbody></table></div></section>
    <section class="block"><h3>Agent 调用默认值</h3><div class="form two"><label class="field"><span>默认模型</span><select class="select" data-bind="mcpModel">${models.map((m) => `<option value="${m.id}" ${mcpDef.model === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
      <div class="field"><span>返回内容</span><div class="seg" role="group"><button data-act="mcp-ret" data-v="url" aria-pressed="${mcpDef.ret === 'url'}">URL + asset_id</button><button data-act="mcp-ret" data-v="preview" aria-pressed="${mcpDef.ret === 'preview'}">再附带小预览</button></div></div></div><p class="hint">默认只返回链接和 asset_id，避免几 MB 的 Base64 拖垮远程调用。</p></section>
    <section class="block"><h3>调用测试台</h3><div class="form"><div class="params"><label class="field"><span>工具</span><select class="select" id="t-tool"><option value="edit">edit_image · 微调当前作品</option><option value="gen">generate_image · 新建</option></select></label><label class="field"><span>asset_id</span><input class="input mono" id="t-base" value="${S.cur}" /></label></div>
      <label class="field"><span>提示词</span><textarea class="textarea" id="t-prompt" style="min-height:72px">给画面加一点傍晚的暖光</textarea></label><div class="row"><button class="btn primary" data-act="mcp-run" id="t-run">${icon('plug', 16)}运行</button><span class="hint">会按系统渠道扣 18 积分，并出现在工作台的版本里。</span></div></div>
      ${testOut ? `<div class="two-col"><div><span class="lbl">请求</span>${code(testOut.req)}</div><div><span class="lbl">响应 · ${testOut.ms} ms</span>${code(testOut.res)}<button class="btn ghost sm" data-act="go-asset" data-id="${testOut.id}" style="margin-top:8px">在工作台查看</button></div></div>` : ''}</section>`
  }
  const A = PF.actions
  A['mcp-tab'] = (el) => { mcpTab = el.dataset.v; render() }
  A['mcp-ret'] = (el) => { mcpDef.ret = el.dataset.v; render() }
  A['go-asset'] = (el) => PF.go('studio?asset=' + el.dataset.id)
  A['tok-revoke'] = (el) => { const t = PF.tokens.find((x) => x.id === el.dataset.id)
    PF.modal({ title: '吊销令牌', body: `<p>吊销「${esc(t.name)}」后，使用它的 Agent 会立即失去访问权限，无法撤销。</p>`, buttons: [{ label: '取消', onClick: (x) => x() }, { label: '吊销', primary: true, onClick: (x) => { PF.tokens = PF.tokens.filter((y) => y.id !== t.id); x(); render(); PF.toast('令牌已吊销') } }] }) }
  A['tok-new'] = () => PF.modal({ title: '新建访问令牌', body: `<div class="form"><label class="field"><span>名称</span><input class="input" id="tk-name" placeholder="例如：WorkBuddy · 家里的电脑" /></label><label class="field"><span>有效期</span><select class="select" id="tk-exp"><option>30 天</option><option>90 天</option><option>永不过期</option></select></label></div>`,
    buttons: [{ label: '取消', onClick: (x) => x() }, { label: '创建令牌', primary: true, onClick: (x, w) => {
      const name = $('#tk-name', w).value.trim() || '未命名令牌', raw = 'img_pat_' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 14)
      PF.tokens.unshift({ id: 't' + Date.now(), name, prefix: raw.slice(0, 12), created: '今天', expires: $('#tk-exp', w).value, last: '从未使用' }); x(); render()
      PF.modal({ title: '复制你的令牌', body: `<p>这是它唯一一次完整显示，关闭后无法再查看。</p>${code(raw)}`, buttons: [{ label: '我已保存', primary: true, onClick: (y) => y() }] }) } }] })
  A['mcp-run'] = async () => {
    const edit = $('#t-tool').value === 'edit', prompt = $('#t-prompt').value.trim(), base = PF.asset($('#t-base').value.trim()) || PF.asset(S.cur)
    if (!prompt) return PF.toast('先写提示词', 'err')
    if (S.credits < 18) return PF.toast('积分不足', 'err')
    const btn = $('#t-run'); btn.disabled = true; const t0 = performance.now(); await PF.sleep(1300)
    const a = PF.simulateMcp({ kind: edit ? 'edit' : 'gen', prompt, base }), ms = Math.round(performance.now() - t0)
    testOut = { id: a.id, ms, req: JSON.stringify({ method: 'tools/call', params: { name: edit ? 'edit_image' : 'generate_image', arguments: edit ? { asset_id: base.id, prompt } : { prompt, model: mcpDef.model } } }, null, 2),
      res: JSON.stringify({ asset_id: a.id, url: `https://cdn.prismforge.studio/a/${a.id}.png`, model: a.model, credits_charged: 18, ...(mcpDef.ret === 'preview' ? { preview: 'data:image/webp;base64,…(24 KB)' } : {}) }, null, 2) }
    render()
  }

  /* ---------- wallet ---------- */
  PF.openRecharge = () => PF.modal({ title: '充值积分', body: `<div class="packs">${[['轻盈尝鲜', 500, 29], ['灵感常备', 1500, 79], ['灵感无限', 5000, 199]].map(([n, p, c]) => `<button class="pack" data-pts="${p}" data-name="${n}"><b>${PF.fmt(p)}</b><span>积分</span><em>${n} · ¥${c}</em></button>`).join('')}</div>
    <div class="field" style="margin-top:16px"><span>兑换码</span><div class="row"><input class="input mono" id="rc-code" placeholder="PRISM-XXXX" style="flex:1" /><button class="btn ghost" id="rc-go">兑换</button></div></div><p class="hint" style="margin-top:10px">演示环境：点击即到账，不会产生真实扣款。</p>`,
    onMount: (w, close) => { const add = (p, label) => { S.credits += p; PF.ledger.unshift({ t: Date.now(), label, model: '', via: 'web', ch: 'topup', delta: p }); PF.updateCredits(); close(); PF.toast(`到账 ${PF.fmt(p)} 积分`); render() }
      w.addEventListener('click', (e) => { const b = e.target.closest('.pack'); if (b) add(+b.dataset.pts, '充值 · ' + b.dataset.name) }); $('#rc-go', w).addEventListener('click', () => $('#rc-code', w).value.trim() ? add(500, '兑换码 · ' + $('#rc-code', w).value.trim()) : PF.toast('请输入兑换码', 'err')) } })
  A.recharge = () => PF.openRecharge()
  A['wal-tab'] = (el) => { walletTab = el.dataset.v; render() }
  function wallet() {
    const chLabel = { system: '<span class="badge credit">系统渠道</span>', own: '<span class="badge own">自有 Key</span>', topup: '<span class="badge">充值</span>' }
    const via = (v) => (v === 'mcp' ? '<span class="badge agent">MCP</span>' : '<span class="badge">Web</span>')
    const rows = { ledger: `<thead><tr><th>时间</th><th>事项</th><th>来源</th><th>渠道</th><th class="num">积分</th></tr></thead><tbody>${PF.ledger.slice(0, 12).map((r) => `<tr><td>${PF.ago(r.t)}</td><td>${esc(r.label)}</td><td>${via(r.via)}</td><td>${chLabel[r.ch]}</td><td class="num ${r.delta > 0 ? 'pos' : ''}">${r.delta > 0 ? '+' : r.delta < 0 ? '−' : ''}${PF.fmt(Math.abs(r.delta))}</td></tr>`).join('')}</tbody>`,
      calls: `<thead><tr><th>时间</th><th>模型</th><th>来源</th><th>渠道</th><th>耗时</th><th>状态</th></tr></thead><tbody>${PF.ledger.filter((r) => r.ch !== 'topup').slice(0, 12).map((r, i) => `<tr><td>${PF.ago(r.t)}</td><td>${esc(PF.modelName(r.model))}</td><td>${via(r.via)}</td><td>${chLabel[r.ch]}</td><td>${(4.2 + ((i * 7) % 9) / 3).toFixed(1)} s</td><td><span class="badge own">成功</span></td></tr>`).join('')}</tbody>`,
      sec: `<thead><tr><th>时间</th><th>事件</th><th>详情</th></tr></thead><tbody>${[['38 分钟前', '令牌使用', 'WorkBuddy · MacBook 调用 edit_image'], ['3 小时前', '渠道探测', '我的 Google AI Studio 连接正常'], ['昨天', '登录', 'MacBook Pro · 上海'], ['6 天前', '令牌创建', 'Cursor 工作机 · 永不过期']].map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody>` }
    return `${head('钱包与账单', '每一笔积分去哪了，都在这里。自有 Key 的调用不扣积分，但同样留痕。')}
    <section class="block balance"><div><span class="hint">可用积分</span><div class="big">${PF.fmt(S.credits)}</div></div><div class="row"><button class="btn primary" data-act="recharge">${icon('plus', 16)}充值或兑换</button></div></section>
    <section class="block"><div class="sec-head"><div class="seg" style="width:340px" role="group"><button data-act="wal-tab" data-v="ledger" aria-pressed="${walletTab === 'ledger'}">积分流水</button><button data-act="wal-tab" data-v="calls" aria-pressed="${walletTab === 'calls'}">调用日志</button><button data-act="wal-tab" data-v="sec" aria-pressed="${walletTab === 'sec'}">安全日志</button></div></div><div class="tbl-wrap"><table class="tbl">${rows[walletTab]}</table></div></section>`
  }

  /* ---------- shell ---------- */
  const TABS = [['channels', 'plug', '渠道'], ['mcp', 'bot', 'WorkBuddy 连接'], ['wallet', 'wallet', '钱包与账单']]
  const body = () => ({ channels, mcp, wallet }[S.settingsTab]())
  function render() {
    if (!view) return
    const keep = $('.set-body', view)?.scrollTop || 0
    PF.setTitle('设置', TABS.find((t) => t[0] === S.settingsTab)[2])
    view.innerHTML = `<div class="settings"><nav class="set-nav" aria-label="设置分区">${TABS.map(([k, ic, l]) => `<a href="#/settings/${k}" aria-current="${S.settingsTab === k ? 'page' : 'false'}">${icon(ic, 17)}${l}</a>`).join('')}</nav><div class="set-body">${body()}</div></div>`
    $('.set-body', view).scrollTop = keep
  }
  const onChange = (e) => { if (e.target.dataset.bind === 'mcpModel') mcpDef.model = e.target.value }
  PF.views.settings = {
    mount(v, params = {}) { view = v; if (params.sub && TABS.some((t) => t[0] === params.sub)) S.settingsTab = params.sub; v.addEventListener('change', onChange); render() },
    unmount() { view && view.removeEventListener('change', onChange); view = null },
  }
  PF.refreshSettings = render
})()
