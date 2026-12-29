import { createDatabase } from './db/index.js'
import { migrate } from './db/migrations.js'
import { seed } from './db/seed.js'
import { createApp } from './routes/index.js'

for (const envPath of [new URL('../../.env', import.meta.url), new URL('../.env', import.meta.url)]) {
  try { process.loadEnvFile?.(envPath) } catch { /* ignore when .env is absent */ }
}

export async function buildServer() {
  const pool = createDatabase(process.env.DATABASE_URL || 'postgresql://prismforge:prismforge@127.0.0.1:5432/prismforge',
    process.env.DATABASE_SCHEMA || 'public')
  await migrate(pool)
  await seed(pool)
  const app = createApp(pool)
  return { pool, app }
}

if (import.meta.url === new URL(process.argv[1] ? 'file://' + process.argv[1] : '', 'file://').href) {
  const { pool, app } = await buildServer()
  const port = Number(process.env.PORT || 3001)
  await app.listen({ port, host: process.env.HOST || '127.0.0.1' })
  let closing = false
  const close = async () => { if (closing) return; closing = true; app.server.closeAllConnections?.(); await app.close(); await pool.end(); process.exit(0) }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
