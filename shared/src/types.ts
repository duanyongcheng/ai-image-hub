import type { ModelFamily } from './models.js'

export type UserRole = 'user' | 'admin'
export type StudioOp = 'create' | 'refine' | 'mask'
export type ChannelTier = 'system' | 'own'
export type AssetSource = 'web' | 'mcp'
export type ChannelKind = 'google' | 'vertex' | 'openai' | 'relay'
export type ChannelAuthMode = 'api_key' | 'service_account'
export type McpReturnMode = 'url' | 'preview'
export type StorageDriverKind = 'local' | 's3'

export interface UserDto {
  id: string
  email: string
  displayName: string
  role: UserRole
  credits: number
  mcpDefaultModel: string
  mcpReturnMode: McpReturnMode
  disabled: boolean
  createdAt: string
}

export interface AuthStatusResponse {
  user: UserDto | null
  openRegistration: boolean
  signupBonusCredits: number
}

export interface LoginRequest {
  email: string
  password: string
}

export interface RegisterRequest {
  email: string
  password: string
  displayName: string
}

export interface AuthSuccessResponse {
  user: UserDto
  token: string
}

export interface ModelOptionDto {
  id: string
  family: ModelFamily
  name: string
  price: number
  enabled: boolean
  isCustom?: boolean
}

export interface SystemChannelPublicDto {
  id: string
  name: string
  family: ModelFamily
  kind: ChannelKind
  kindLabel: string
  protocol: string
  status: 'online' | 'demo' | 'offline'
  latencyMs: number | null
  models: ModelOptionDto[]
}

export interface SystemChannelAdminDto {
  id: string
  name: string
  family: ModelFamily
  kind: ChannelKind
  authMode: ChannelAuthMode
  vertexProject: string
  vertexLocation: string
  baseUrl: string
  maskedKey: string
  hasKey: boolean
  isDemo: boolean
  enabled: boolean
  models: string[]
  latencyMs: number | null
  lastTestedAt: string | null
}

export interface UserChannelDto {
  id: string
  name: string
  kind: ChannelKind
  kindLabel: string
  authMode: ChannelAuthMode
  vertexProject: string
  vertexLocation: string
  hasKey: boolean
  baseUrl: string
  maskedKey: string
  families: ModelFamily[]
  customModels: string[]
  latencyMs: number | null
  lastTestedAt: string | null
  createdAt: string
}

export interface CreateUserChannelRequest {
  name: string
  kind: ChannelKind
  baseUrl: string
  apiKey: string
  authMode?: ChannelAuthMode
  vertexProject?: string
  vertexLocation?: string
  families: ModelFamily[]
  customModels?: string[]
}

export interface UpdateUserChannelRequest {
  name?: string
  kind?: ChannelKind
  baseUrl?: string
  apiKey?: string
  authMode?: ChannelAuthMode
  vertexProject?: string
  vertexLocation?: string
  families?: ModelFamily[]
  customModels?: string[]
}

export interface ChannelProbeResponse {
  ok: boolean
  latencyMs: number
  mode: 'live' | 'demo'
  message: string
}

export interface StudioCatalogResponse {
  systemChannels: SystemChannelPublicDto[]
  models: ModelOptionDto[]
  userChannels: UserChannelDto[]
  ttlDays: number
}

export interface AssetDto {
  id: string
  userId: string
  rootId: string
  parentId: string | null
  title: string
  op: StudioOp
  source: AssetSource
  agentName: string | null
  family: ModelFamily
  model: string
  modelName: string
  imageUrl: string
  thumbUrl: string
  ratio: string
  favorite: boolean
  createdAt: string
  expiresAt: string | null
  daysLeft: number | null
  channelTier: ChannelTier
  channelId: string | null
  cost: number
  params: string
  paramsJson: Record<string, unknown>
  prompt: string
  versionIndex?: number
  versionCount?: number
  isDemo?: boolean
}

export interface AssetDetailResponse {
  asset: AssetDto
  versions: AssetDto[]
}

