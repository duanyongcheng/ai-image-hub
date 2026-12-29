export type ModelFamily = 'gemini' | 'openai'

export interface ModelDefinition {
  id: string
  family: ModelFamily
  name: string
  defaultPrice: number
}

export const FAMILY_NAMES: Record<ModelFamily, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI GPT Image',
}

export const PROTOCOL_ENDPOINTS: Record<ModelFamily, string> = {
  gemini: 'Google /v1beta · generateContent',
  openai: 'OpenAI /v1/images',
}

export const DEFAULT_MODELS: readonly ModelDefinition[] = [
  { id: 'gemini-3-pro-image-preview', family: 'gemini', name: 'Gemini 3 Pro Image', defaultPrice: 14 },
  { id: 'gemini-nano-banana-3', family: 'gemini', name: 'Nano Banana 3', defaultPrice: 10 },
  { id: 'gemini-3.1-flash-image', family: 'gemini', name: 'Gemini 3.1 Flash Image', defaultPrice: 8 },
  { id: 'gemini-2.5-flash-image', family: 'gemini', name: 'Gemini 2.5 Flash Image', defaultPrice: 6 },
  { id: 'gpt-image-2.6', family: 'openai', name: 'GPT Image 2.6', defaultPrice: 22 },
  { id: 'gpt-image-2.5', family: 'openai', name: 'GPT Image 2.5', defaultPrice: 20 },
  { id: 'gpt-image-2', family: 'openai', name: 'GPT Image 2', defaultPrice: 18 },
]

export const GEMINI_ASPECTS = ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16'] as const
export const EXTENDED_GEMINI_ASPECTS = ['1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9'] as const
export const GEMINI_IMAGE_SIZES = ['1K', '2K', '4K'] as const
export const OPENAI_SIZES = [
  { value: 'auto', label: '自动' },
  { value: '1024x1024', label: '1024 × 1024' },
  { value: '1536x1024', label: '1536 × 1024 横版' },
  { value: '1024x1536', label: '1024 × 1536 竖版' },
] as const
export const OPENAI_QUALITIES = ['low', 'medium', 'high', 'auto'] as const
export const OPENAI_FORMATS = ['png', 'webp', 'jpeg'] as const
export const OPENAI_BACKGROUNDS = ['auto', 'opaque', 'transparent'] as const
export const GENERATION_COUNTS = [1, 2, 4] as const

export interface Palette {
  id: string
  name: string
  desc: string
  dark: readonly [string, string, string, string]
  light: readonly [string, string, string, string]
}

export const PALETTES: readonly Palette[] = [
  { id: 'graphite', name: '石墨', desc: '中性灰 + 反白按钮（原方案）', dark: ['#121315', '#191a1d', '#353538', '#f1f1f3'], light: ['#e9e9ec', '#f6f6f7', '#c9c9cc', '#17181a'] },
  { id: 'vermilion', name: '朱砂', desc: '墨黑底 + 印章红，偏东方', dark: ['#141210', '#1b1816', '#38332e', '#e24a2e'], light: ['#ebe5d9', '#f6f2ea', '#d3cbbb', '#c8381f'] },
  { id: 'safelight', name: '暗房', desc: '暖黑 + 安全灯琥珀', dark: ['#120e0b', '#1a1410', '#3a2f26', '#ffa23a'], light: ['#ece4da', '#f7f1e9', '#d5c8b6', '#c76a00'] },
  { id: 'mint', name: '薄荷', desc: '深青灰 + 薄荷绿，清爽', dark: ['#0c1314', '#121b1c', '#2c3a3c', '#5ee0c0'], light: ['#e4eeed', '#f1f7f6', '#c5d6d4', '#0f8f78'] },
  { id: 'glacier', name: '冰川', desc: '蓝灰 + 天空蓝，冷静专业', dark: ['#0e131b', '#141a24', '#2e3644', '#5aa2ff'], light: ['#e6ecf4', '#f3f6fb', '#c8d2e0', '#1f6feb'] },
  { id: 'dusk', name: '暮光', desc: '深紫 + 淡紫，柔和', dark: ['#12101c', '#181525', '#332e48', '#b69cff'], light: ['#ece8f4', '#f6f3fb', '#d0c9e0', '#6a49e0'] },
]
