import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { DEFAULT_MODELS, FAMILY_NAMES } from '@prismforge/shared'
import type { Db } from './index.js'
import { encrypt, hashPassword, maskKey } from '../lib/crypto.js'
import { readSettings, storage } from '../storage/index.js'
import { persistImage } from '../storage/images.js'

const showcase = [
  { id: 'pf_022de8', root: 'pf_022de8', title: '玻璃温室', op: 'create', source: 'web', model: 'gemini-3-pro-image-preview', family: 'gemini', art: 4, ratio: '1/1', fav: false, minutes: 1560, channel: 'system', cost: 14, params: '1:1 · 2K',
    prompt: 'An isometric Victorian glass greenhouse with brass framing, bioluminescent ferns and monstera glowing softly inside, muted taupe backdrop, miniature diorama, soft studio light' },
  { id: 'pf_0e5a3c', root: 'pf_022de8', parent: 'pf_022de8', title: '玻璃温室', op: 'refine', source: 'web', model: 'gemini-3-pro-image-preview', family: 'gemini', art: 4, ratio: '1/1', fav: false, minutes: 1490, channel: 'system', cost: 14, params: '1:1 · 2K',
    prompt: '让室内的荧光更亮一点，空气里加一些飘浮的光点' },
  { id: 'pf_c71d90', root: 'pf_022de8', parent: 'pf_0e5a3c', title: '玻璃温室', op: 'refine', source: 'mcp', agent: 'WorkBuddy', model: 'gpt-image-2', family: 'openai', art: 4, ratio: '1/1', fav: false, minutes: 38, channel: 'system', cost: 18, params: '1024×1024 · high',
    prompt: '把玻璃屋顶改成雨后潮湿的样子，整体色调偏冷一点' },
  { id: 'pf_8f20a1', root: 'pf_8f20a1', title: '庭院住宅 · 蓝调时刻', op: 'create', source: 'web', model: 'gemini-3-pro-image-preview', family: 'gemini', art: 1, ratio: '4/3', fav: true, minutes: 2900, channel: 'system', cost: 14, params: '4:3 · 4K',
    prompt: 'A modern board-formed concrete and cedar courtyard house at blue hour, reflecting pool, Japanese maple, warm interior glow, architectural photography' },
  { id: 'pf_31ac09', root: 'pf_31ac09', title: '琥珀香水', op: 'create', source: 'mcp', agent: 'WorkBuddy', model: 'gpt-image-2', family: 'openai', art: 2, ratio: '4/5', fav: false, minutes: 300, channel: 'system', cost: 18, params: '1024×1536 · high',
    prompt: "Product photo of a frosted amber perfume bottle with a brushed brass cap on travertine blocks, dappled sunlight, label reads 'AMBRE'" },
  { id: 'pf_72be11', root: 'pf_72be11', title: '太空猫手办', op: 'create', source: 'web', model: 'gemini-nano-banana-3', family: 'gemini', art: 3, ratio: '4/5', fav: true, minutes: 1700, channel: 'own', cost: 0, params: '4:5 · 2K',
    prompt: 'A glossy white vinyl designer toy of a cat astronaut holding a glowing crystal banana, seamless soft studio backdrop' },
  { id: 'pf_ae4107', root: 'pf_ae4107', title: '薄荷跑鞋', op: 'create', source: 'mcp', agent: 'WorkBuddy', model: 'gpt-image-2', family: 'openai', art: 5, ratio: '3/2', fav: false, minutes: 4300, channel: 'system', cost: 18, params: '1536×1024 · high',
    prompt: 'Hero shot of a mint translucent running shoe floating in dark space with luminous wind trails, commercial product render' },
]

