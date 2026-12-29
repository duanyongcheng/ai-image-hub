import { createHash, createCipheriv, createDecipheriv, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
export const createPat = () => 'img_pat_' + randomBytes(20).toString('base64url')
export const sessionToken = () => randomBytes(32).toString('base64url')

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const hash = await derive(password, salt, 64) as Buffer
  return salt + ':' + hash.toString('hex')
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':')
  const actual = await derive(password, salt, 64) as Buffer
  const expected = Buffer.from(hash, 'hex')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

function encryptionKey() {
  const secret = process.env.ENCRYPTION_KEY
  if (!secret && process.env.NODE_ENV === 'production') throw new Error('ENCRYPTION_KEY required')
  return Buffer.from(sha256(secret || 'prismforge-local-development'), 'hex')
}

export function encrypt(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64')
}

export function decrypt(value: string) {
  const data = Buffer.from(value, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12))
  decipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
}

export function maskKey(key: string) {
  if (!key) return ''
  if (key.length <= 8) return '••••'
  return key.slice(0, key.startsWith('sk-') ? 3 : 4) + '••••' + key.slice(-4)
}

export function maskCredential(secret: string, authMode: 'api_key' | 'service_account' = 'api_key') {
  if (authMode === 'service_account') {
    try {
      const parsed = JSON.parse(secret) as { client_email?: unknown }
      if (typeof parsed.client_email === 'string' && parsed.client_email.trim()) return parsed.client_email.trim()
    } catch {
      // Fall back to the generic mask for malformed or legacy secrets.
    }
  }
  return maskKey(secret)
}
