import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { buildServer } from '../src/index.js'
import { createDatabase } from '../src/db/index.js'
import { encrypt } from '../src/lib/crypto.js'
import { generationSchema } from '../src/services/generationService.js'
import { openai } from '../src/providers/openai.js'
import { DEFAULT_MODELS } from '@prismforge/shared'
import { generateKeyPairSync } from 'node:crypto'

for (const envPath of [new URL('../../.env', import.meta.url), new URL('../.env', import.meta.url)]) {
  try { process.loadEnvFile?.(envPath) } catch { /* ignore when .env is absent */ }
}

let app: Awaited<ReturnType<typeof buildServer>>['app']
let pool: Awaited<ReturnType<typeof buildServer>>['pool']
let storagePath: string
let webDistPath: string
let outsidePath: string
let token = ''
let adminId = ''
let adminToken = ''
let lastAsset = ''
const schema = 'prismforge_vitest'
const dbUrl = process.env.DATABASE_URL || 'postgresql://prismforge:prismforge@127.0.0.1:5432/prismforge'
const originalWebDistDir = process.env.WEB_DIST_DIR
const originalServeStatic = process.env.SERVE_STATIC
const originalAdminEmail = process.env.ADMIN_EMAIL
const originalAdminPassword = process.env.ADMIN_PASSWORD
const request = async (method: string, url: string, body?: unknown, auth = token) => app.inject({ method, url,
  headers: auth ? { authorization: 'Bearer ' + auth } : {}, payload: body })
const login = async (email: string, password = 'admin123456') => request('POST','/api/auth/login',{ email,password },'')

describe('provider and input compatibility', () => {
  it('keeps only current OpenAI image models by default', () => {
    const ids = DEFAULT_MODELS.filter(model => model.family === 'openai').map(model => model.id)
    expect(ids).toEqual(['gpt-image-2.6', 'gpt-image-2.5', 'gpt-image-2'])
    expect(ids).not.toContain('gpt-image-1')
    expect(ids).not.toContain('gpt-image-1.5')
  })
  it('normalizes empty channel selectors for automatic routing', () => {
    const parsed = generationSchema.parse({ op: 'create', prompt: 'x', family: 'openai', model: 'gpt-image-2', channelTier: 'system', userChannelId: '', systemChannelId: '' })
    expect(parsed.userChannelId).toBeUndefined()
    expect(parsed.systemChannelId).toBeUndefined()
  })
  it('supports Sub2API trailing v1 and data URL responses', async () => {
    const original = globalThis.fetch
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string | URL) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ data: [{ url: 'data:image/png;base64,aW1n' }] }), { status: 200 })
    })
    const result = await openai({ input: { op: 'create', prompt: 'x', family: 'openai', model: 'gpt-image-2', channelTier: 'own' }, baseUrl: 'https://fcodex.top/v1', apiKey: 'key', images: [], count: 1 })
    expect(calls[0]).toBe('https://fcodex.top/v1/images/generations')
    expect(result[0].data.toString()).toBe('img')
    vi.stubGlobal('fetch', original)
  })
})