export interface GenerateImageInput {
  op: StudioOp
  prompt: string
  family: ModelFamily
  model: string
  channelTier: ChannelTier
  userChannelId?: string
  systemChannelId?: string
  baseAssetId?: string
  referenceAssetIds?: string[]
  referenceImagesDataUrls?: string[]
  maskDataUrl?: string
  aspect?: string
  imageSize?: '1K' | '2K' | '4K'
  size?: string
  quality?: 'low' | 'medium' | 'high' | 'auto'
  format?: 'png' | 'webp' | 'jpeg'
  background?: 'auto' | 'opaque' | 'transparent'
  compression?: number
  count?: number
}

export interface GenerateImageResponse {
  assets: AssetDto[]
  activeAsset: AssetDto
  versions: AssetDto[]
  creditsCharged: number
  creditsRemaining: number
}

export interface PatTokenDto {
  id: string
  name: string
  prefix: string
  createdAt: string
  expiresAt: string | null
  lastUsedAt: string | null
}

export interface CreatePatTokenRequest {
  name: string
  expiresInDays: number | null
}

export interface CreatePatTokenResponse {
  token: PatTokenDto
  rawToken: string
}

export interface McpPreferencesDto {
  defaultModel: string
  returnMode: McpReturnMode
}

export interface McpTestCallRequest {
  tool: 'generate_image' | 'edit_image' | 'list_image_models' | 'get_asset' | 'search_assets'
  prompt?: string
  assetId?: string
  model?: string
  channelTier?: ChannelTier
}

export interface McpTestCallResponse {
  latencyMs: number
  requestJson: Record<string, unknown>
  responseJson: Record<string, unknown>
  createdAsset?: AssetDto
  creditsRemaining: number
}

export interface LedgerItemDto {
  id: string
  createdAt: string
  label: string
  model: string | null
  via: 'web' | 'mcp' | 'admin'
  channel: 'system' | 'own' | 'topup' | 'redeem' | 'adjust'
  delta: number
  balanceAfter: number
}

export interface GenerationLogDto {
  id: string
  createdAt: string
  userId: string
  userEmail?: string
  source: AssetSource
  agentName: string | null
  op: StudioOp
  family: ModelFamily
  model: string
  channelTier: ChannelTier
  latencyMs: number
  status: 'success' | 'failed' | 'safety_blocked'
  creditsCharged: number
  promptPreview: string
  errorMessage: string | null
  assetId: string | null
}

export interface AuditLogDto {
  id: string
  createdAt: string
  userId: string | null
  userEmail?: string
  action: string
  target: string | null
  detail: string
  ip: string | null
}

export interface WalletOverviewResponse {
  credits: number
  ledger: LedgerItemDto[]
  generationLogs: GenerationLogDto[]
  auditLogs: AuditLogDto[]
}

export interface RedeemRequest {
  code: string
}

export interface RedeemResponse {
  creditsAdded: number
  creditsRemaining: number
  label: string
}

export interface S3ConfigDto {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey?: string
  hasSecretKey?: boolean
  publicBaseUrl: string
  forcePathStyle: boolean
}

export interface PlatformSettingsAdminDto {
  openRegistration: boolean
  signupBonusCredits: number
  ttlDays: number
  maskPrivatePrompts: boolean
  storageDriver: StorageDriverKind
  localStoragePath: string
  s3: S3ConfigDto
}

export interface AdminOverviewResponse {
  metrics: {
    onlineChannels: number
    totalChannels: number
    totalUsers: number
    totalAssets: number
    totalCreditsCirculating: number
    todayCreditsUsed: number
    storageBytes: number
  }
  systemChannels: SystemChannelAdminDto[]
  pricing: ModelOptionDto[]
  settings: PlatformSettingsAdminDto
}

export interface AdminUserDto {
  id: string
  email: string
  displayName: string
  role: UserRole
  credits: number
  assetCount: number
  disabled: boolean
  createdAt: string
}

export interface RedeemCodeAdminDto {
  id: string
  code: string
  credits: number
  maxUses: number
  usedCount: number
  note: string | null
  expiresAt: string | null
  createdAt: string
}

export interface BatchCreateRedeemCodesRequest {
  credits: number
  count: number
  maxUsesPerCode?: number
  prefix?: string
  note?: string
  expiresInDays?: number | null
}
