import { z } from 'zod'
import type { FastifyRequest } from 'fastify'
import type { UserDto } from '@prismforge/shared'

declare module 'fastify' {
  interface FastifyRequest { user: UserDto }
}

export class HttpError extends Error {
  constructor(readonly statusCode: number, message: string) { super(message) }
}

export function required<T>(value: T | undefined | null, message = '记录不存在'): T {
  if (value == null) throw new HttpError(404, message)
  return value
}

export const name = z.string().trim().min(1).max(200)
export const family = z.enum(['gemini','openai'])
export const tier = z.enum(['system','own'])
export const idOf = (request: FastifyRequest) => z.object({ id: name }).parse(request.params).id
export const bearer = (request: FastifyRequest) => /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1]
export const baseUrl = z.string().trim().url().refine(value => {
  try {
    const u = new URL(value)
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password && !u.search && !u.hash
  } catch {
    return false
  }
}).transform(value => value.replace(/\/+$/, ''))
