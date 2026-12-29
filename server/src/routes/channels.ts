import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { PROTOCOL_ENDPOINTS, type ChannelKind, type StudioCatalogResponse, type ModelOptionDto, type SystemChannelAdminDto, type UserChannelDto } from '@prismforge/shared'
import { audit, transaction, type Db } from '../db/index.js'
import { baseUrl, family, HttpError, idOf, name, required } from '../lib/http.js'
import { decrypt, encrypt, maskCredential } from '../lib/crypto.js'
import { probe } from '../providers/index.js'
import { readSettings } from '../storage/index.js'

const kind = z.enum(['google', 'vertex', 'openai', 'relay'])
const authMode = z.enum(['api_key', 'service_account'])
const url = baseUrl.or(z.literal('demo://local')).or(z.literal(''))
const fields = { name, kind, baseUrl: url, apiKey: z.string().trim().max(32768).optional(), authMode: authMode.optional(), vertexProject: z.string().trim().max(200).optional(), vertexLocation: z.string().trim().max(100).optional() }
const own = z.object({ ...fields, families: z.array(family).min(1), customModels: z.array(name).optional() })
const system = z.object({ ...fields, family, models: z.array(name), isDemo: z.boolean().optional(), enabled: z.boolean().optional() })
const common = 'id,name,kind,base_url AS "baseUrl",masked_key AS "maskedKey",latency_ms AS "latencyMs",last_tested_at AS "lastTestedAt",auth_mode AS "authMode",vertex_project AS "vertexProject",vertex_location AS "vertexLocation"'
const adminColumns = common + ',family,models,is_demo AS "isDemo",enabled,api_key_encrypted IS NOT NULL AS "hasKey"'
const ownColumns = common + ',families,custom_models AS "customModels",created_at AS "createdAt",api_key_encrypted IS NOT NULL AND api_key_encrypted <> \'\' AS "hasKey", CASE kind WHEN \'google\' THEN \'Google AI Studio\' WHEN \'vertex\' THEN \'Google Vertex AI\' WHEN \'openai\' THEN \'OpenAI\' ELSE \'中转\' END AS "kindLabel"'
const kindLabel = (value: ChannelKind) => value === 'google' ? 'Google AI Studio' : value === 'vertex' ? 'Google Vertex AI' : value === 'openai' ? 'OpenAI' : '中转'

export async function pricing(db: Db) { return (await db.query<ModelOptionDto>('SELECT model_id AS id,family,name,price,enabled FROM model_pricing ORDER BY family,price DESC')).rows }
export async function systemChannels(db: Db) { return (await db.query<SystemChannelAdminDto>('SELECT ' + adminColumns + ' FROM system_channels ORDER BY created_at,id')).rows }
export async function catalog(db: Db, user: string): Promise<StudioCatalogResponse> {
  const available = (await pricing(db)).filter(m => m.enabled)
  const channels = await systemChannels(db)
  const userChannels = (await db.query<UserChannelDto>('SELECT ' + ownColumns + ' FROM user_channels WHERE user_id=$1 ORDER BY created_at', [user])).rows
  return { ttlDays: (await readSettings(db)).settings.ttlDays, userChannels,
    models: available,
    systemChannels: channels.map(c => ({ id: c.id, name: c.name, family: c.family, kind: c.kind, kindLabel: kindLabel(c.kind), protocol: c.kind === 'vertex' ? 'Vertex AI · publishers/google/models' : PROTOCOL_ENDPOINTS[c.family], latencyMs: c.latencyMs, status: !c.enabled ? 'offline' : c.isDemo ? 'demo' : 'online', models: available.filter(m => m.family === c.family && c.models.includes(m.id)) })) }
}
function serviceAccountInfo(secret: string) {
  let parsed: { client_email?: unknown; private_key?: unknown; project_id?: unknown }
  try { parsed = JSON.parse(secret) as typeof parsed } catch { throw new HttpError(400, '服务账号 JSON 格式无效') }
  if (typeof parsed.client_email !== 'string' || !parsed.client_email.trim() || typeof parsed.private_key !== 'string' || !/PRIVATE KEY/.test(parsed.private_key)) throw new HttpError(400, '服务账号 JSON 缺少有效的 client_email 或 private_key')
  return parsed
}

