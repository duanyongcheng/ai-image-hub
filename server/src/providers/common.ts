import type { ChannelAuthMode, ChannelKind, GenerateImageInput } from '@prismforge/shared'
import { HttpError } from '../lib/http.js'

export class SafetyBlockedError extends HttpError {
  readonly status = 'safety_blocked'
  constructor() { super(422, '安全策略阻止了本次生成，未扣费') }
}
export class UpstreamProviderError extends HttpError {
  readonly status = 'failed'
  constructor(detail = '') { super(502, detail ? '上游图像服务失败或超时，未扣费 · ' + detail : '上游图像服务失败或超时，未扣费') }
}
export interface Endpoint {
  baseUrl: string
  apiKey: string
  kind?: ChannelKind
  authMode?: ChannelAuthMode
  vertexProject?: string
  vertexLocation?: string
  models?: string[]
}
export interface Request extends Endpoint {
  input: GenerateImageInput
  images: Buffer[]
  mask?: Buffer
  count: number
}
export interface Output { data: Buffer; thoughtSignature?: string }

export async function upstream(url: string, init: RequestInit = {}) {
  return fetch(url, { redirect: 'error', signal: AbortSignal.timeout(120000), ...init })
}
