import { randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { audit, transaction, type Db } from '../db/index.js'
import { encrypt } from '../lib/crypto.js'
import { baseUrl, family, HttpError, idOf, name, required } from '../lib/http.js'
import { readSettings, storage, type Config } from '../storage/index.js'
import { runTtlCleanup } from '../storage/cleanup.js'
import { channelRoutes, pricing, systemChannels } from './channels.js'
import { logs } from './wallet.js'

const amount = z.int().min(0).max(100000000)
const model = z.object({ id: name, family, name, price: amount, enabled: z.boolean() })
const codes = z.object({ credits: amount.min(1), count: z.int().min(1).max(500), maxUsesPerCode: amount.min(1).default(1),
  prefix: z.string().trim().regex(/^[a-zA-Z0-9_-]{0,32}$/).default('PRISM'), note: z.string().max(500).optional(),
  expiresInDays: z.int().min(1).max(36500).nullish() })
const codeColumns = `id,code,credits,max_uses AS "maxUses",used_count AS "usedCount",note,expires_at AS "expiresAt",created_at AS "createdAt"`
const userQuery = `SELECT u.id,email,display_name AS "displayName",role,credits,disabled,created_at AS "createdAt",
  (SELECT count(*)::int FROM assets WHERE user_id=u.id AND deleted_at IS NULL) AS "assetCount" FROM users u`
const configSchema = z.object({ openRegistration: z.boolean(), signupBonusCredits: amount, ttlDays: z.int().min(1).max(36500),
  maskPrivatePrompts: z.boolean(), storageDriver: z.enum(['local','s3']), localStoragePath: z.string().trim().min(1),
  s3: z.object({ endpoint: baseUrl.or(z.literal('')), region: z.string(), bucket: z.string(), accessKeyId: z.string(),
    secretAccessKey: z.string().optional(), publicBaseUrl: baseUrl.or(z.literal('')), forcePathStyle: z.boolean() }).partial() }).partial()

async function mergeSettings(db: Db, body: unknown, save: boolean): Promise<Config> {
  const current = await readSettings(db, save)
  const update = configSchema.parse(body)
  const { secretAccessKey, ...patch } = update.s3 ?? {}
  const s3 = { ...current.settings.s3, ...patch }
  const encrypted = secretAccessKey ? encrypt(secretAccessKey) : current.encrypted
  const settings = { ...current.settings, ...update, s3: { ...s3, hasSecretKey: !!encrypted } }
  if (save) {
    await db.query(`UPDATE platform_settings SET open_registration=$1,signup_bonus_credits=$2,ttl_days=$3,
      mask_private_prompts=$4,storage_driver=$5,local_storage_path=$6,s3_endpoint=$7,s3_region=$8,s3_bucket=$9,
      s3_access_key_id=$10,s3_secret_encrypted=$11,s3_public_base_url=$12,s3_force_path_style=$13,updated_at=now() WHERE id=1`,
      [settings.openRegistration, settings.signupBonusCredits, settings.ttlDays, settings.maskPrivatePrompts,
        settings.storageDriver, settings.localStoragePath, s3.endpoint, s3.region, s3.bucket, s3.accessKeyId, encrypted,
        s3.publicBaseUrl, s3.forcePathStyle])
  }
  return { settings, encrypted }
}

export function adminRoutes(app: FastifyInstance, pool: Pool) {
  app.addHook('preHandler', async req => {
    if (!req.url.startsWith('/api/admin/')) return
    if (req.user.role !== 'admin') throw new HttpError(403, '需要管理员权限')
  })
  channelRoutes(app, pool, true)
  app.get('/api/admin/overview', async () => {
    const config = await readSettings(pool)
    const channels = await systemChannels(pool)
    const { rows: [summary] } = await pool.query(`SELECT count(*)::int AS "totalUsers",coalesce(sum(credits),0)::float8 AS "totalCreditsCirculating",
      (SELECT count(*)::int FROM assets WHERE deleted_at IS NULL) AS "totalAssets",
      (SELECT coalesce(sum(credits_charged),0)::float8 FROM generation_logs WHERE created_at>=current_date) AS "todayCreditsUsed" FROM users`)
    return { settings: config.settings, systemChannels: channels, pricing: await pricing(pool),
      metrics: { ...summary, onlineChannels: channels.filter(c => c.enabled).length, totalChannels: channels.length,
        storageBytes: await storage(config).getUsageBytes().catch(() => 0) } }
  })
  app.put('/api/admin/settings', req => transaction(pool, async db => {
    const { settings } = await mergeSettings(db, req.body, true)
    await audit(db, req.user.id, 'settings.update', 'platform', '', req.ip)
    return { settings }
  }))
  app.post('/api/admin/storage/test', async req => {
    const config = await mergeSettings(pool, req.body ?? {}, false)
    const driver = config.settings.storageDriver
    const start = Date.now()
    let ok = true
    try { await storage(config).testConnection() } catch { ok = false }
    const latencyMs = Date.now() - start
    const message = ok ? '连接成功' : '存储读写测试失败'
    await audit(pool, req.user.id, 'storage.test', driver, message, req.ip)
    return { ok, driver, latencyMs, message }
  })
  app.post('/api/admin/storage/cleanup', async req => ({ ...await runTtlCleanup(pool, req.user.id, req.ip), message: '清理完成' }))
  app.put('/api/admin/pricing', req => transaction(pool, async db => {
    const models = z.union([z.array(model), z.object({ pricing: z.array(model) }).transform(v => v.pricing)]).parse(req.body)
    for (const item of models) {
      await db.query(`INSERT INTO model_pricing(model_id,family,name,price,enabled) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(model_id) DO UPDATE SET family=$2,name=$3,price=$4,enabled=$5,updated_at=now()`,
        [item.id, item.family, item.name, item.price, item.enabled])
    }
    await audit(db, req.user.id, 'pricing.update', null, String(models.length), req.ip)
    return { pricing: await pricing(db) }
  }))
  app.get('/api/admin/users', async () => ({ users: (await pool.query(userQuery + ' ORDER BY created_at DESC')).rows }))
  app.patch('/api/admin/users/:id', req => transaction(pool, async db => {
    const id = idOf(req)
    const input = z.object({ role: z.enum(['user','admin']).optional(), disabled: z.boolean().optional(),
      creditDelta: z.int().min(-100000000).max(100000000).default(0), reason: z.string().max(500).optional() }).parse(req.body)
    const { rows: [row] } = await db.query(`UPDATE users SET role=coalesce($2,role),disabled=coalesce($3,disabled),
      credits=credits+$4 WHERE id=$1 RETURNING credits`, [id, input.role, input.disabled, input.creditDelta])
    required(row)
    if (input.creditDelta) {
      await db.query(`INSERT INTO credit_ledger(user_id,label,via,channel,delta,balance_after)
        VALUES($1,$2,'admin','adjust',$3,$4)`, [id, input.reason || '管理员调整', input.creditDelta, row.credits])
    }
    await audit(db, req.user.id, 'users.update', id, JSON.stringify(input), req.ip)
    return { user: (await db.query(userQuery + ' WHERE u.id=$1', [id])).rows[0] }
  }))
  app.get('/api/admin/redeem-codes', async () => ({ codes: (await pool.query('SELECT ' + codeColumns + ' FROM redeem_codes ORDER BY created_at DESC')).rows }))
  app.post('/api/admin/redeem-codes/batch', req => transaction(pool, async db => {
    const data = codes.parse(req.body)
    const batch = Array.from({ length: data.count }, () => (data.prefix.toUpperCase() || 'PRISM') + '-' + randomBytes(8).toString('hex').toUpperCase())
    const result = await db.query(`INSERT INTO redeem_codes(code,credits,max_uses,note,expires_at,created_by)
      SELECT unnest($1::text[]),$2,$3,$4,now()+$5*interval '1 day',$6 RETURNING ${codeColumns}`,
      [batch, data.credits, data.maxUsesPerCode, data.note, data.expiresInDays, req.user.id])
    await audit(db, req.user.id, 'codes.batch', null, String(data.count), req.ip)
    return { codes: result.rows }
  }))
  app.get('/api/admin/logs', req => logs(pool, req.user.id, true))
}
