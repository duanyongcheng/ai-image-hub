import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import type { UserDto } from '@prismforge/shared'
import { audit, transaction } from '../db/index.js'
import { hashPassword, sessionToken, sha256, verifyPassword } from '../lib/crypto.js'
import { bearer, HttpError, name } from '../lib/http.js'

export const userFields = `u.id,u.email,u.display_name AS "displayName",u.role,u.credits,
  u.mcp_default_model AS "mcpDefaultModel",u.mcp_return_mode AS "mcpReturnMode",u.disabled,u.created_at AS "createdAt"`
const credentials = z.object({ email: z.string().trim().toLowerCase().email().max(320), password: z.string().min(1).max(1024) })
const registration = credentials.extend({ displayName: name, password: z.string().min(6).max(1024) })
const tokenOf = (req: FastifyRequest) => bearer(req) ?? req.cookies.pf_session

export async function sessionUser(pool: Pool, req: FastifyRequest) {
  const token = tokenOf(req)
  if (!token) return null
  const { rows } = await pool.query<UserDto>(`SELECT ${userFields} FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE token_hash=$1 AND expires_at>now() AND NOT u.disabled`, [sha256(token)])
  return rows[0] ?? null
}

export function authRoutes(app: FastifyInstance, pool: Pool) {
  app.get('/api/auth/status', async req => {
    const { rows: [row] } = await pool.query('SELECT open_registration,signup_bonus_credits FROM platform_settings')
    return { user: await sessionUser(pool, req), openRegistration: row.open_registration, signupBonusCredits: row.signup_bonus_credits }
  })
  for (const action of ['login','register']) {
    app.post('/api/auth/' + action, async (req, reply) => {
      const token = sessionToken()
      const user = await transaction(pool, async db => {
        let id: string
        if (action === 'register') {
          const { rows: [policy] } = await db.query('SELECT * FROM platform_settings FOR SHARE')
          if (!policy.open_registration) throw new HttpError(403, '注册已关闭')
          const { email, password, displayName } = registration.parse(req.body)
          const { rows: [row] } = await db.query(`INSERT INTO users(email,password_hash,display_name,credits)
            VALUES($1,$2,$3,$4) RETURNING id`, [email, await hashPassword(password), displayName, policy.signup_bonus_credits])
          id = row.id
          await db.query(`INSERT INTO credit_ledger(user_id,label,via,channel,delta,balance_after)
            VALUES($1,'注册赠送','web','topup',$2,$2)`, [id, policy.signup_bonus_credits])
        } else {
          const { email, password } = credentials.parse(req.body)
          const { rows: [row] } = await db.query('SELECT id,password_hash,disabled FROM users WHERE email=$1', [email])
          if (!row || !await verifyPassword(password, row.password_hash)) throw new HttpError(401, '邮箱或密码错误')
          if (row.disabled) throw new HttpError(403, '账号已停用')
          id = row.id
        }
        await db.query(`INSERT INTO sessions(token_hash,user_id,expires_at,ip,user_agent)
          VALUES($1,$2,now()+interval '30 days',$3,$4)`, [sha256(token), id, req.ip, req.headers['user-agent']])
        await audit(db, id, 'auth.' + action, id, '', req.ip)
        return (await db.query<UserDto>(`SELECT ${userFields} FROM users u WHERE id=$1`, [id])).rows[0]
      })
      reply.setCookie('pf_session', token, { httpOnly: true, sameSite: 'lax', path: '/',
        secure: process.env.PUBLIC_BASE_URL?.startsWith('https://') ?? false, maxAge: 30 * 86400 })
      return { user, token }
    })
  }
  app.patch('/api/auth/profile', async req => {
    const { displayName } = z.object({ displayName: name.max(100) }).parse(req.body)
    const { rows: [user] } = await pool.query<UserDto>(
      `UPDATE users u SET display_name=$2 WHERE u.id=$1 RETURNING ${userFields}`,
      [req.user.id, displayName]
    )
    await audit(pool, req.user.id, 'auth.profile', req.user.id, displayName, req.ip)
    return { user }
  })
  app.post('/api/auth/logout', async (req, reply) => {
    await pool.query('DELETE FROM sessions WHERE token_hash=$1', [sha256(tokenOf(req) || '')])
    reply.clearCookie('pf_session', { path: '/' })
    return { ok: true }
  })
}
