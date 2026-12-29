import { randomUUID } from 'node:crypto'
import { mkdir, lstat, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { PlatformSettingsAdminDto, S3ConfigDto, StorageDriverKind } from '@prismforge/shared'
import type { Db } from '../db/index.js'
import { decrypt } from '../lib/crypto.js'

export interface StorageDriver {
  kind: StorageDriverKind
  putObject(key: string, data: Buffer, mime: string): Promise<void>
  getObject(key: string): Promise<Buffer>
  deleteObject(key: string): Promise<void>
  getPublicUrl(key: string): string
  testConnection(): Promise<void>
  getUsageBytes(): Promise<number>
}

const proxyUrl = (key: string) => (process.env.PUBLIC_BASE_URL || 'http://127.0.0.1:' + (process.env.PORT || 3001)).replace(/\/$/, '') + '/files/' + key
async function probe(driver: StorageDriver) {
  const key = 'probes/' + randomUUID()
  await driver.putObject(key, Buffer.from('probe'), 'text/plain')
  await driver.deleteObject(key)
}

export class LocalDiskStorageDriver implements StorageDriver {
  readonly kind = 'local'
  constructor(private root: string) {}
  private async file(key: string) {
    if (!/^(originals|thumbs|probes)\/[a-zA-Z0-9_-]+(?:\.[a-z0-9]+)?$/.test(key)) throw new Error('Invalid object key')
    const file = resolve(this.root, key)
    for (const path of [this.root, dirname(file), file]) {
      try {
        if ((await lstat(path)).isSymbolicLink()) throw new Error('Unexpected symlink')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    return file
  }
  async putObject(key: string, data: Buffer) {
    const file = await this.file(key)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, data)
  }
  async getObject(key: string) { return readFile(await this.file(key)) }
  async deleteObject(key: string) { await rm(await this.file(key), { force: true }) }
  getPublicUrl = proxyUrl
  testConnection() { return probe(this) }
  async getUsageBytes() {
    let total = 0
    for (const folder of ['originals', 'thumbs']) {
      const dir = join(this.root, folder)
      if (!(await lstat(dir, { throwIfNoEntry: false }))?.isDirectory()) continue
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.isFile()) total += (await lstat(join(dir, entry.name), { throwIfNoEntry: false }))?.size ?? 0
      }
    }
    return total
  }
}

export class S3StorageDriver implements StorageDriver {
  readonly kind = 's3'
  private client: S3Client
  constructor(private config: S3ConfigDto) {
    this.client = new S3Client({ region: config.region, endpoint: config.endpoint || undefined,
      forcePathStyle: config.forcePathStyle, credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey || '' } })
  }
  async putObject(Key: string, Body: Buffer, ContentType: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.config.bucket, Key, Body, ContentType, CacheControl: 'public,max-age=31536000,immutable' }))
  }
  async getObject(Key: string) {
    const { Body } = await this.client.send(new GetObjectCommand({ Bucket: this.config.bucket, Key }))
    if (!Body) throw new Error('Empty S3 object')
    return Buffer.from(await Body.transformToByteArray())
  }
  async deleteObject(Key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key }))
  }
  getPublicUrl(key: string) {
    return this.config.publicBaseUrl ? this.config.publicBaseUrl.replace(/\/$/, '') + '/' + key : proxyUrl(key)
  }
  async testConnection() {
    await this.client.send(new HeadBucketCommand({ Bucket: this.config.bucket }))
    await probe(this)
  }
  async getUsageBytes() {
    let total = 0
    for (const Prefix of ['originals/', 'thumbs/']) {
      let token: string | undefined
      do {
        const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.config.bucket, Prefix, ContinuationToken: token }))
        for (const item of page.Contents ?? []) total += item.Size ?? 0
        token = page.NextContinuationToken
      } while (token)
    }
    return total
  }
}

export async function readSettings(db: Db, lock = false) {
  const { rows: [row] } = await db.query('SELECT * FROM platform_settings WHERE id=1' + (lock ? ' FOR UPDATE' : ''))
  const settings: PlatformSettingsAdminDto = {
    openRegistration: row.open_registration, signupBonusCredits: row.signup_bonus_credits,
    ttlDays: row.ttl_days, maskPrivatePrompts: row.mask_private_prompts,
    storageDriver: row.storage_driver, localStoragePath: row.local_storage_path,
    s3: { endpoint: row.s3_endpoint, region: row.s3_region, bucket: row.s3_bucket, accessKeyId: row.s3_access_key_id,
      publicBaseUrl: row.s3_public_base_url, forcePathStyle: row.s3_force_path_style, hasSecretKey: !!row.s3_secret_encrypted }
  }
  return { settings, encrypted: row.s3_secret_encrypted as string | null }
}

export type Config = Awaited<ReturnType<typeof readSettings>>
export function storage({ settings, encrypted }: Config, kind = settings.storageDriver): StorageDriver {
  if (kind === 'local') return new LocalDiskStorageDriver(settings.localStoragePath)
  return new S3StorageDriver({ ...settings.s3, secretAccessKey: encrypted ? decrypt(encrypted) : '' })
}