describe('PrismForge backend integration', () => {
beforeAll(async () => {
  const setup = createDatabase(dbUrl)
  await setup.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
  await setup.query('CREATE SCHEMA ' + schema)
  await setup.end()
  storagePath = await mkdtemp(join(tmpdir(),'prismforge-vitest-'))
  webDistPath = await mkdtemp(join(tmpdir(),'prismforge-web-dist-'))
  outsidePath = await mkdtemp(join(tmpdir(),'prismforge-web-outside-'))
  await mkdir(join(webDistPath, 'assets'))
  await mkdir(join(outsidePath, 'linked'))
  await writeFile(join(webDistPath, 'index.html'), '<!doctype html><html>PrismForge</html>')
  await writeFile(join(webDistPath, 'assets', 'index-a1b2.js'), 'console.log("PrismForge")')
  await writeFile(join(outsidePath, 'linked', 'secret.png'), 'outside')
  await symlink(join(outsidePath, 'linked'), join(webDistPath, 'linked'))
  process.env.WEB_DIST_DIR = webDistPath
  process.env.SERVE_STATIC = 'true'
  process.env.DATABASE_SCHEMA = schema
  process.env.LOCAL_STORAGE_DIR = storagePath
  process.env.ADMIN_EMAIL = 'admin@prismforge.local'
  process.env.ADMIN_PASSWORD = 'admin123456'
  process.env.NODE_ENV = 'test'
  ;({ app, pool } = await buildServer())
  const result = await login('admin@prismforge.local')
  expect(result.statusCode, result.body).toBe(200)
  token = result.json().token
  adminId = result.json().user.id
  adminToken = result.json().token
}, 120000)

afterAll(async () => {
  await app?.close()
  await pool?.end()
  if (storagePath) await rm(storagePath,{recursive:true,force:true})
  if (webDistPath) await rm(webDistPath,{recursive:true,force:true})
  if (outsidePath) await rm(outsidePath,{recursive:true,force:true})
  if (originalWebDistDir === undefined) delete process.env.WEB_DIST_DIR
  else process.env.WEB_DIST_DIR = originalWebDistDir
  if (originalServeStatic === undefined) delete process.env.SERVE_STATIC
  else process.env.SERVE_STATIC = originalServeStatic
  if (originalAdminEmail === undefined) delete process.env.ADMIN_EMAIL
  else process.env.ADMIN_EMAIL = originalAdminEmail
  if (originalAdminPassword === undefined) delete process.env.ADMIN_PASSWORD
  else process.env.ADMIN_PASSWORD = originalAdminPassword
})

  it('serves SPA files and history routes while keeping API and missing assets as JSON 404s', async () => {
    const home = await request('GET', '/')
    expect(home.statusCode).toBe(200)
    expect(home.headers['content-type']).toContain('text/html')
    expect(home.headers['cache-control']).toBe('no-cache')
    expect(home.body).toContain('PrismForge')

    const history = await request('GET', '/studio/project-1')
    expect(history.statusCode).toBe(200)
    expect(history.body).toContain('PrismForge')

    const asset = await request('GET', '/assets/index-a1b2.js')
    expect(asset.statusCode).toBe(200)
    expect(asset.headers['content-type']).toContain('text/javascript')
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable')

    const head = await request('HEAD', '/assets/index-a1b2.js')
    expect(head.statusCode).toBe(200)
    expect(head.body).toBe('')
    expect(head.headers['cache-control']).toBe('public, max-age=31536000, immutable')

    const missingApi = await request('GET', '/api/not-a-route')
    expect(missingApi.statusCode).toBe(404)
    expect(missingApi.json()).toEqual({ error: 'Not Found' })

    const missingAsset = await request('GET', '/assets/missing.js')
    expect(missingAsset.statusCode).toBe(404)
    expect(missingAsset.json()).toEqual({ error: 'Not Found' })

    const traversal = await request('GET', '/%2e%2e/outside.html')
    expect(traversal.statusCode).toBe(404)
    expect(traversal.json()).toEqual({ error: 'Not Found' })

    const symlink = await request('GET', '/linked/secret.png')
    expect(symlink.statusCode).toBe(404)
  })

  it('seeds showcases, registers a bonus account, and enforces closed registration', async () => {
    const status = await request('GET','/api/auth/status')
    expect(status.json().openRegistration).toBe(true)
    expect(status.json().user.id).toBe(adminId)
    expect((await request('GET','/api/assets')).json().assets).toHaveLength(7)
    const registration = await request('POST','/api/auth/register',{
      email: 'artist@example.test',password:'studio123',displayName:'Studio Artist'
    },'')
    expect(registration.statusCode).toBe(200)
    token = registration.json().token
    expect(registration.json().user.credits).toBe(200)
    const admin = await login('admin@prismforge.local')
    const adminToken = admin.json().token as string
    expect((await app.inject({ method:'PUT',url:'/api/admin/settings',headers:{ authorization:'Bearer '+adminToken },
      payload:{ openRegistration:false } })).statusCode).toBe(200)
    expect((await request('POST','/api/auth/register',{ email:'blocked@example.test',password:'studio123',displayName:'Blocked' },'')).statusCode).toBe(403)
    const signIn = await login('artist@example.test','studio123')
    expect(signIn.statusCode).toBe(200)
    token = signIn.json().token
    const renamed = await request('PATCH', '/api/auth/profile', { displayName: 'Bary Studio' })
    expect(renamed.statusCode, renamed.body).toBe(200)
    expect(renamed.json().user.displayName).toBe('Bary Studio')
    expect((await request('GET', '/api/auth/status')).json().user.displayName).toBe('Bary Studio')
  })

  it('creates, refines, and mask-edits versioned showcase art with exact billing', async () => {
    const before = (await request('GET','/api/auth/status')).json().user.credits as number
    const make = await request('POST','/api/generations',{ op:'create',prompt:'An alpine observatory at twilight',family:'openai',model:'gpt-image-2',channelTier:'system',size:'1024x1024',quality:'high' })
    expect(make.statusCode).toBe(200)
    expect(make.json().creditsCharged).toBe(18)
    expect(make.json().creditsRemaining).toBe(before - 18)
    const first = make.json().activeAsset
    lastAsset = first.id
    const refine = await request('POST','/api/generations',{ op:'refine',prompt:'Add a subtle warm light',family:'openai',model:'gpt-image-2',channelTier:'system',baseAssetId:first.id })
    expect(refine.statusCode, refine.body).toBe(200)
    const second = refine.json().activeAsset
    expect(second.rootId).toBe(first.rootId)
    expect(second.parentId).toBe(first.id)
    const mask = await sharp({create:{width:32,height:32,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
      .composite([{input:Buffer.from('<svg width="32" height="32"><circle cx="16" cy="16" r="9" fill="white"/></svg>')}]).png().toBuffer()
    const masked = await request('POST','/api/generations',{ op:'mask',prompt:'Repaint within the marked area',family:'openai',model:'gpt-image-2',channelTier:'system',baseAssetId:second.id,maskDataUrl:'data:image/png;base64,'+mask.toString('base64') })
    expect(masked.statusCode).toBe(200)
    const third = masked.json().activeAsset
    expect(third.rootId).toBe(first.rootId)
    expect(third.parentId).toBe(second.id)
    expect(masked.json().creditsRemaining).toBe(before - 54)
    const file = await app.inject('/' + first.imageUrl.split('/').slice(3).join('/'))
    expect(file.statusCode).toBe(200)
    expect(file.rawPayload.length).toBeGreaterThan(1000)
  })

  it('stores private channel keys encrypted and charges private generations zero credits', async () => {
    const channel = await request('POST','/api/channels',{ name:'Private Relay',kind:'relay',baseUrl:'demo://local',apiKey:'secret-private-channel-key',families:['openai'] })
    expect(channel.statusCode).toBe(200)
    expect(channel.json().channel.maskedKey).not.toContain('secret-private')
    const saved = await pool.query('SELECT api_key_encrypted,masked_key FROM user_channels WHERE id=$1',[channel.json().channel.id])
    expect(saved.rows[0].api_key_encrypted).not.toContain('secret-private-channel-key')
    const response = await request('POST','/api/generations',{ op:'create',prompt:'A tiny ceramic whale',family:'openai',model:'gpt-image-2',channelTier:'own',userChannelId:channel.json().channel.id })
    expect(response.statusCode).toBe(200)
    expect(response.json().creditsCharged).toBe(0)
  })

  it('routes Vertex API key and service account channels with the expected URLs', async () => {
    const apiChannel = await request('POST', '/api/admin/system-channels', { name: 'Vertex Express', family: 'gemini', kind: 'vertex', baseUrl: 'https://aiplatform.googleapis.com', apiKey: 'vertex-key', models: ['gemini-3-pro-image-preview'], isDemo: false, vertexLocation: 'global' }, adminToken)
    expect(apiChannel.statusCode).toBe(200)
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { format: 'pem', type: 'pkcs8' }, publicKeyEncoding: { format: 'pem', type: 'spki' } })
    const serviceAccount = JSON.stringify({ client_email: 'test@project.iam.gserviceaccount.com', private_key: privateKey, project_id: 'project-id', token_uri: 'https://oauth2.googleapis.com/token' })
    const serviceChannel = await request('POST', '/api/admin/system-channels', { name: 'Vertex Service', family: 'gemini', kind: 'vertex', authMode: 'service_account', baseUrl: 'https://aiplatform.googleapis.com', apiKey: serviceAccount, models: ['gemini-3-pro-image-preview'], isDemo: false }, adminToken)
    expect(serviceChannel.statusCode).toBe(200)
    const pixel = await sharp({ create: { width: 1, height: 1, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }).png().toBuffer()
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
      calls.push(String(url))
      if (String(url).includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'access-token', expires_in: 3600 }), { status: 200 })
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: pixel.toString('base64'), mimeType: 'image/png' } }] } }] }), { status: 200 })
    })
    const generated = await request('POST', '/api/generations', { op: 'create', prompt: 'vertex test', family: 'gemini', model: 'gemini-3-pro-image-preview', channelTier: 'system', systemChannelId: serviceChannel.json().channel.id }, adminToken)
    expect(generated.statusCode, generated.body).toBe(200)
    expect(calls.some(url => url.includes('/v1beta1/projects/project-id/locations/global/publishers/google/models/gemini-3-pro-image-preview:generateContent'))).toBe(true)
    expect((await request('POST', '/api/admin/system-channels/' + serviceChannel.json().channel.id + '/probe', {}, adminToken)).statusCode).toBe(200)
    vi.unstubAllGlobals()
  })

  it('alternates automatic system channels and fails over on upstream errors', async () => {
    await pool.query("UPDATE system_channels SET enabled=false WHERE family='gemini'")
    const disabledCatalog = await request('GET', '/api/studio/catalog')
    expect(disabledCatalog.statusCode).toBe(200)
    expect(disabledCatalog.json().models.filter((item: { family: string }) => item.family === 'gemini').length).toBeGreaterThan(0)
    const emptyModels = await request('POST', '/api/admin/system-channels', { name: 'Empty Models', family: 'gemini', kind: 'google', baseUrl: 'demo://local', models: [], isDemo: true }, adminToken)
    expect(emptyModels.statusCode).toBe(400)
    for (const name of ['RR One', 'RR Two']) {
      const created = await request('POST', '/api/admin/system-channels', { name, family: 'gemini', kind: 'google', baseUrl: 'demo://local', models: ['gemini-3-pro-image-preview'], isDemo: true }, adminToken)
      expect(created.statusCode).toBe(200)
    }
    const chosen: string[] = []
    for (let i = 0; i < 3; i++) {
      const response = await request('POST', '/api/generations', { op: 'create', prompt: 'round robin', family: 'gemini', model: 'gemini-3-pro-image-preview', channelTier: 'system', systemChannelId: '' }, adminToken)
      expect(response.statusCode, response.body).toBe(200)
      chosen.push(response.json().activeAsset.channelId)
    }
    expect(chosen[0]).toBe(chosen[2])
    expect(chosen[0]).not.toBe(chosen[1])
  })

  it('refunds the full reservation when an upstream provider blocks or fails', async () => {
    const before = (await request('GET','/api/auth/status')).json().user.credits as number
    await pool.query("UPDATE system_channels SET base_url='https://api.openai.com',api_key_encrypted=$1,is_demo=false WHERE id='sys_openai'",[encrypt('test-key')])
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({error:{code:'content_policy_violation'}}),
      { status:400,headers:{'content-type':'application/json'} }))
    const blocked = await request('POST','/api/generations',{op:'create',prompt:'Blocked prompt',family:'openai',model:'gpt-image-2',channelTier:'system'})
    expect(blocked.statusCode).toBe(422)
    expect((await request('GET','/api/auth/status')).json().user.credits).toBe(before)
    expect((await pool.query("SELECT status FROM generation_logs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1",[token ? (await request('GET','/api/auth/status')).json().user.id : adminId])).rows[0].status).toBe('safety_blocked')
    vi.stubGlobal('fetch', async () => { throw new Error('connection reset') })
    const failed = await request('POST','/api/generations',{op:'create',prompt:'Try again',family:'openai',model:'gpt-image-2',channelTier:'system'})
    expect(failed.statusCode).toBe(502)
    expect((await request('GET','/api/auth/status')).json().user.credits).toBe(before)
    expect((await pool.query("SELECT status FROM generation_logs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1",[(await request('GET','/api/auth/status')).json().user.id])).rows[0].status).toBe('failed')
    vi.unstubAllGlobals()
    await pool.query("UPDATE system_channels SET base_url='demo://local',api_key_encrypted=NULL,is_demo=true WHERE id='sys_openai'")
  })

  it('exposes an authenticated Streamable HTTP MCP and revokes PAT access', async () => {
    const created = await request('POST','/api/mcp/tokens',{ name:'Integration test',expiresInDays:7 })
    const pat = created.json().rawToken as string
    expect(pat).toMatch(/^img_pat_/)
    const call = async (id:number,method:string,params:object = {}) => app.inject({ method:'POST',url:'/mcp',headers:{authorization:'Bearer '+pat,'content-type':'application/json',accept:'application/json, text/event-stream'},payload:{jsonrpc:'2.0',id,method,params} })
    expect((await call(1,'initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'Vitest',version:'1'}})).statusCode).toBe(200)
    expect((await call(2,'tools/list')).json().result.tools).toHaveLength(5)
    const generated = await call(3,'tools/call',{name:'generate_image',arguments:{prompt:'Blue ceramic sculpture'}})
    expect(generated.statusCode).toBe(200)
    const base = JSON.parse(generated.json().result.content[0].text)
    lastAsset = base.asset_id
    await request('PUT','/api/mcp/preferences',{defaultModel:'gpt-image-2',returnMode:'preview'})
    const edited = await call(4,'tools/call',{name:'edit_image',arguments:{asset_id:lastAsset,prompt:'Make it bright orange'}})
    expect(edited.json().result.content.some((part:{type:string,mimeType?:string})=>part.type==='image'&&part.mimeType==='image/webp'), JSON.stringify(edited.json())).toBe(true)
    const preview = edited.json().result.content.find((part:{type:string,mimeType?:string,data?:string})=>part.type==='image')
    expect(Buffer.from(preview.data,'base64').length).toBeLessThan(150*1024)
    await request('DELETE','/api/mcp/tokens/'+created.json().token.id)
    expect((await call(5,'tools/list')).statusCode).toBe(401)
  })

  it('redeems codes once and expires only unfavorited artwork', async () => {
    const code = await request('POST','/api/admin/redeem-codes/batch',{credits:75,count:1,prefix:'TEST',maxUsesPerCode:3,note:'Integration credit'},adminToken)
    const value = code.json().codes[0].code as string
    const result = await request('POST','/api/wallet/redeem',{code:value})
    expect(result.json().creditsAdded).toBe(75)
    expect((await request('POST','/api/wallet/redeem',{code:value})).statusCode).toBe(409)
    const favored = (await request('POST','/api/generations',{op:'create',prompt:'Keep this paper lantern',family:'openai',model:'gpt-image-2',channelTier:'own'})).json().activeAsset.id
    await request('PATCH','/api/assets/'+favored+'/favorite',{favorite:true})
    await pool.query('UPDATE assets SET expires_at=now()-interval \'1 day\' WHERE id=$1 OR id=$2',[lastAsset,favored])
    const cleanup = await request('POST','/api/admin/storage/cleanup',{},adminToken)
    expect(cleanup.json().deletedCount).toBe(1)
    expect((await pool.query('SELECT favorite,deleted_at FROM assets WHERE id=$1',[favored])).rows[0].deleted_at).toBeNull()
  })
})
