import type { ChannelProbeResponse, ModelFamily } from '@prismforge/shared'
import { SafetyBlockedError, UpstreamProviderError, upstream, type Endpoint, type Request } from './common.js'
import { gemini, geminiHeaders, vertexUrl } from './gemini.js'
import { openai } from './openai.js'
import { demo } from './demo.js'

export async function generate(request: Request, isDemo: boolean) {
  try {
    if (isDemo || request.baseUrl === 'demo://local') return await demo(request)
    return await (request.input.family === 'gemini' ? gemini(request) : openai(request))
  } catch (error) {
    if (error instanceof SafetyBlockedError) throw error
    if (error instanceof UpstreamProviderError) throw error
    throw new UpstreamProviderError()
  }
}

export async function probe(endpoint: Endpoint, family: ModelFamily, demo: boolean): Promise<ChannelProbeResponse> {
  const start = Date.now()
  if (demo || endpoint.baseUrl === 'demo://local') return { ok: true, latencyMs: 0, mode: 'demo', message: '本地演示' }
  try {
    if (family === 'gemini' && endpoint.kind === 'vertex') {
      const target = await vertexUrl(endpoint, 'gemini-2.5-flash', 'countTokens')
      const headers: Record<string, string> = { ...target.headers, 'Content-Type': 'application/json' }
      const res = await upstream(target.url, { method: 'POST', headers,
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'ping' }] }] }), signal: AbortSignal.timeout(10000) })
      const text = await res.text()
      if (res.ok) return { ok: true, mode: 'live', latencyMs: Date.now() - start, message: 'HTTP ' + res.status }
      return { ok: false, mode: 'live', latencyMs: Date.now() - start, message: 'HTTP ' + res.status + (text ? ' · ' + text.slice(0, 200) : '') }
    }
    const google = family === 'gemini'
    const base = endpoint.baseUrl.replace(/\/+$/, '').replace(/\/v1beta$/, '').replace(/\/v1$/, '')
    const res = await upstream(base + (google ? '/v1beta/models' : '/v1/models'), {
      headers: google ? geminiHeaders(endpoint) : { Authorization: 'Bearer ' + endpoint.apiKey }, signal: AbortSignal.timeout(10000)
    })
    const text = await res.text()
    return { ok: res.ok, mode: 'live', latencyMs: Date.now() - start, message: 'HTTP ' + res.status + (!res.ok && text ? ' · ' + text.slice(0, 200) : '') }
  } catch {
    return { ok: false, mode: 'live', latencyMs: Date.now() - start, message: '连接失败' }
  }
}
