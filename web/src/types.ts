export type GlyphMotion = 'sway' | 'orbit' | 'pulse' | 'still'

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
}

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
  experiments?: Partial<Experiments>
}

export type Step = 'decorate' | 'compose' | 'preview' | 'receive'

export const DEFAULT_EXPERIMENTS: Experiments = {
  freePlace: false,
  showSilhouette: true,
  snow: false,
  trail: false,
}

export const GLYPH_COLORS = [
  '#efe6d6',
  '#e6c27a',
  '#f2d6c2',
  '#b8d4c8',
  '#d9b8e0',
  '#9ec5e8',
] as const
