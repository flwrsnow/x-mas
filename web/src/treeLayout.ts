import { defaultGlyphColor, type Glyph, type GlyphKind } from './types'

/** Layered fir tiers (normalized). Keep in sync with treeView.drawSilhouette */
export const TREE_TIERS = [
  { y0: 0.07, y1: 0.33, half0: 0.035, half1: 0.2 },
  { y0: 0.26, y1: 0.55, half0: 0.09, half1: 0.3 },
  { y0: 0.48, y1: 0.76, half0: 0.15, half1: 0.4 },
] as const

export const TRUNK = { y0: 0.76, y1: 0.9, half: 0.055 } as const

export function treeHalfAt(y: number): number {
  for (const tier of TREE_TIERS) {
    if (y >= tier.y0 && y <= tier.y1) {
      return halfAt(y, tier.y0, tier.y1, tier.half0, tier.half1)
    }
  }
  if (y >= TRUNK.y0 && y <= TRUNK.y1) return TRUNK.half
  let nearest: (typeof TREE_TIERS)[number] = TREE_TIERS[0]
  let dist = Infinity
  for (const tier of TREE_TIERS) {
    const d = y < tier.y0 ? tier.y0 - y : y - tier.y1
    if (d >= 0 && d < dist) {
      dist = d
      nearest = tier
    }
  }
  const yClamp = Math.min(nearest.y1, Math.max(nearest.y0, y))
  return halfAt(yClamp, nearest.y0, nearest.y1, nearest.half0, nearest.half1)
}

function halfAt(y: number, y0: number, y1: number, half0: number, half1: number) {
  const t = (y - y0) / (y1 - y0)
  return half0 + (half1 - half0) * t
}

export function isInsideTree(x: number, y: number): boolean {
  for (const tier of TREE_TIERS) {
    if (y >= tier.y0 && y <= tier.y1) {
      const half = halfAt(y, tier.y0, tier.y1, tier.half0, tier.half1)
      if (Math.abs(x - 0.5) <= half) return true
    }
  }
  if (y >= TRUNK.y0 && y <= TRUNK.y1) {
    return Math.abs(x - 0.5) <= TRUNK.half
  }
  return false
}

export function clampToTree(x: number, y: number): { x: number; y: number } {
  const cy = Math.min(TRUNK.y1 - 0.01, Math.max(TREE_TIERS[0].y0 + 0.01, y))

  let bestHalf = 0.05
  let found = false
  for (const tier of TREE_TIERS) {
    if (cy >= tier.y0 && cy <= tier.y1) {
      bestHalf = halfAt(cy, tier.y0, tier.y1, tier.half0, tier.half1)
      found = true
      break
    }
  }
  if (!found && cy >= TRUNK.y0) {
    bestHalf = TRUNK.half
    found = true
  }
  if (!found) {
    // between tiers: use nearest tier width
    bestHalf = 0.22
  }
  return {
    x: Math.min(0.5 + bestHalf, Math.max(0.5 - bestHalf, x)),
    y: cy,
  }
}

export function clampToStage(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.min(0.96, Math.max(0.04, x)),
    y: Math.min(0.96, Math.max(0.04, y)),
  }
}

export function resolvePos(
  x: number,
  y: number,
  freePlace: boolean,
): { x: number; y: number; valid: boolean } {
  if (freePlace) {
    const p = clampToStage(x, y)
    return { ...p, valid: true }
  }
  const valid = isInsideTree(x, y)
  return { ...(valid ? { x, y } : clampToTree(x, y)), valid }
}

export function seedBaseGlyphs(): Glyph[] {
  const words = ['·', '·', '★', 'love', '·', 'noel', '·', '★', '·', 'merry', '·', '별', '·']
  const glyphs: Glyph[] = []
  words.forEach((text, i) => {
    const y = 0.12 + (i / words.length) * 0.58
    let half = 0.12
    for (const tier of TREE_TIERS) {
      if (y >= tier.y0 && y <= tier.y1) {
        half = halfAt(y, tier.y0, tier.y1, tier.half0, tier.half1) * 0.72
        break
      }
    }
    const side = i % 2 === 0 ? -1 : 1
    const x = 0.5 + side * half * (0.35 + (i % 3) * 0.18)
    glyphs.push({
      id: `seed-${i}`,
      text,
      x: Math.min(0.92, Math.max(0.08, x)),
      y,
      size: text.length <= 1 ? 0.9 : 0.7,
      phase: Math.random() * Math.PI * 2,
      rot: (Math.random() - 0.5) * 12,
      angle: 0,
      color: defaultGlyphColor('text', text),
      motion: 'sway',
      alpha: 1,
    })
  })
  return glyphs
}

export function createGlyph(
  text: string,
  pos: { x: number; y: number },
  freePlace = false,
  angle = 0,
  kind: GlyphKind = 'text',
): Glyph {
  const trimmed = text.trim()
  const resolved = resolvePos(pos.x, pos.y, freePlace)
  const shape = kind !== 'text'
  return {
    id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: trimmed,
    x: resolved.x,
    y: resolved.y,
    size: shape ? 1 : trimmed.length <= 1 ? 1 : trimmed.length <= 4 ? 0.85 : 0.7,
    phase: Math.random() * Math.PI * 2,
    rot: (Math.random() - 0.5) * 16,
    angle,
    color: defaultGlyphColor(kind, trimmed),
    motion: 'sway',
    alpha: 1,
    kind,
  }
}

export function wrapAngle(a: number): number {
  const t = ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
  return t
}

export function facingAmount(glyphAngle: number, viewRotation: number): number {
  return Math.cos(wrapAngle(glyphAngle - viewRotation))
}

export function faceLabel(viewRotation: number): string {
  const a = Math.abs(wrapAngle(viewRotation))
  if (a < Math.PI * 0.25) return '앞면'
  if (a > Math.PI * 0.75) return '뒷면'
  return '옆면'
}
