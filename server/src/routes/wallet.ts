import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { audit, transaction, type Db } from '../db/index.js'
import { HttpError, name } from '../lib/http.js'

export async function logs(db: Db, user: string, admin = false) {
  const { rows: generationLogs } = await db.query(`SELECT g.id,g.created_at AS "createdAt",g.user_id AS "userId",
    u.email AS "userEmail",source,agent_name AS "agentName",op,family,model,channel_tier AS "channelTier",
    latency_ms AS "latencyMs",status,credits_charged AS "creditsCharged",error_message AS "errorMessage",asset_id AS "assetId",
    CASE WHEN mask_private_prompts AND channel_tier='own' AND user_id<>$1 THEN '[私有渠道提示词已脱敏]'
    ELSE left(prompt,200) END AS "promptPreview" FROM generation_logs g JOIN users u ON u.id=g.user_id
    CROSS JOIN platform_settings WHERE $2 OR user_id=$1 ORDER BY g.created_at DESC LIMIT 200`, [user, admin])
  const { rows: auditLogs } = await db.query(`SELECT a.id,a.created_at AS "createdAt",a.user_id AS "userId",
    u.email AS "userEmail",action,target,detail,ip FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id
    WHERE $2 OR user_id=$1 ORDER BY a.created_at DESC LIMIT 200`, [user, admin])
  return { generationLogs, auditLogs }
}

export function walletRoutes(app: FastifyInstance, pool: Pool) {
  app.get('/api/wallet', async req => {
    const { rows: ledger } = await pool.query(`SELECT id,created_at AS "createdAt",label,model,via,channel,delta,
      balance_after AS "balanceAfter" FROM credit_ledger WHERE user_id=$1 ORDER BY created_at DESC LIMIT 200`, [req.user.id])
    return { credits: req.user.credits, ledger, ...await logs(pool, req.user.id) }
  })
  app.post('/api/wallet/redeem', req => transaction(pool, async db => {
    const { code } = z.object({ code: name.toUpperCase() }).parse(req.body)
    const user = req.user.id
    const { rows: [item] } = await db.query(`UPDATE redeem_codes SET used_count=used_count+1 WHERE code=$1
      AND used_count<max_uses AND (expires_at IS NULL OR expires_at>now()) RETURNING *`, [code])
    if (!item) throw new HttpError(400, '兑换码无效、已用完或已过期')
    const usage = await db.query('INSERT INTO redeem_code_usages(code_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [item.id, user])
    if (!usage.rowCount) throw new HttpError(409, '已兑换该兑换码')
    const { rows: [account] } = await db.query('UPDATE users SET credits=credits+$2 WHERE id=$1 RETURNING credits', [user, item.credits])
    const label = item.note || '兑换积分'
    await db.query(`INSERT INTO credit_ledger(user_id,label,via,channel,delta,balance_after)
      VALUES($1,$2,'web','redeem',$3,$4)`, [user, label, item.credits, account.credits])
    await audit(db, user, 'wallet.redeem', item.id, String(item.credits), req.ip)
    return { creditsAdded: item.credits, creditsRemaining: account.credits, label }
  }))
}