export function channelRoutes(app: FastifyInstance, pool: Pool, admin = false) {
  const table = admin ? 'system_channels' : 'user_channels'
  const path = admin ? '/api/admin/system-channels' : '/api/channels'
  const columns = admin ? adminColumns : ownColumns
  const where = ' WHERE id=$1' + (admin ? '' : ' AND user_id=$2')
  if (!admin) {
    app.get('/api/studio/catalog', req => catalog(pool, req.user.id))
    app.get(path, async req => { const result = await catalog(pool, req.user.id); return { systemChannels: result.systemChannels, userChannels: result.userChannels } })
  }
  for (const method of ['POST', 'PATCH'] as const) {
    const updating = method === 'PATCH'
    app.route({ method, url: path + (updating ? '/:id' : ''), handler: req => transaction(pool, async db => {
      const id = updating ? idOf(req) : null
      const previous = id ? required((await db.query('SELECT ' + columns + ',api_key_encrypted FROM ' + table + where + ' FOR UPDATE', admin ? [id] : [id, req.user.id])).rows[0]) : undefined
      const data = (admin ? system : own).parse({ ...previous, ...z.record(z.string(), z.unknown()).parse(req.body) })
      if ('family' in data && data.models.length === 0) throw new HttpError(400, '请至少选择一个支持模型')
      const explicitDemo = 'isDemo' in data && typeof data.isDemo === 'boolean' ? data.isDemo : undefined
      if (admin && explicitDemo === false && (!data.baseUrl || data.baseUrl === 'demo://local')) throw new HttpError(400, '关闭演示沙箱后请填写有效的 Base URL')
      const demo = admin ? (explicitDemo ?? data.baseUrl === 'demo://local') : data.baseUrl === 'demo://local'
      const base = demo ? 'demo://local' : data.baseUrl
      const selectedAuth = data.authMode || 'api_key'
      const previousSecret = previous?.api_key_encrypted ? decrypt(previous.api_key_encrypted) : ''
      const secret = data.apiKey || previousSecret
      if (!secret && !demo) throw new HttpError(400, '请提供渠道密钥')
      let project = data.vertexProject || ''
      const location = data.vertexLocation || 'global'
      if (data.kind === 'vertex' && !demo && selectedAuth === 'service_account') {
        const parsed = serviceAccountInfo(secret)
        if (!project && typeof parsed.project_id === 'string') project = parsed.project_id.trim()
        if (!project) throw new HttpError(400, '服务账号模式必须填写 Project ID 或在 JSON 中提供 project_id')
      }
      const encrypted = secret ? encrypt(secret) : (admin ? null : '')
      const values: unknown[] = [data.name, data.kind, base, encrypted, data.apiKey ? maskCredential(data.apiKey, selectedAuth) : previous?.maskedKey || '', selectedAuth, project, location]
      const names = ['name', 'kind', 'base_url', 'api_key_encrypted', 'masked_key', 'auth_mode', 'vertex_project', 'vertex_location']
      if ('family' in data) { names.push('family', 'models', 'is_demo', 'enabled'); values.push(data.family, JSON.stringify(data.models), demo, data.enabled ?? true) }
      else { names.push('user_id', 'families', 'custom_models'); values.push(req.user.id, JSON.stringify(data.families), JSON.stringify(data.customModels ?? [])) }
      const params = names.map((_, i) => '$' + (i + 1))
      const sql = id ? 'UPDATE ' + table + ' SET (' + names.join(',') + ')=(' + params.join(',') + ') WHERE id=$' + values.push(id) : 'INSERT INTO ' + table + '(' + names.join(',') + ') VALUES(' + params.join(',') + ')'
      const channel = (await db.query(sql + ' RETURNING ' + columns, values)).rows[0]
      await audit(db, req.user.id, table + (id ? '.update' : '.create'), channel.id, channel.name, req.ip)
      return { channel }
    }) })
  }
  app.delete(path + '/:id', req => transaction(pool, async db => {
    const id = idOf(req)
    const result = await db.query('DELETE FROM ' + table + where + ' RETURNING id', admin ? [id] : [id, req.user.id])
    required(result.rows[0]); await audit(db, req.user.id, table + '.delete', id, '', req.ip); return { ok: true }
  }))
  app.post(path + '/:id/probe', req => transaction(pool, async db => {
    const id = idOf(req)
    const row = required((await db.query('SELECT * FROM ' + table + where + ' FOR UPDATE', admin ? [id] : [id, req.user.id])).rows[0])
    const result = await probe({ baseUrl: row.base_url, apiKey: row.api_key_encrypted ? decrypt(row.api_key_encrypted) : '', kind: row.kind, authMode: row.auth_mode, vertexProject: row.vertex_project, vertexLocation: row.vertex_location, models: row.models }, row.family ?? row.families[0], row.is_demo)
    await db.query('UPDATE ' + table + ' SET last_tested_at=now(),latency_ms=$2 WHERE id=$1', [id, result.ok ? result.latencyMs : null]); await audit(db, req.user.id, table + '.probe', id, result.message, req.ip); return result
  }))
}
