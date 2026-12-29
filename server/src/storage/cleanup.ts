import type { Pool } from 'pg'
import { transaction, audit } from '../db/index.js'
import { readSettings, storage, type Config } from './index.js'
import type { StorageDriverKind } from '@prismforge/shared'

export async function deleteFiles(config: Config, asset: { storage_driver: StorageDriverKind, orig_key: string, thumb_key: string }) {
  const driver = storage(config, asset.storage_driver)
  await driver.deleteObject(asset.orig_key)
  await driver.deleteObject(asset.thumb_key)
}

export async function runTtlCleanup(pool: Pool, adminId: string | null = null, ip?: string) {
  const config = await readSettings(pool)
  let deletedCount = 0
  // A row lock serializes cleanup with favoriting. Retryable deletes tolerate a missing object.
  while (await transaction(pool, async db => {
    const { rows: [asset] } = await db.query(`SELECT * FROM assets WHERE NOT favorite AND deleted_at IS NULL
        AND expires_at IS NOT NULL AND expires_at < now() ORDER BY expires_at LIMIT 1 FOR UPDATE SKIP LOCKED`)
    if (!asset) return false
    await deleteFiles(config, asset)
    await db.query('UPDATE assets SET deleted_at=now() WHERE id=$1', [asset.id])
    await audit(db, adminId, 'ttl.delete', asset.id, '过期清理', ip)
    return true
  })) deletedCount++
  if (adminId) await audit(pool, adminId, 'storage.cleanup', null, String(deletedCount), ip)
  return { deletedCount }
}
