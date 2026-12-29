import { Pool, type PoolClient } from 'pg'

export const defaultConnection = 'postgresql://prismforge:prismforge@127.0.0.1:5432/prismforge'
export type Db = Pool | PoolClient

export function createDatabase(connectionString: string, schemaName = 'public') {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schemaName)) throw new Error('Invalid schema name')
  return new Pool({ connectionString, ...(schemaName === 'public' ? {} : { options: '-c search_path=' + schemaName }) })
}

export async function transaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function audit(db: Db, userId: string | null, action: string, target: string | null,
  detail = '', ip?: string) {
  await db.query('INSERT INTO audit_logs(user_id,action,target,detail,ip) VALUES($1,$2,$3,$4,$5)',
    [userId, action, target, detail, ip])
}
