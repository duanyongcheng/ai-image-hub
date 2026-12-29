import { z } from 'zod'
import type { Pool } from 'pg'
import { calculateUnitCredits, calculateTotalCredits, deriveTitleFromPrompt, formatParamsSummary,
  EXTENDED_GEMINI_ASPECTS, GEMINI_IMAGE_SIZES, OPENAI_QUALITIES, OPENAI_FORMATS, OPENAI_BACKGROUNDS,
  type AssetSource, type GenerateImageInput, type GenerateImageResponse } from '@prismforge/shared'
import { transaction, type Db } from '../db/index.js'
import { HttpError, family, name, required, tier } from '../lib/http.js'
import { decrypt } from '../lib/crypto.js'
import { generate } from '../providers/index.js'
import { SafetyBlockedError, UpstreamProviderError } from '../providers/common.js'
import { readSettings, storage } from '../storage/index.js'
import { decodeUpload, discard, persistImage } from '../storage/images.js'
import { assetId, detail, gallery, ownedAsset, readImage } from './assets.js'

export const generationSchema = z.object({
  op: z.enum(['create','refine','mask']), prompt: z.string().trim().min(1).max(32000), family, model: name,
  channelTier: tier, userChannelId: z.preprocess(value => typeof value === 'string' && !value.trim() ? undefined : value, name.optional()),
  systemChannelId: z.preprocess(value => typeof value === 'string' && !value.trim() ? undefined : value, name.optional()), baseAssetId: name.optional(),
  referenceAssetIds: z.array(name).max(16).optional(), referenceImagesDataUrls: z.array(z.string()).max(16).optional(),
  maskDataUrl: z.string().optional(), aspect: z.enum(EXTENDED_GEMINI_ASPECTS).optional(),
  imageSize: z.enum(GEMINI_IMAGE_SIZES).optional(), size: z.string().refine(s => s === 'auto' ||
    (/^\d{1,4}x\d{1,4}$/.test(s) && s.split('x').every(n => +n >= 16 && +n <= 4096))).optional(),
  quality: z.enum(OPENAI_QUALITIES).optional(), format: z.enum(OPENAI_FORMATS).optional(),
  background: z.enum(OPENAI_BACKGROUNDS).optional(), compression: z.int().min(0).max(100).optional(),
  count: z.union([z.literal(1), z.literal(2), z.literal(4)]).default(1)
})

async function selectChannel(db: Db, user: string, input: GenerateImageInput) {
  const { model, family, channelTier, userChannelId } = input
  if (channelTier === 'system') {
    const result = await db.query(`SELECT c.*,p.price FROM system_channels c JOIN model_pricing p ON p.family=c.family
      WHERE c.enabled AND p.enabled AND c.family=$1 AND p.model_id=$2 AND c.models ? $2
      ORDER BY c.created_at,c.id LIMIT 1`, [family, model])
    return required(result.rows[0], '系统渠道或模型不可用')
  }
  const result = await db.query(`SELECT c.*,0 AS price FROM user_channels c
    WHERE user_id=$1 AND ($2::text IS NULL OR id=$2) AND families ? $3
      AND (custom_models ? $4 OR EXISTS(SELECT 1 FROM model_pricing WHERE family=$3 AND model_id=$4))
    ORDER BY created_at LIMIT 1`, [user, userChannelId, family, model])
  return required(result.rows[0], '未找到兼容的个人渠道')
}

async function selectChannels(db: Db, user: string, input: GenerateImageInput) {
  const { model, family, channelTier, userChannelId, systemChannelId } = input
  if (channelTier === 'system') {
    const sql = 'SELECT c.*,p.price FROM system_channels c JOIN model_pricing p ON p.family=c.family AND p.model_id=$2 WHERE c.enabled AND p.enabled AND c.family=$1 AND c.models ? $2' + (systemChannelId ? ' AND c.id=$3' : '') + ' ORDER BY c.last_used_at ASC NULLS FIRST,c.created_at,c.id'
    const result = await db.query(sql, systemChannelId ? [family, model, systemChannelId] : [family, model])
    return required(result.rows.length ? result.rows : undefined, '系统渠道或模型不可用')
  }
  const sql = 'SELECT c.*,0 AS price FROM user_channels c WHERE user_id=$1 AND families ? $2 AND (custom_models ? $3 OR EXISTS(SELECT 1 FROM model_pricing WHERE family=$2 AND model_id=$3))' + (userChannelId ? ' AND c.id=$4' : '') + ' ORDER BY c.last_used_at ASC NULLS FIRST,c.created_at,c.id'
  const result = await db.query(sql, userChannelId ? [user, family, model, userChannelId] : [user, family, model])
  return required(result.rows.length ? result.rows : undefined, '未找到兼容的个人渠道')
}