async function artwork(index: number) {
  try {
    return await readFile(new URL(`../../../web/public/showcase/art-${index}.png`, import.meta.url))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  try {
    return await readFile(new URL(`../../../web/dist/showcase/art-${index}.png`, import.meta.url))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return sharp(Buffer.from(`<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#183040"/><circle cx="${150 * index}" cy="460" r="305" fill="#ffa875"/>
      <path d="M0 620 L1024 420 V1024 H0Z" fill="#32757d"/></svg>`)).png().toBuffer()
  }
}

export async function seed(db: Db, localPath = process.env.LOCAL_STORAGE_DIR || './data/storage') {
  if ((await db.query('SELECT 1 FROM users LIMIT 1')).rowCount) return
  await db.query('INSERT INTO platform_settings(local_storage_path) VALUES($1) ON CONFLICT DO NOTHING', [localPath])
  for (const model of DEFAULT_MODELS) {
    await db.query('INSERT INTO model_pricing(model_id,family,name,price) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [model.id, model.family, model.name, model.defaultPrice])
  }
  for (const family of ['gemini','openai'] as const) {
    const google = family === 'gemini'
    const key = (google ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY)?.trim() || ''
    const endpoint = google ? 'https://generativelanguage.googleapis.com' : 'https://api.openai.com'
    const models = DEFAULT_MODELS.filter(m => m.family === family).map(m => m.id)
    await db.query(`INSERT INTO system_channels(id,name,family,kind,base_url,api_key_encrypted,masked_key,is_demo,models,latency_ms)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
      ['sys_' + family, FAMILY_NAMES[family], family, google ? 'google' : 'openai', key ? endpoint : 'demo://local',
        key ? encrypt(key) : null, maskKey(key), !key, JSON.stringify(models), key ? null : google ? 236 : 312])
  }
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@prismforge.local').trim()
  const adminDisplayName = process.env.ADMIN_DISPLAY_NAME?.trim()
    || (process.env.ADMIN_EMAIL?.trim() ? adminEmail.split('@')[0] || '管理员' : '管理员')
  const { rows: [admin] } = await db.query(`INSERT INTO users(email,password_hash,display_name,role,credits)
    VALUES(lower($1),$2,$3,'admin',1280) RETURNING id`,
    [adminEmail, await hashPassword(process.env.ADMIN_PASSWORD || 'admin123456'), adminDisplayName])
  await db.query(`INSERT INTO redeem_codes(code,credits,max_uses,note,created_by)
    VALUES('PRISM-500',500,100,'体验兑换码',$1) ON CONFLICT DO NOTHING`, [admin.id])
  const config = await readSettings(db)
  const driver = storage(config)
  let balance = 1280 + showcase.reduce((sum, item) => sum + item.cost, 0)
  for (const item of showcase.sort((a, b) => b.minutes - a.minutes)) {
    let data: Buffer = await artwork(item.art)
    if (item.parent) {
      data = await sharp(data).modulate(item.agent ? { hue: -14, saturation: 1.1, brightness: 0.9 }
        : { saturation: 1.25, brightness: 1.06 }).png().toBuffer()
    }
    const image = await persistImage(driver, item.id, data)
    const created = new Date(Date.now() - item.minutes * 60000)
    const expires = item.fav ? null : new Date(+created + config.settings.ttlDays * 86400000)
    const [size, quality] = item.params.split(' · ')
    const params = item.family === 'gemini' ? { aspect: size, imageSize: quality } : { size: size.replace('×','x'), quality }
    await db.query(`INSERT INTO assets(id,user_id,root_id,parent_id,title,op,source,agent_name,family,model,storage_driver,
      orig_key,thumb_key,mime_type,ratio,favorite,channel_tier,channel_id,cost,params_summary,params_json,prompt,is_demo,created_at,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,true,$23,$24)`,
      [item.id, admin.id, item.root, item.parent, item.title, item.op, item.source, item.agent, item.family, item.model,
        driver.kind, image.origKey, image.thumbKey, image.mimeType, item.ratio, item.fav, item.channel,
        item.channel === 'system' ? 'sys_' + item.family : null, item.cost, item.params, params, item.prompt, created, expires])
    balance -= item.cost
    await db.query(`INSERT INTO credit_ledger(user_id,label,model,via,channel,delta,balance_after,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [admin.id, item.title + (item.parent ? ' · 微调' : ''), item.model,
        item.source, item.channel, -item.cost, balance, created])
    await db.query(`INSERT INTO generation_logs(user_id,source,agent_name,op,family,model,channel_tier,latency_ms,status,
      credits_charged,prompt,asset_id,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'success',$9,$10,$11,$12)`,
      [admin.id, item.source, item.agent, item.op, item.family, item.model, item.channel,
        item.family === 'gemini' ? 236 : 312, item.cost, item.prompt, item.id, created])
  }
}
