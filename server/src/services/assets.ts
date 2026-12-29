import { randomBytes } from 'node:crypto'
import type { AssetDetailResponse, AssetDto, StorageDriverKind } from '@prismforge/shared'
import type { Db } from '../db/index.js'
import { required } from '../lib/http.js'
import { readSettings, storage, type Config } from '../storage/index.js'

export const assetId = () => 'pf_' + randomBytes(5).toString('hex')
interface FileRow {
  id: string; root_id: string; title: string; orig_key: string; thumb_key: string
  mime_type: string; storage_driver: StorageDriverKind
}
export async function ownedAsset(db: Db, user: string, id: string, lock = false) {
  const result = await db.query<FileRow>(`SELECT * FROM assets WHERE user_id=$1 AND id=$2 AND deleted_at IS NULL`
    + (lock ? ' FOR UPDATE' : ''), [user, id])
  return required(result.rows[0], '作品不存在')
}

interface Filter { q?: string; source?: string; model?: string; favorite?: boolean; limit?: number; rootId?: string; ids?: string[] }
export async function gallery(db: Db, user: string, filter: Filter = {}): Promise<AssetDto[]> {
  const config = await readSettings(db)
  const { rows } = await db.query(`WITH versions AS (
    SELECT a.*, (row_number() OVER (PARTITION BY root_id ORDER BY created_at,id))::int AS idx,
      (count(*) OVER (PARTITION BY root_id))::int AS total
    FROM assets a WHERE user_id=$1 AND deleted_at IS NULL AND ($2::text IS NULL OR root_id=$2)
  ) SELECT v.*, coalesce(p.name,v.model) AS model_name FROM versions v LEFT JOIN model_pricing p ON p.model_id=v.model
    WHERE ($3::text IS NULL OR concat_ws(' ',title,prompt,id,model) ILIKE '%' || $3 || '%')
      AND ($4::text IS NULL OR source=$4) AND ($5::text IS NULL OR model=$5)
      AND (NOT $6::boolean OR favorite) AND ($7::text[] IS NULL OR id=ANY($7))
    ORDER BY created_at DESC,id DESC LIMIT $8`,
    [user, filter.rootId, filter.q, filter.source, filter.model, !!filter.favorite, filter.ids, filter.limit])
  const drivers = new Map<StorageDriverKind, ReturnType<typeof storage>>()
  return rows.map(row => {
    const driver = drivers.get(row.storage_driver) ?? storage(config, row.storage_driver)
    drivers.set(row.storage_driver, driver)
    const expiry = row.favorite ? null : row.expires_at
    return {
      id: row.id, userId: user, rootId: row.root_id, parentId: row.parent_id, title: row.title, op: row.op,
      source: row.source, agentName: row.agent_name, family: row.family, model: row.model, modelName: row.model_name,
      imageUrl: driver.getPublicUrl(row.orig_key), thumbUrl: driver.getPublicUrl(row.thumb_key), ratio: row.ratio,
      favorite: row.favorite, createdAt: row.created_at.toISOString(), expiresAt: expiry?.toISOString() ?? null,
      daysLeft: expiry ? Math.max(0, Math.ceil((+expiry - Date.now()) / 86400000)) : null,
      channelTier: row.channel_tier, channelId: row.channel_id, cost: row.cost, params: row.params_summary,
      paramsJson: row.params_json, prompt: row.prompt, versionIndex: row.idx, versionCount: row.total, isDemo: row.is_demo
    }
  })
}

export async function detail(db: Db, user: string, id: string): Promise<AssetDetailResponse> {
  const asset = await ownedAsset(db, user, id)
  const versions = (await gallery(db, user, { rootId: asset.root_id })).reverse()
  return { asset: required(versions.find(a => a.id === id)), versions }
}

export function readImage(config: Config, row: FileRow, thumbnail = false) {
  return storage(config, row.storage_driver).getObject(thumbnail ? row.thumb_key : row.orig_key)
}
