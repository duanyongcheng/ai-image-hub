import { createSign } from 'node:crypto'
import sharp from 'sharp'
import { sha256 } from '../lib/crypto.js'
import { SafetyBlockedError, UpstreamProviderError, upstream, type Request, type Endpoint, type Output } from './common.js'

export function geminiHeaders({ baseUrl, apiKey }: Endpoint) {
  const hostname = new URL(baseUrl).hostname.toLowerCase()
  const googleApi = hostname === 'googleapis.com' || hostname.endsWith('.googleapis.com')
  const headers: Record<string, string> = { 'x-goog-api-key': apiKey }
  if (!googleApi) headers.Authorization = 'Bearer ' + apiKey
  return headers
}
interface Part { inlineData?: { mimeType: string; data: string }; thoughtSignature?: string }
interface Result { blockReason?: string; promptFeedback?: { blockReason?: string }; error?: { message?: string }; candidates?: { finishReason?: string; content?: { parts?: Part[] } }[] }
interface ServiceAccount { client_email?: string; private_key?: string; project_id?: string; token_uri?: string }
interface Token { value: string; expiresAt: number }
const tokenCache = new Map<string, Token>()
export function clearVertexTokenCache() { tokenCache.clear() }
const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
const locationOf = (endpoint: Endpoint) => endpoint.vertexLocation?.trim() || 'global'
function parseServiceAccount(secret: string): ServiceAccount {
  let account: ServiceAccount
  try { account = JSON.parse(secret) as ServiceAccount } catch { throw new UpstreamProviderError() }
  if (!account.client_email || !account.private_key || !/PRIVATE KEY/.test(account.private_key)) throw new UpstreamProviderError()
  return account
}
async function serviceAccountToken(secret: string) {
  const account = parseServiceAccount(secret)
  const key = sha256(account.client_email + ':' + account.private_key)
  const cached = tokenCache.get(key)
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value
  const iat = Math.floor(Date.now() / 1000)
  const header = encoded({ alg: 'RS256', typ: 'JWT' })
  const payload = encoded({ iss: account.client_email, sub: account.client_email, aud: account.token_uri || 'https://oauth2.googleapis.com/token', scope: 'https://www.googleapis.com/auth/cloud-platform', iat, exp: iat + 3600 })
  const input = header + '.' + payload
  const signer = createSign('RSA-SHA256')
  signer.update(input)
  const assertion = input + '.' + signer.sign(account.private_key!, 'base64url')
  const response = await upstream(account.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString()
  })
  const json = await response.json() as { access_token?: string; expires_in?: number }
  if (!response.ok || !json.access_token) throw new UpstreamProviderError()
  tokenCache.set(key, { value: json.access_token, expiresAt: Date.now() + Number(json.expires_in || 3600) * 1000 })
  return json.access_token
}
function normalizedBase(baseUrl: string) { return baseUrl.replace(/\/+$/, '').replace(/\/(?:v1beta1|v1beta)$/, '') }
export function vertexHost(endpoint: Endpoint, location = locationOf(endpoint)) {
  const base = normalizedBase(endpoint.baseUrl)
  if (base === 'https://aiplatform.googleapis.com' && location && location !== 'global') return 'https://' + location + '-aiplatform.googleapis.com'
  return base
}
export async function resolveVertex(endpoint: Endpoint) {
  const account = endpoint.authMode === 'service_account' ? parseServiceAccount(endpoint.apiKey) : undefined
  const project = endpoint.vertexProject?.trim() || account?.project_id?.trim() || ''
  const location = locationOf(endpoint)
  if (endpoint.authMode === 'service_account' && !project) throw new UpstreamProviderError()
  const host = vertexHost(endpoint, location)
  const headers: Record<string, string> = endpoint.authMode === 'service_account' ? { Authorization: 'Bearer ' + await serviceAccountToken(endpoint.apiKey) } : { 'x-goog-api-key': endpoint.apiKey }
  return { host, project, location, headers }
}
export async function vertexUrl(endpoint: Endpoint, model: string, action: 'generateContent' | 'countTokens') {
  const resolved = await resolveVertex(endpoint)
  const path = resolved.project
    ? '/v1beta1/projects/' + encodeURIComponent(resolved.project) + '/locations/' + encodeURIComponent(resolved.location) + '/publishers/google/models/' + encodeURIComponent(model) + ':' + action
    : '/v1beta1/publishers/google/models/' + encodeURIComponent(model) + ':' + action
  return { ...resolved, url: resolved.host + path }
}
export async function gemini(request: Request) {
  const { input, baseUrl, images, mask, count } = request
  const parts: (Part | { text: string })[] = []
  for (const image of mask ? [...images, mask] : images) {
    const { format } = await sharp(image).metadata()
    parts.push({ inlineData: { mimeType: 'image/' + format, data: image.toString('base64') } })
  }
  parts.push({ text: (mask ? 'Edit the first image only in the painted area of the final mask. Preserve everything else. ' : '') + input.prompt })
  const body = JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: input.aspect || '1:1', imageSize: input.imageSize } } })
  const vertex = request.kind === 'vertex' ? await vertexUrl(request, input.model, 'generateContent') : undefined
  const url = vertex?.url || normalizedBase(baseUrl) + '/v1beta/models/' + encodeURIComponent(input.model) + ':generateContent'
  const headers = vertex?.headers || geminiHeaders(request)
  const results: Output[] = []
  while (results.length < count) {
    const res = await upstream(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body })
    const json = await res.json() as Result
    const candidates = json.candidates ?? []
    const reasons = [json.blockReason, json.promptFeedback?.blockReason, ...candidates.map(c => c.finishReason)]
    if (reasons.some(reason => /SAFETY|PROHIBITED_CONTENT/.test(reason || ''))) throw new SafetyBlockedError()
    if (!res.ok) throw new UpstreamProviderError((json.error?.message || 'HTTP ' + res.status).slice(0, 240))
    const previous = results.length
    for (const candidate of candidates) {
      const candidateParts = candidate.content?.parts ?? []
      const signature = candidateParts.find(p => p.thoughtSignature)?.thoughtSignature
      for (const part of candidateParts) if (part.inlineData?.data) results.push({ data: Buffer.from(part.inlineData.data, 'base64'), thoughtSignature: part.thoughtSignature ?? signature })
    }
    if (previous === results.length) throw new UpstreamProviderError()
  }
  return results.slice(0, count)
}
