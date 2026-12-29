import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { transaction } from '../db/index.js'
import { idOf, required } from '../lib/http.js'
import { deleteFiles } from '../storage/cleanup.js'
import { readSettings, storage } from '../storage/index.js'
import { decodeUpload, discard, persistImage } from '../storage/images.js'
import { assetId, detail, gallery, ownedAsset, readImage } from '../services/assets.js'

export function fileRoute(app: FastifyInstance, pool: Pool) {
  app.get('/files/*', async (req, reply) => {
    const key = z.object({ '*': z.string() }).parse(req.params)['*']
    const result = await pool.query(`SELECT storage_driver, orig_key, mime_type FROM assets
      WHERE (orig_key=$1 OR thumb_key=$1) AND deleted_at IS NULL`, [key])
    const row = required(result.rows[0])
    const data = await storage(await readSettings(pool), row.storage_driver).getObject(key)
    return reply.type(row.orig_key === key ? row.mime_type : 'image/webp')
      .header('Cache-Control','public, max-age=31536000, immutable').send(data)
  })
}

export function assetRoutes(app: FastifyInstance, pool: Pool) {
  app.get('/api/assets', async req => {
    const { q, source, model, fav } = z.object({ q: z.string().optional(), source: z.string().optional(),
      model: z.string().optional(), fav: z.string().optional() }).parse(req.query)
    return { assets: await gallery(pool, req.user.id, { q, source, model, favorite: fav === '1' || fav === 'true' }) }
  })
  app.get('/api/assets/:id', req => detail(pool, req.user.id, idOf(req)))
  app.post('/api/assets/upload', async req => {
    const { dataUrl, title, prompt } = z.object({ dataUrl: z.string(), title: z.string().trim().max(200).optional(),
      prompt: z.string().max(32000).optional() }).parse(req.body)
    const config = await readSettings(pool)
    const driver = storage(config)
    const id = assetId()
    const image = await persistImage(driver, id, await decodeUpload(dataUrl))
    try {
      return await transaction(pool, async db => {
        await db.query(`INSERT INTO assets(id,user_id,root_id,title,op,source,family,model,storage_driver,orig_key,
          thumb_key,mime_type,ratio,channel_tier,cost,params_summary,prompt,expires_at)
          VALUES($1,$2,$1,$3,'create','web','openai','upload',$4,$5,$6,$7,$8,'own',0,'上传',$9,now()+$10*interval '1 day')`,
          [id, req.user.id, title || '上传图片', driver.kind, image.origKey, image.thumbKey, image.mimeType,
            image.ratio, prompt || '', config.settings.ttlDays])
        return detail(db, req.user.id, id)
      })
    } catch (error) {
      await discard(driver, [image.origKey, image.thumbKey])
      throw error
    }
  })
  app.patch('/api/assets/:id/favorite', async req => {
    const { favorite } = z.object({ favorite: z.boolean().optional() }).parse(req.body ?? {})
    const id = idOf(req)
    return transaction(pool, async db => {
      const updated = await db.query(`UPDATE assets SET favorite=coalesce($3,NOT favorite),
        expires_at=CASE WHEN coalesce($3,NOT favorite) THEN NULL
        ELSE greatest(created_at,now()) + (SELECT ttl_days FROM platform_settings)*interval '1 day' END
        WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL RETURNING id`, [id, req.user.id, favorite])
      required(updated.rows[0])
      return { asset: (await detail(db, req.user.id, id)).asset }
    })
  })
  app.delete('/api/assets/:id', req => transaction(pool, async db => {
    const row = await ownedAsset(db, req.user.id, idOf(req), true)
    await deleteFiles(await readSettings(db), row)
    await db.query('UPDATE assets SET deleted_at=now() WHERE id=$1', [row.id])
    return { ok: true }
  }))
  app.get('/api/assets/:id/download', async (req, reply) => {
    const row = await ownedAsset(pool, req.user.id, idOf(req))
    const data = await readImage(await readSettings(pool), row)
    return reply.header('Content-Disposition', 'attachment; filename="' + row.orig_key.split('/').pop() + '"')
      .type(row.mime_type).send(data)
  })
}
