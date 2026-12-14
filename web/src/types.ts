export type GlyphMotion = 'sway' | 'orbit' | 'pulse' | 'still'

export type GlyphKind =
  | 'text'
  | 'bulb'
  | 'bauble'
  | 'drop'
  | 'finial'
  | 'gem'
  | 'ribbon'
  | 'bell'
  | 'flake'
  | 'star'
  | 'sparkle'
  | 'heart'
  | 'cane'
  | 'mint'
  | 'gift'
  | 'pine'
  | 'holly'
  | 'icicle'
  | 'candle'
  | 'hat'
  | 'stocking'
  | 'cookie'
  | 'moon'
  | 'flower'
  | 'wreath'
  | 'note'
  | 'house'
  | 'bird'
  | 'mitten'
  | 'bead'
  | 'lantern'

export type Glyph = {
  id: string
  text: string
  x: number
  y: number
  size: number
  phase: number
  rot: number
  /** Radians around the tree. 0 = front, Math.PI = back */
  angle?: number
  color?: string
  motion?: GlyphMotion
  alpha?: number
  kind?: GlyphKind
  /** CSS font family for text glyphs. Empty means 고운돋움. */
  font?: string
  /** Text stroke amount, 0–1. Empty means a light stroke. */
  weight?: number
}

export const ORNAMENTS: { kind: Exclude<GlyphKind, 'text'>; label: string }[] = [
  { kind: 'bulb', label: '전구' },
  { kind: 'bauble', label: '볼' },
  { kind: 'drop', label: '물방울' },
  { kind: 'finial', label: '꼭지' },
  { kind: 'gem', label: '보석' },
  { kind: 'bead', label: '구슬' },
  { kind: 'ribbon', label: '리본' },
  { kind: 'bell', label: '종' },
  { kind: 'lantern', label: '등' },
  { kind: 'candle', label: '양초' },
  { kind: 'flake', label: '눈송이' },
  { kind: 'star', label: '별' },
  { kind: 'sparkle', label: '반짝이' },
  { kind: 'moon', label: '달' },
  { kind: 'heart', label: '하트' },
  { kind: 'flower', label: '꽃' },
  { kind: 'holly', label: '열매' },
  { kind: 'pine', label: '솔방울' },
  { kind: 'wreath', label: '리스' },
  { kind: 'icicle', label: '고드름' },
  { kind: 'cane', label: '지팡이' },
  { kind: 'mint', label: '사탕' },
  { kind: 'cookie', label: '쿠키' },
  { kind: 'gift', label: '선물' },
  { kind: 'hat', label: '모자' },
  { kind: 'stocking', label: '양말' },
  { kind: 'mitten', label: '장갑' },
  { kind: 'house', label: '집' },
  { kind: 'bird', label: '새' },
  { kind: 'note', label: '음표' },
]

const ORNAMENT_COLOR: Record<Exclude<GlyphKind, 'text'>, string> = {
  bulb: '#ffe08a',
  bauble: '#e24b4b',
  drop: '#9ec5e8',
  finial: '#e6c27a',
  gem: '#7dcea0',
  bead: '#e6c27a',
  ribbon: '#c23b4a',
  bell: '#e6c27a',
  lantern: '#c9842a',
  candle: '#f3e2b3',
  flake: '#f4f8ff',
  star: '#ffe39a',
  sparkle: '#fff6d0',
  moon: '#f3e2b3',
  heart: '#e24b4b',
  flower: '#c23b4a',
  holly: '#1f7a4d',
  pine: '#8d5a32',
  wreath: '#1f7a4d',
  icicle: '#e7f2fb',
  cane: '#e24b4b',
  mint: '#e24b4b',
  cookie: '#d4a574',
  gift: '#c23b4a',
  hat: '#c23b4a',
  stocking: '#8d2f3a',
  mitten: '#c23b4a',
  house: '#c9842a',
  bird: '#f2d6c2',
  note: '#3d6fbf',
}

export const GLYPH_FONTS: { label: string; family: string }[] = [
  { label: '돋움', family: 'Gowun Dodum' },
  { label: '고딕', family: 'Nanum Gothic' },
  { label: '명조', family: 'Nanum Myeongjo' },
  { label: '펜', family: 'Nanum Pen Script' },
  { label: '손글씨', family: 'Gaegu' },
  { label: '주아', family: 'Jua' },
  { label: '검은', family: 'Black Han Sans' },
  { label: '송명', family: 'Song Myung' },
  { label: '멜로디', family: 'Hi Melody' },
  { label: '감자', family: 'Gamja Flower' },
  { label: '동글', family: 'Dongle' },
  { label: '이야기', family: 'Poor Story' },
]

export const DEFAULT_GLYPH_FONT = 'Gowun Dodum'

export function defaultGlyphColor(kind: GlyphKind | undefined, text: string): string {
  if (!kind || kind === 'text') return text === '★' || text === '별' ? '#e6c27a' : '#fffaf3'
  return ORNAMENT_COLOR[kind]
}

export type FoliageMode = 'green' | 'lime' | 'mix' | 'custom'

export const FOLIAGE_GREEN = '#2c7a45'
export const FOLIAGE_LIME = '#c6e56e'

export type Experiments = {
  freePlace: boolean
  showSilhouette: boolean
  snow: boolean
  trail: boolean
}

export type CardPayload = {
  v: 1
  glyphs: Glyph[]
  to: string
  message: string
  from: string
  scatter: number
  sway: number
  sparkle: number
  ornamentGlow?: number
  experiments?: Partial<Experiments>
  foliage?: FoliageMode
  foliageColor?: string
  foliageMixA?: string
  foliageMixB?: string
  /** When true, recipients can start a new card from this tree's look. */
  allowRemix?: boolean
}

export type Step = 'decorate' | 'compose' | 'preview' | 'receive'

export const DEFAULT_EXPERIMENTS: Experiments = {
  freePlace: false,
  showSilhouette: true,
  snow: false,
  trail: false,
}

export const GLYPH_COLORS = [
  '#fffaf3',
  '#f3e2b3',
  '#e6c27a',
  '#c9842a',
  '#f7f7f5',
  '#d5dde8',
  '#9ec5e8',
  '#3d6fbf',
  '#d9b8e0',
  '#8d4d9a',
  '#f2d6c2',
  '#e89bb0',
  '#e24b4b',
  '#8d2f3a',
  '#b7e0c2',
  '#1f7a4d',
  '#7dcea0',
  '#0e3d32',
] as const
