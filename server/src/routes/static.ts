import { existsSync } from 'node:fs'
import { lstat, readFile } from 'node:fs/promises'
import { extname, join, posix, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { FastifyInstance, FastifyReply } from 'fastify'

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
}

function notFound(reply: FastifyReply) {
  return reply.code(404).send({ error: 'Not Found' })
}

async function regularFileWithoutSymlinks(distDir: string, candidate: string) {
  const parts = relative(distDir, candidate).split(sep).filter(Boolean)
  let current = distDir
  let info = await lstat(distDir)
  if (info.isSymbolicLink()) return undefined

  for (const [index, part] of parts.entries()) {
    current = join(current, part)
    info = await lstat(current)
    if (info.isSymbolicLink() || (index < parts.length - 1 && !info.isDirectory())) return undefined
  }

  return info.isFile() ? info : undefined
}

export function registerStaticRoutes(app: FastifyInstance): void {
  const distDir = process.env.WEB_DIST_DIR
    ? resolve(process.env.WEB_DIST_DIR)
    : resolve(fileURLToPath(new URL('../../../web/dist', import.meta.url)))
  if (process.env.SERVE_STATIC === 'false' || !existsSync(join(distDir, 'index.html'))) return

  app.setNotFoundHandler(async (req, reply) => {
    const pathname = req.url.split('?')[0] || '/'
    if ((req.method !== 'GET' && req.method !== 'HEAD') || /^\/(?:api|files|mcp)(?:\/|$)/.test(pathname)) {
      return notFound(reply)
    }

    let decodedPathname: string
    try {
      decodedPathname = decodeURIComponent(pathname)
    } catch {
      return reply.code(400).send({ error: 'Bad Request' })
    }
    if (/^[/](?:api|files|mcp)(?:[/]|$)/.test(decodedPathname)) return notFound(reply)

    const candidate = resolve(distDir, '.' + decodedPathname)
    if (candidate !== distDir && !candidate.startsWith(distDir + sep)) return notFound(reply)

    try {
      const info = await regularFileWithoutSymlinks(distDir, candidate)
      if (info) {
        const extension = extname(candidate).toLowerCase()
        const cacheControl = decodedPathname.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : extension === '.html' ? 'no-cache' : 'public, max-age=3600'
        reply.type(contentTypes[extension] || 'application/octet-stream')
          .header('Cache-Control', cacheControl).header('Content-Length', info.size)
        return req.method === 'HEAD' ? reply.send() : reply.send(await readFile(candidate))
      }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code || '')) throw error
    }

    if (/\.[a-zA-Z0-9]+$/.test(posix.basename(decodedPathname))) return notFound(reply)
    const indexPath = join(distDir, 'index.html')
    try {
      const info = await lstat(indexPath)
      if (!info.isFile() || info.isSymbolicLink()) return notFound(reply)
      reply.type('text/html; charset=utf-8').header('Cache-Control', 'no-cache').header('Content-Length', info.size)
      return req.method === 'HEAD' ? reply.send() : reply.send(await readFile(indexPath))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      return notFound(reply)
    }
  })
}