export async function generationService(pool: Pool, user: string, raw: unknown, source: AssetSource = 'web',
  agent?: string): Promise<GenerateImageResponse> {
  const input = generationSchema.parse(raw)
  const { op, prompt, model, family, channelTier, baseAssetId, maskDataUrl,
    referenceImagesDataUrls, referenceAssetIds, ...params } = input
  if (op !== 'create' && !baseAssetId) throw new HttpError(400, '请选择原图')
  if (op === 'mask' && !maskDataUrl) throw new HttpError(400, '需要蒙版')
  const count = op === 'create' ? input.count : 1
  const start = Date.now()
  const config = await readSettings(pool)
  const driver = storage(config)
  const written: string[] = []
  async function log(db: Db, charged: number, id?: string, error?: SafetyBlockedError | UpstreamProviderError) {
    await db.query(`INSERT INTO generation_logs(user_id,source,agent_name,op,family,model,channel_tier,latency_ms,status,
      credits_charged,prompt,error_message,asset_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [user, source, agent, op, family, model, channelTier, Date.now() - start, error?.status || 'success',
        charged, prompt, error?.message, id])
  }
  try {
    return await transaction(pool, async db => {
      const channels = await selectChannels(db, user, input)
      const pricing = { ...input, basePrice: channels[0].price }
      const unit = calculateUnitCredits(pricing)
      const total = calculateTotalCredits(pricing)
      const { rows: [account] } = await db.query('SELECT credits FROM users WHERE id=$1 AND NOT disabled FOR UPDATE', [user])
      if (!account) throw new HttpError(403, '用户不可用')
      if (account.credits < total) throw new HttpError(402, '积分不足')
      const balance = account.credits - total
      if (total) await db.query('UPDATE users SET credits=$2 WHERE id=$1', [user, balance])
      const base = op === 'create' ? null : await ownedAsset(db, user, baseAssetId!, true)
      const images: Buffer[] = []
      if (base) images.push(await readImage(config, base))
      for (const id of referenceAssetIds ?? []) images.push(await readImage(config, await ownedAsset(db, user, id)))
      for (const url of referenceImagesDataUrls ?? []) images.push(await decodeUpload(url))
      const mask = op === 'mask' ? await decodeUpload(maskDataUrl!) : undefined
      let channel: typeof channels[number] | undefined
      let results: Awaited<ReturnType<typeof generate>> | undefined
      let lastError: UpstreamProviderError | undefined
      for (const candidate of channels) {
        await pool.query('UPDATE ' + (channelTier === 'system' ? 'system_channels' : 'user_channels') + ' SET last_used_at=clock_timestamp() WHERE id=$1', [candidate.id])
        try {
          const isDemo = !!candidate.is_demo || candidate.base_url === 'demo://local'
          results = await generate({ input, images, mask, count, baseUrl: candidate.base_url,
            apiKey: candidate.api_key_encrypted ? decrypt(candidate.api_key_encrypted) : '', kind: candidate.kind,
            authMode: candidate.auth_mode, vertexProject: candidate.vertex_project, vertexLocation: candidate.vertex_location,
            models: candidate.models }, isDemo)
          channel = candidate
          break
        } catch (error) {
          if (error instanceof SafetyBlockedError) throw error
          if (!(error instanceof UpstreamProviderError) || channels.length === 1) throw error
          lastError = error
        }
      }
      if (!channel || !results) throw lastError || new UpstreamProviderError()
      const isDemo = !!channel.is_demo || channel.base_url === 'demo://local'
      const title = base?.title || deriveTitleFromPrompt(prompt)
      const ids: string[] = []
      for (const result of results) {
        const id = assetId()
        const image = await persistImage(driver, id, result.data).catch(() => { throw new UpstreamProviderError() })
        written.push(image.origKey, image.thumbKey)
        ids.push(id)
        await db.query(`INSERT INTO assets(id,user_id,root_id,parent_id,title,op,source,agent_name,family,model,storage_driver,
          orig_key,thumb_key,mime_type,ratio,channel_tier,channel_id,cost,params_summary,params_json,prompt,thought_signature,
          is_demo,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,
          clock_timestamp()+$24*interval '1 day')`, [id, user, base?.root_id ?? id, base?.id, title, op, source, agent, family,
          model, driver.kind, image.origKey, image.thumbKey, image.mimeType, image.ratio, channelTier, channel.id, unit,
          formatParamsSummary(input), { ...params, count, referenceAssetIds }, prompt, result.thoughtSignature,
          isDemo, config.settings.ttlDays])
      }
      await db.query(`INSERT INTO credit_ledger(user_id,label,model,via,channel,delta,balance_after) VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [user, title, model, source, channelTier, -total, balance])
      await log(db, total, ids[0])
      const { asset: activeAsset, versions } = await detail(db, user, ids[0])
      const assets = count === 1 ? [activeAsset] : (await gallery(db, user, { ids })).reverse()
      return { assets, activeAsset, versions, creditsCharged: total, creditsRemaining: balance }
    })
  } catch (error) {
    await discard(driver, written)
    if (error instanceof SafetyBlockedError || error instanceof UpstreamProviderError) await log(pool, 0, undefined, error)
    throw error
  }
}
