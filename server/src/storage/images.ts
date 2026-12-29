import sharp from 'sharp'
import { HttpError } from '../lib/http.js'
import type { StorageDriver } from './index.js'

export const sharpOptions = { limitInputPixels: 32 * 1024 * 1024 }
export async function decodeUpload(url: string) {
  const match = /^data:image\/(png|webp|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(url)
  if (!match) throw new HttpError(400, '需要有效的图片 Data URL')
  try {
    const input = sharp(Buffer.from(match[2], 'base64'), sharpOptions)
    const { format } = await input.metadata()
    if (!['png','jpeg','webp'].includes(format)) throw new Error()
    return await input.rotate().png().toBuffer()
  } catch { throw new HttpError(400, '图片无效或尺寸过大') }
}

async function thumbnail(original: Buffer) {
  let size = 640
  let quality = 78
  for (;;) {
    const data = await sharp(original, sharpOptions).resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality }).toBuffer()
    if (data.length <= 140 * 1024) return data
    if (quality > 30) quality -= 12
    else size = Math.floor(size * 0.75)
  }
}

export async function persistImage(driver: StorageDriver, id: string, data: Buffer) {
  const input = sharp(data, sharpOptions)
  const { format } = await input.metadata()
  if (!['png', 'jpeg', 'webp'].includes(format)) throw new Error('Unsupported format')
  const { data: original, info } = await input.rotate().toFormat(format, { quality: 96 }).toBuffer({ resolveWithObject: true })
  const thumb = await thumbnail(original)
  const origKey = 'originals/' + id + '.' + info.format
  const thumbKey = 'thumbs/' + id + '.webp'
  const mimeType = 'image/' + info.format
  try {
    await driver.putObject(origKey, original, mimeType)
    await driver.putObject(thumbKey, thumb, 'image/webp')
  } catch (error) {
    await discard(driver, [origKey, thumbKey])
    throw error
  }
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
  const divisor = gcd(info.width, info.height)
  return { origKey, thumbKey, mimeType, ratio: info.width / divisor + '/' + info.height / divisor }
}

export async function discard(driver: StorageDriver, keys: string[]) {
  await Promise.allSettled(keys.map(key => driver.deleteObject(key)))
}
