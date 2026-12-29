import type { ModelFamily } from './models.js'

export interface CalculateUnitCreditsInput {
  channelTier: 'system' | 'own'
  basePrice: number
  family: ModelFamily
  imageSize?: '1K' | '2K' | '4K'
  quality?: 'low' | 'medium' | 'high' | 'auto'
}

export function calculateUnitCredits(input: CalculateUnitCreditsInput): number {
  if (input.channelTier === 'own') return 0

  let result = input.basePrice
  if (input.family === 'gemini' && input.imageSize === '4K') result *= 1.5
  if (input.family === 'openai') {
    const qualityMultiplier = { low: 0.5, medium: 0.75, high: 1, auto: 1 }[input.quality ?? 'high'] ?? 1
    result *= qualityMultiplier
  }

  return Math.max(0, Math.ceil(result))
}

export interface CalculateTotalCreditsInput extends CalculateUnitCreditsInput {
  op: 'create' | 'refine' | 'mask'
  count?: number
}

export function calculateTotalCredits(input: CalculateTotalCreditsInput): number {
  const unit = calculateUnitCredits(input)
  return unit * (input.op === 'create' ? (input.count ?? 1) : 1)
}

export interface DeriveRatioStringInput {
  family: ModelFamily
  aspect?: string
  size?: string
}

export function deriveRatioString({ family, aspect, size }: DeriveRatioStringInput): string {
  if (family === 'gemini') return (aspect ?? '1:1').replace(':', '/')
  if (size === '1024x1536') return '2/3'
  if (size === '1536x1024') return '3/2'
  return '1/1'
}

export interface FormatParamsSummaryInput {
  family: ModelFamily
  aspect?: string
  imageSize?: string
  size?: string
  quality?: string
}

export function formatParamsSummary({ family, aspect, imageSize, size, quality }: FormatParamsSummaryInput): string {
  if (family === 'gemini') return `${aspect ?? '1:1'} · ${imageSize ?? '2K'}`
  const sizeLabel = size === undefined || size === 'auto' ? '自动尺寸' : size.replace('x', '×')
  return `${sizeLabel} · ${quality ?? 'high'}`
}

export function deriveTitleFromPrompt(prompt: string): string {
  let title = (String(prompt).split(/[,.，。\n]/)[0] ?? '').trim()
  if (!title) return '未命名'
  if (title.length > 22) {
    title = title.slice(0, 22)
    const lastSpace = title.lastIndexOf(' ')
    if (lastSpace > 10) title = title.slice(0, lastSpace)
    title += '…'
  }
  return title
}
