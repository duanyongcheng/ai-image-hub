import sharp from 'sharp'
import { SafetyBlockedError, UpstreamProviderError, upstream, type Request, type Output } from './common.js'

const png = (buffer: Buffer) => new Blob([new Uint8Array(buffer)], { type: 'image/png' })
async function editBody(fields: Record<string, string | number>, images: Buffer[], mask?: Buffer) {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value))
  for (const [index, image] of images.entries()) {
    const { data, info } = await sharp(image).toColourspace('srgb').ensureAlpha().png().toBuffer({ resolveWithObject: true })
    form.append(images.length > 1 ? 'image[]' : 'image', png(data), 'image-' + index + '.png')
    if (index === 0 && mask) {
      const { width, height } = info
      const alpha = await sharp(mask).resize(width, height, { fit: 'fill', kernel: 'nearest' })
        .ensureAlpha().extractChannel('alpha').raw().toBuffer()
      const pixels = Buffer.alloc(width * height * 4)
      for (let i = 0; i < alpha.length; i++) pixels[i * 4 + 3] = alpha[i] ? 0 : 255
      const inverted = await sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer()
      form.append('mask', png(inverted), 'mask.png')
    }
  }
  return form
}

interface Result {
  error?: { code?: string; type?: string; message?: string }
  data?: { b64_json?: string; url?: string }[]
}
export async function openai({ input, baseUrl, apiKey, count, images, mask }: Request): Promise<Output[]> {
  const edit = images.length > 0 || input.op !== 'create'
  const headers: Record<string, string> = { Authorization: 'Bearer ' + apiKey }
  if (!edit) headers['Content-Type'] = 'application/json'
  const base = baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '')
  const results: Output[] = []
  while (results.length < count) {
    const remaining = count - results.length
    const fields = {
      model: input.model, prompt: input.prompt, n: input.op === 'create' ? remaining : 1,
      size: input.size || '1024x1024', quality: input.quality || 'high', background: input.background || 'auto',
      output_format: input.format || 'png',
      ...(input.format && input.format !== 'png' && input.compression !== undefined ? { output_compression: input.compression } : {})
    }
    const res = await upstream(base + '/v1/images/' + (edit ? 'edits' : 'generations'), {
      method: 'POST', headers, body: edit ? await editBody(fields, images, mask) : JSON.stringify(fields)
    })
    const json = await res.json() as Result
    if (/moderation_blocked|content_policy_violation/i.test(JSON.stringify(json.error ?? ''))) throw new SafetyBlockedError()
    if (!res.ok) throw new UpstreamProviderError((json.error?.message || 'HTTP ' + res.status).slice(0, 240))
    if (!json.data?.length) throw new UpstreamProviderError('响应未返回图片')
    for (const item of json.data) {
      if (item.b64_json) { results.push({ data: Buffer.from(item.b64_json, 'base64') }); continue }
      if (item.url?.startsWith('data:')) {
        const match = /^data:[^;,]+;base64,(.*)$/s.exec(item.url)
        if (!match) throw new UpstreamProviderError('图片 data URL 无效')
        results.push({ data: Buffer.from(match[1], 'base64') }); continue
      }
      if (!item.url || !/^https?:\/\//.test(item.url)) throw new UpstreamProviderError('图片 URL 无效')
      const download = await upstream(item.url)
      if (!download.ok) throw new UpstreamProviderError('图片下载 HTTP ' + download.status)
      results.push({ data: Buffer.from(await download.arrayBuffer()) })
      if (results.length >= count) break
    }
  }
  return results.slice(0, count)
}
