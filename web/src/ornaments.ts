import type { GlyphKind } from './types'

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '').trim()
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6)
  const v = Number.parseInt(full, 16)
  if (Number.isNaN(v)) return [230, 194, 122]
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

function mix(a: string, b: string, t: number) {
  const [ar, ag, ab] = rgb(a)
  const [br, bg, bb] = rgb(b)
  const c = (x: number, y: number) => Math.round(x + (y - x) * t)
  return `rgb(${c(ar, br)},${c(ag, bg)},${c(ab, bb)})`
}

function metal(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  g.addColorStop(0, '#6b471c')
  g.addColorStop(0.34, '#fff6d4')
  g.addColorStop(0.6, '#e4be74')
  g.addColorStop(1, '#5a3c16')
  return g
}

function glass(ctx: CanvasRenderingContext2D, r: number, color: string) {
  const g = ctx.createRadialGradient(-r * 0.4, -r * 0.46, r * 0.02, r * 0.06, r * 0.08, r)
  g.addColorStop(0, mix(color, '#ffffff', 0.5))
  g.addColorStop(0.09, color)
  g.addColorStop(0.74, color)
  g.addColorStop(1, mix(color, '#140e0a', 0.34))
  return g
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function glint(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.6)
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  roundRect(ctx, 0, 0, r * 0.3, r * 0.15, r * 0.05)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.38)'
  roundRect(ctx, r * 0.07, r * 0.18, r * 0.07, r * 0.13, r * 0.03)
  ctx.fill()
  ctx.restore()
}

/** Gold hanger: loop, ridged cap. Base sits near y = -0.9r. */
function goldCap(ctx: CanvasRenderingContext2D, r: number) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#f0d7a2'
  ctx.lineWidth = Math.max(0.8, r * 0.07)
  ctx.beginPath()
  ctx.ellipse(0, -r * 1.28, r * 0.15, r * 0.18, 0, Math.PI * 0.08, Math.PI * 0.92, true)
  ctx.stroke()
  ctx.fillStyle = metal(ctx, -r * 0.3, -r * 0.9, r * 0.3, -r * 1.2)
  ctx.beginPath()
  ctx.moveTo(-r * 0.18, -r * 0.86)
  ctx.lineTo(-r * 0.28, -r * 1.1)
  ctx.quadraticCurveTo(0, -r * 1.22, r * 0.28, -r * 1.1)
  ctx.lineTo(r * 0.18, -r * 0.86)
  ctx.quadraticCurveTo(0, -r * 0.78, -r * 0.18, -r * 0.86)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(74, 42, 14, 0.4)'
  ctx.lineWidth = Math.max(0.45, r * 0.03)
  for (const x of [-0.1, 0.02, 0.12]) {
    ctx.beginPath()
    ctx.moveTo(r * x, -r * 0.84)
    ctx.lineTo(r * x * 1.25, -r * 1.1)
    ctx.stroke()
  }
  ctx.restore()
}

function starPath(ctx: CanvasRenderingContext2D, r: number, points = 5, inner = 0.4) {
  ctx.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / points
    const rad = i % 2 === 0 ? r : r * inner
    const x = Math.cos(ang) * rad
    const y = Math.sin(ang) * rad
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

function leaf(ctx: CanvasRenderingContext2D, r: number, spin: number, color: string) {
  ctx.save()
  ctx.rotate(spin)
  ctx.beginPath()
  ctx.moveTo(0, -r * 0.15)
  ctx.bezierCurveTo(r * 0.55, -r * 0.55, r * 0.7, r * 0.15, 0, r * 0.72)
  ctx.bezierCurveTo(-r * 0.7, r * 0.15, -r * 0.55, -r * 0.55, 0, -r * 0.15)
  ctx.fillStyle = color
  ctx.fill()
  ctx.strokeStyle = mix(color, '#062', 0.45)
  ctx.lineWidth = Math.max(0.6, r * 0.045)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, r * 0.55)
  ctx.stroke()
  ctx.restore()
}

/** Drawn at the origin. Caller has already translated and rotated. */
export function paintOrnament(
  ctx: CanvasRenderingContext2D,
  kind: GlyphKind,
  radius: number,
  color: string,
  t: number,
  phase: number,
) {
  const r = Math.max(2.5, radius)
  const tw = 0.75 + 0.25 * Math.sin(t * 3 + phase)
  ctx.save()
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  switch (kind) {
    case 'bulb': {
      ctx.beginPath()
      ctx.arc(0, r * 0.06, r * 0.9, 0, Math.PI * 2)
      ctx.fillStyle = glass(ctx, r, color)
      ctx.fill()
      glint(ctx, -r * 0.32, -r * 0.28, r)
      goldCap(ctx, r * 0.95)
      break
    }
    case 'bauble': {
      ctx.beginPath()
      ctx.arc(0, r * 0.04, r * 0.92, 0, Math.PI * 2)
      ctx.fillStyle = glass(ctx, r, color)
      ctx.fill()
      ctx.save()
      ctx.beginPath()
      ctx.arc(0, r * 0.04, r * 0.92, 0, Math.PI * 2)
      ctx.clip()
      ctx.strokeStyle = metal(ctx, -r, r * 0.1, r, r * 0.45)
      ctx.lineWidth = r * 0.14
      ctx.beginPath()
      ctx.ellipse(0, r * 0.22, r * 0.86, r * 0.26, 0, 0.15, Math.PI - 0.15)
      ctx.stroke()
      ctx.fillStyle = mix(color, '#fff', 0.55)
      for (const [x, y] of [
        [-0.28, -0.22],
        [0.22, -0.08],
        [-0.05, 0.42],
      ] as const) {
        ctx.beginPath()
        ctx.ellipse(r * x, r * y, r * 0.07, r * 0.05, 0.4, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
      glint(ctx, -r * 0.34, -r * 0.32, r * 0.9)
      goldCap(ctx, r * 0.95)
      break
    }
    case 'drop': {
      ctx.beginPath()
      ctx.moveTo(0, -r * 0.85)
      ctx.bezierCurveTo(r * 0.95, -r * 0.1, r * 0.7, r * 0.75, 0, r * 1.05)
      ctx.bezierCurveTo(-r * 0.7, r * 0.75, -r * 0.95, -r * 0.1, 0, -r * 0.85)
      ctx.fillStyle = glass(ctx, r, color)
      ctx.fill()
      glint(ctx, -r * 0.22, -r * 0.22, r * 0.75)
      ctx.save()
      ctx.translate(0, r * 0.08)
      goldCap(ctx, r * 0.72)
      ctx.restore()
      break
    }
    case 'finial': {
      ctx.beginPath()
      ctx.moveTo(0, -r * 1.05)
      ctx.bezierCurveTo(r * 0.62, -r * 0.45, r * 0.48, r * 0.35, r * 0.22, r * 0.85)
      ctx.lineTo(-r * 0.22, r * 0.85)
      ctx.bezierCurveTo(-r * 0.48, r * 0.35, -r * 0.62, -r * 0.45, 0, -r * 1.05)
      ctx.fillStyle = glass(ctx, r, color)
      ctx.fill()
      ctx.fillStyle = metal(ctx, -r * 0.3, r * 0.15, r * 0.3, r * 0.45)
      ctx.fillRect(-r * 0.28, r * 0.18, r * 0.56, r * 0.1)
      ctx.fillRect(-r * 0.24, r * 0.72, r * 0.48, r * 0.1)
      glint(ctx, -r * 0.12, -r * 0.45, r * 0.55)
      goldCap(ctx, r * 0.55)
      break
    }
    case 'gem': {
      const top = mix(color, '#fff', 0.16)
      const left = color
      const right = mix(color, '#140e0c', 0.35)
      ctx.beginPath()
      ctx.moveTo(0, -r)
      ctx.lineTo(-r * 0.72, -r * 0.22)
      ctx.lineTo(0, r * 0.08)
      ctx.closePath()
      ctx.fillStyle = top
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(-r * 0.72, -r * 0.22)
      ctx.lineTo(-r * 0.42, r * 0.9)
      ctx.lineTo(0, r * 0.08)
      ctx.closePath()
      ctx.fillStyle = left
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(r * 0.72, -r * 0.22)
      ctx.lineTo(r * 0.42, r * 0.9)
      ctx.lineTo(0, r * 0.08)
      ctx.closePath()
      ctx.fillStyle = right
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(0, -r)
      ctx.lineTo(r * 0.72, -r * 0.22)
      ctx.lineTo(0, r * 0.08)
      ctx.closePath()
      ctx.fillStyle = mix(color, '#fff', 0.08)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(-r * 0.42, r * 0.9)
      ctx.lineTo(0, r * 0.08)
      ctx.lineTo(r * 0.42, r * 0.9)
      ctx.closePath()
      ctx.fillStyle = mix(color, '#140e0c', 0.2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.lineWidth = Math.max(0.6, r * 0.04)
      ctx.beginPath()
      ctx.moveTo(0, -r * 0.72)
      ctx.lineTo(-r * 0.18, -r * 0.28)
      ctx.stroke()
      break
    }
    case 'ribbon': {
      const fold = mix(color, '#14080a', 0.32)
      const lit = mix(color, '#fff', 0.14)
      const loop = (sx: number) => {
        ctx.beginPath()
        ctx.ellipse(sx * r * 0.4, -r * 0.12, r * 0.46, r * 0.3, sx * -0.5, 0, Math.PI * 2)
        const g = ctx.createLinearGradient(sx * r, -r * 0.4, 0, r * 0.1)
        g.addColorStop(0, lit)
        g.addColorStop(0.55, color)
        g.addColorStop(1, fold)
        ctx.fillStyle = g
        ctx.fill()
        ctx.beginPath()
        ctx.ellipse(sx * r * 0.28, -r * 0.05, r * 0.16, r * 0.08, sx * -0.6, 0, Math.PI * 2)
        ctx.fillStyle = fold
        ctx.fill()
      }
      loop(-1)
      loop(1)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(-r * 0.12, r * 0.02)
      ctx.quadraticCurveTo(-r * 0.55, r * 0.45, -r * 0.42, r * 0.95)
      ctx.lineTo(-r * 0.12, r * 0.78)
      ctx.lineTo(0, r * 0.22)
      ctx.closePath()
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(r * 0.12, r * 0.02)
      ctx.quadraticCurveTo(r * 0.5, r * 0.5, r * 0.28, r)
      ctx.lineTo(r * 0.55, r * 0.82)
      ctx.lineTo(0, r * 0.22)
      ctx.closePath()
      ctx.fillStyle = fold
      ctx.fill()
      ctx.beginPath()
      ctx.arc(0, -r * 0.02, r * 0.16, 0, Math.PI * 2)
      ctx.fillStyle = metal(ctx, -r * 0.16, -r * 0.16, r * 0.16, r * 0.16)
      ctx.fill()
      break
    }
    case 'bell': {
      const g = ctx.createLinearGradient(-r * 0.4, -r, r * 0.7, r)
      g.addColorStop(0, mix(color, '#fff', 0.28))
      g.addColorStop(0.16, color)
      g.addColorStop(1, mix(color, '#1a1008', 0.38))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(-r * 0.62, -r * 0.05)
      ctx.quadraticCurveTo(-r * 0.95, r * 0.45, -r * 0.62, r * 0.62)
      ctx.lineTo(r * 0.62, r * 0.62)
      ctx.quadraticCurveTo(r * 0.95, r * 0.45, r * 0.62, -r * 0.05)
      ctx.quadraticCurveTo(0, -r * 1.05, -r * 0.62, -r * 0.05)
      ctx.fill()
      ctx.fillStyle = metal(ctx, -r, r * 0.55, r, r * 0.8)
      ctx.fillRect(-r * 0.78, r * 0.55, r * 1.56, r * 0.14)
      ctx.fillStyle = '#2a1c10'
      ctx.beginPath()
      ctx.ellipse(0, r * 0.48, r * 0.42, r * 0.12, 0, 0, Math.PI)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(0, r * 0.22, r * 0.12, 0, Math.PI * 2)
      ctx.fillStyle = metal(ctx, -r * 0.1, r * 0.1, r * 0.1, r * 0.35)
      ctx.fill()
      glint(ctx, -r * 0.28, -r * 0.35, r * 0.55)
      ctx.strokeStyle = '#f0d7a2'
      ctx.lineWidth = Math.max(0.8, r * 0.06)
      ctx.beginPath()
      ctx.ellipse(0, -r * 0.95, r * 0.1, r * 0.12, 0, Math.PI * 0.1, Math.PI * 0.9, true)
      ctx.stroke()
      break
    }
    case 'flake': {
      ctx.strokeStyle = mix(color, '#d5e6f5', 0.25)
      ctx.fillStyle = color
      ctx.lineWidth = Math.max(0.8, r * 0.07)
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(0, -r * 0.92)
        ctx.moveTo(0, -r * 0.42)
        ctx.lineTo(r * 0.2, -r * 0.62)
        ctx.moveTo(0, -r * 0.42)
        ctx.lineTo(-r * 0.2, -r * 0.62)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(0, -r * 0.98)
        ctx.lineTo(r * 0.1, -r * 0.78)
        ctx.lineTo(0, -r * 0.7)
        ctx.lineTo(-r * 0.1, -r * 0.78)
        ctx.closePath()
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.1, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'star': {
      starPath(ctx, r, 5, 0.42)
      const g = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r)
      g.addColorStop(0, mix(color, '#fff', 0.28))
      g.addColorStop(0.16, color)
      g.addColorStop(1, mix(color, '#2a1c08', 0.38))
      ctx.fillStyle = g
      ctx.fill()
      glint(ctx, -r * 0.12, -r * 0.22, r * 0.45)
      break
    }
    case 'sparkle': {
      ctx.globalAlpha *= 0.85 + 0.15 * tw
      ctx.fillStyle = color
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4)
        const long = i % 2 === 0
        const len = long ? r : r * 0.48
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(r * 0.07, -len * 0.35)
        ctx.lineTo(0, -len)
        ctx.lineTo(-r * 0.07, -len * 0.35)
        ctx.closePath()
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2)
      ctx.fillStyle = '#fff'
      ctx.fill()
      break
    }
    case 'heart': {
      ctx.beginPath()
      ctx.moveTo(0, r * 0.86)
      ctx.bezierCurveTo(-r * 1.2, r * 0.1, -r * 0.72, -r * 0.95, 0, -r * 0.32)
      ctx.bezierCurveTo(r * 0.72, -r * 0.95, r * 1.2, r * 0.1, 0, r * 0.86)
      ctx.fillStyle = glass(ctx, r, color)
      ctx.fill()
      glint(ctx, -r * 0.28, -r * 0.28, r * 0.6)
      break
    }
    case 'cane': {
      const hook = new Path2D()
      hook.arc(r * 0.12, -r * 0.42, r * 0.4, Math.PI * 0.98, Math.PI * 1.82)
      hook.lineTo(-r * 0.08, r * 0.98)
      ctx.lineCap = 'round'
      ctx.lineWidth = r * 0.42
      ctx.strokeStyle = '#f6f1ea'
      ctx.stroke(hook)
      ctx.strokeStyle = color
      ctx.setLineDash([r * 0.26, r * 0.26])
      ctx.lineDashOffset = r * 0.1
      ctx.stroke(hook)
      ctx.setLineDash([])
      break
    }
    case 'mint': {
      ctx.save()
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2)
      ctx.clip()
      for (let i = 0; i < 10; i++) {
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, r, (i * Math.PI) / 5, ((i + 1) * Math.PI) / 5)
        ctx.closePath()
        ctx.fillStyle = i % 2 === 0 ? color : '#f7f4ef'
        ctx.fill()
      }
      ctx.restore()
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'
      ctx.lineWidth = r * 0.06
      ctx.stroke()
      glint(ctx, -r * 0.28, -r * 0.32, r * 0.7)
      break
    }
    case 'gift': {
      const side = mix(color, '#14080a', 0.28)
      ctx.fillStyle = side
      ctx.beginPath()
      ctx.moveTo(r * 0.15, -r * 0.28)
      ctx.lineTo(r * 0.72, -r * 0.08)
      ctx.lineTo(r * 0.72, r * 0.72)
      ctx.lineTo(r * 0.15, r * 0.52)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = color
      roundRect(ctx, -r * 0.62, -r * 0.15, r * 0.78, r * 0.95, r * 0.06)
      ctx.fill()
      ctx.fillStyle = mix(color, '#fff', 0.18)
      ctx.beginPath()
      ctx.moveTo(-r * 0.62, -r * 0.15)
      ctx.lineTo(r * 0.15, -r * 0.42)
      ctx.lineTo(r * 0.72, -r * 0.08)
      ctx.lineTo(r * 0.15, r * 0.12)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = metal(ctx, -r * 0.1, -r, r * 0.2, r)
      ctx.fillRect(-r * 0.08, -r * 0.42, r * 0.14, r * 1.2)
      ctx.fillRect(-r * 0.62, r * 0.18, r * 1.34, r * 0.12)
      ctx.beginPath()
      ctx.ellipse(-r * 0.22, -r * 0.55, r * 0.24, r * 0.15, -0.5, 0, Math.PI * 2)
      ctx.ellipse(r * 0.22, -r * 0.55, r * 0.24, r * 0.15, 0.5, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'pine': {
      ctx.fillStyle = mix(color, '#140c08', 0.25)
      for (let row = 0; row < 5; row++) {
        const y = -r * 0.55 + row * r * 0.28
        const n = 3 + (row % 2)
        const spread = r * (0.22 + row * 0.1)
        for (let k = 0; k < n; k++) {
          const x = (k - (n - 1) / 2) * spread * 0.7
          ctx.beginPath()
          ctx.ellipse(x, y, r * 0.16, r * 0.2, (k - n / 2) * 0.3, 0, Math.PI * 2)
          ctx.fillStyle = k === Math.floor(n / 2) ? mix(color, '#fff', 0.2) : mix(color, '#140c08', 0.15 + row * 0.04)
          ctx.fill()
        }
      }
      ctx.beginPath()
      ctx.ellipse(0, r * 0.85, r * 0.12, r * 0.16, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#6a4424'
      ctx.fill()
      break
    }
    case 'holly': {
      leaf(ctx, r, -0.9, color)
      leaf(ctx, r, 0.15, mix(color, '#041', 0.2))
      leaf(ctx, r, 2.2, mix(color, '#fff', 0.12))
      for (const [x, y] of [
        [0, r * 0.15],
        [-r * 0.22, r * 0.32],
        [r * 0.18, r * 0.34],
      ] as const) {
        ctx.beginPath()
        ctx.arc(x, y, r * 0.14, 0, Math.PI * 2)
        ctx.fillStyle = glass(ctx, r * 0.4, '#d64545')
        ctx.fill()
        ctx.beginPath()
        ctx.arc(x - r * 0.04, y - r * 0.04, r * 0.04, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255,255,255,0.8)'
        ctx.fill()
      }
      break
    }
    case 'icicle': {
      const g = ctx.createLinearGradient(-r * 0.3, -r, r * 0.3, r)
      g.addColorStop(0, mix(color, '#fff', 0.42))
      g.addColorStop(0.28, color)
      g.addColorStop(1, mix(color, '#1a3040', 0.32))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(-r * 0.42, -r * 0.85)
      ctx.quadraticCurveTo(-r * 0.5, -r * 0.4, -r * 0.12, r * 0.15)
      ctx.quadraticCurveTo(-r * 0.02, r * 0.55, 0, r * 1.05)
      ctx.quadraticCurveTo(r * 0.08, r * 0.4, r * 0.36, -r * 0.2)
      ctx.quadraticCurveTo(r * 0.48, -r * 0.7, r * 0.28, -r * 0.9)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.beginPath()
      ctx.moveTo(-r * 0.16, -r * 0.7)
      ctx.lineTo(-r * 0.02, -r * 0.7)
      ctx.lineTo(-r * 0.06, r * 0.25)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'candle': {
      const wax = ctx.createLinearGradient(-r * 0.3, 0, r * 0.3, 0)
      wax.addColorStop(0, mix(color, '#fff', 0.12))
      wax.addColorStop(0.45, color)
      wax.addColorStop(1, mix(color, '#3a2814', 0.28))
      ctx.fillStyle = wax
      roundRect(ctx, -r * 0.26, -r * 0.28, r * 0.52, r * 1.15, r * 0.08)
      ctx.fill()
      ctx.fillStyle = mix(color, '#fff', 0.55)
      ctx.beginPath()
      ctx.ellipse(r * 0.16, r * 0.15, r * 0.07, r * 0.16, 0.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = metal(ctx, -r * 0.4, r * 0.7, r * 0.4, r * 0.95)
      roundRect(ctx, -r * 0.4, r * 0.72, r * 0.8, r * 0.16, r * 0.04)
      ctx.fill()
      ctx.fillStyle = `rgba(255, 170, 50, ${0.35 + tw * 0.35})`
      ctx.beginPath()
      ctx.ellipse(0, -r * 0.55, r * 0.16, r * 0.28, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = `rgba(255, 244, 210, ${0.8 + tw * 0.2})`
      ctx.beginPath()
      ctx.ellipse(0, -r * 0.5, r * 0.07, r * 0.16, 0, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'hat': {
      const g = ctx.createLinearGradient(-r * 0.2, -r, r * 0.6, r * 0.2)
      g.addColorStop(0, mix(color, '#fff', 0.1))
      g.addColorStop(0.35, color)
      g.addColorStop(1, mix(color, '#2a0c10', 0.32))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(-r * 0.2, r * 0.18)
      ctx.quadraticCurveTo(r * 0.05, -r * 0.95, r * 0.62, -r * 0.12)
      ctx.quadraticCurveTo(r * 0.15, r * 0.12, -r * 0.2, r * 0.18)
      ctx.fill()
      ctx.fillStyle = '#f7f4ef'
      ctx.beginPath()
      ctx.ellipse(0, r * 0.28, r * 0.78, r * 0.2, 0, 0, Math.PI * 2)
      ctx.fill()
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath()
        ctx.arc(i * r * 0.2, r * 0.22, r * 0.12, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(r * 0.64, -r * 0.12, r * 0.2, 0, Math.PI * 2)
      ctx.fillStyle = '#fff'
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.7)'
      ctx.beginPath()
      ctx.arc(r * 0.56, -r * 0.18, r * 0.06, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'stocking': {
      ctx.fillStyle = glass(ctx, r, color)
      ctx.beginPath()
      ctx.moveTo(-r * 0.42, -r * 0.85)
      ctx.lineTo(r * 0.22, -r * 0.85)
      ctx.lineTo(r * 0.22, r * 0.05)
      ctx.quadraticCurveTo(r * 0.95, r * 0.22, r * 0.72, r * 0.78)
      ctx.quadraticCurveTo(r * 0.45, r * 0.98, r * 0.05, r * 0.78)
      ctx.lineTo(-r * 0.12, r * 0.55)
      ctx.quadraticCurveTo(-r * 0.55, r * 0.35, -r * 0.42, -r * 0.05)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = mix(color, '#14080a', 0.35)
      ctx.beginPath()
      ctx.moveTo(r * 0.05, r * 0.35)
      ctx.quadraticCurveTo(r * 0.7, r * 0.4, r * 0.68, r * 0.75)
      ctx.quadraticCurveTo(r * 0.4, r * 0.7, r * 0.15, r * 0.48)
      ctx.fill()
      ctx.fillStyle = '#f7f4ef'
      roundRect(ctx, -r * 0.52, -r * 1.05, r * 0.86, r * 0.32, r * 0.06)
      ctx.fill()
      ctx.strokeStyle = 'rgba(180, 150, 130, 0.45)'
      ctx.lineWidth = 0.7
      for (let i = 0; i < 4; i++) {
        ctx.beginPath()
        ctx.moveTo(-r * 0.4 + i * r * 0.18, -r * 1.02)
        ctx.lineTo(-r * 0.4 + i * r * 0.18, -r * 0.76)
        ctx.stroke()
      }
      break
    }
    case 'cookie': {
      ctx.beginPath()
      ctx.arc(0, r * 0.04, r * 0.88, 0, Math.PI * 2)
      ctx.fillStyle = mix(color, '#7a4e28', 0.2)
      ctx.fill()
      ctx.save()
      ctx.beginPath()
      ctx.arc(0, r * 0.04, r * 0.88, 0, Math.PI * 2)
      ctx.clip()
      ctx.fillStyle = '#f6f1e6'
      ctx.beginPath()
      ctx.moveTo(-r, -r * 0.15)
      ctx.quadraticCurveTo(-r * 0.4, r * 0.08, 0, -r * 0.12)
      ctx.quadraticCurveTo(r * 0.4, -r * 0.32, r, -r * 0.05)
      ctx.lineTo(r, -r)
      ctx.lineTo(-r, -r)
      ctx.fill()
      ctx.restore()
      for (const [x, y, bit] of [
        [-0.28, 0.22, '#c23b4a'],
        [0.22, 0.28, '#3d6fbf'],
        [0.05, 0.02, '#2f6b45'],
        [-0.12, 0.48, '#e6c27a'],
        [0.38, 0.02, '#c23b4a'],
      ] as const) {
        ctx.beginPath()
        ctx.arc(r * x, r * y, r * 0.07, 0, Math.PI * 2)
        ctx.fillStyle = bit
        ctx.fill()
      }
      break
    }
    case 'moon': {
      ctx.beginPath()
      ctx.arc(-r * 0.08, 0, r * 0.82, -1.2, 1.2)
      ctx.arc(r * 0.32, 0, r * 0.62, 1.15, -1.15, true)
      ctx.closePath()
      ctx.fillStyle = glass(ctx, r, color)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.beginPath()
      ctx.arc(-r * 0.28, -r * 0.15, r * 0.08, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'flower': {
      for (let layer = 0; layer < 2; layer++) {
        ctx.save()
        ctx.rotate(layer * 0.32)
        const n = layer === 0 ? 6 : 6
        for (let i = 0; i < n; i++) {
          ctx.rotate((Math.PI * 2) / n)
          ctx.beginPath()
          ctx.ellipse(0, -r * (layer === 0 ? 0.42 : 0.28), r * 0.2, r * (layer === 0 ? 0.42 : 0.28), 0, 0, Math.PI * 2)
          ctx.fillStyle = layer === 0 ? mix(color, '#14080a', 0.22) : color
          ctx.fill()
        }
        ctx.restore()
      }
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2)
      ctx.fillStyle = metal(ctx, -r * 0.1, -r * 0.1, r * 0.15, r * 0.15)
      ctx.fill()
      break
    }
    case 'wreath': {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2
        ctx.save()
        ctx.translate(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55)
        ctx.rotate(a + Math.PI / 2)
        ctx.beginPath()
        ctx.ellipse(0, 0, r * 0.16, r * 0.28, 0, 0, Math.PI * 2)
        ctx.fillStyle = i % 2 === 0 ? color : mix(color, '#041', 0.35)
        ctx.fill()
        ctx.restore()
      }
      for (const a of [0.4, 1.1, 2.2]) {
        ctx.beginPath()
        ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.09, 0, Math.PI * 2)
        ctx.fillStyle = '#e24b4b'
        ctx.fill()
      }
      ctx.fillStyle = metal(ctx, -r * 0.2, r * 0.4, r * 0.2, r * 0.8)
      ctx.beginPath()
      ctx.ellipse(-r * 0.16, r * 0.62, r * 0.16, r * 0.1, -0.6, 0, Math.PI * 2)
      ctx.ellipse(r * 0.16, r * 0.62, r * 0.16, r * 0.1, 0.6, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'note': {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.ellipse(-r * 0.18, r * 0.42, r * 0.36, r * 0.24, -0.45, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillRect(r * 0.1, -r * 0.92, r * 0.1, r * 1.28)
      ctx.beginPath()
      ctx.moveTo(r * 0.2, -r * 0.92)
      ctx.quadraticCurveTo(r * 0.7, -r * 0.7, r * 0.55, -r * 0.35)
      ctx.quadraticCurveTo(r * 0.35, -r * 0.55, r * 0.2, -r * 0.48)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'house': {
      ctx.fillStyle = mix(color, '#fff', 0.15)
      roundRect(ctx, -r * 0.5, -r * 0.02, r * 1, r * 0.85, r * 0.04)
      ctx.fill()
      ctx.fillStyle = '#f7f3ea'
      ctx.beginPath()
      ctx.moveTo(-r * 0.68, -r * 0.02)
      ctx.lineTo(0, -r * 0.72)
      ctx.lineTo(r * 0.68, -r * 0.02)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = '#f7f3ea'
      ctx.lineWidth = r * 0.06
      ctx.beginPath()
      ctx.moveTo(-r * 0.2, -r * 0.35)
      ctx.quadraticCurveTo(0, -r * 0.55, r * 0.22, -r * 0.32)
      ctx.stroke()
      ctx.fillStyle = mix(color, '#140c08', 0.35)
      roundRect(ctx, -r * 0.14, r * 0.28, r * 0.28, r * 0.55, r * 0.02)
      ctx.fill()
      ctx.fillStyle = '#9ec5e8'
      roundRect(ctx, -r * 0.4, r * 0.12, r * 0.2, r * 0.2, r * 0.02)
      ctx.fill()
      roundRect(ctx, r * 0.18, r * 0.12, r * 0.2, r * 0.2, r * 0.02)
      ctx.fill()
      break
    }
    case 'bird': {
      ctx.fillStyle = glass(ctx, r * 0.7, color)
      ctx.beginPath()
      ctx.ellipse(-r * 0.05, r * 0.08, r * 0.52, r * 0.36, -0.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(r * 0.42, -r * 0.18, r * 0.26, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = mix(color, '#140c08', 0.25)
      ctx.beginPath()
      ctx.ellipse(-r * 0.15, r * 0.02, r * 0.28, r * 0.16, -0.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#e6c27a'
      ctx.beginPath()
      ctx.moveTo(r * 0.62, -r * 0.18)
      ctx.lineTo(r * 0.98, -r * 0.08)
      ctx.lineTo(r * 0.62, -r * 0.02)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#2a241c'
      ctx.beginPath()
      ctx.arc(r * 0.5, -r * 0.24, r * 0.045, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'mitten': {
      ctx.fillStyle = glass(ctx, r, color)
      ctx.beginPath()
      ctx.moveTo(-r * 0.35, -r * 0.15)
      ctx.lineTo(r * 0.12, -r * 0.15)
      ctx.quadraticCurveTo(r * 0.62, r * 0.15, r * 0.32, r * 0.9)
      ctx.lineTo(-r * 0.38, r * 0.9)
      ctx.quadraticCurveTo(-r * 0.7, r * 0.2, -r * 0.35, -r * 0.15)
      ctx.fill()
      ctx.beginPath()
      ctx.ellipse(-r * 0.52, -r * 0.05, r * 0.2, r * 0.28, -0.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#f7f4ef'
      roundRect(ctx, -r * 0.55, -r * 0.48, r * 0.85, r * 0.28, r * 0.06)
      ctx.fill()
      ctx.strokeStyle = 'rgba(180,150,140,0.5)'
      ctx.lineWidth = 0.7
      for (let i = 0; i < 3; i++) {
        ctx.beginPath()
        ctx.moveTo(-r * 0.35 + i * r * 0.22, -r * 0.44)
        ctx.lineTo(-r * 0.35 + i * r * 0.22, -r * 0.24)
        ctx.stroke()
      }
      break
    }
    case 'bead': {
      ctx.strokeStyle = metal(ctx, 0, -r, 0, r)
      ctx.lineWidth = Math.max(1, r * 0.07)
      ctx.beginPath()
      ctx.moveTo(0, -r * 0.95)
      ctx.lineTo(0, r * 0.85)
      ctx.stroke()
      ;[-0.55, 0, 0.5].forEach((y, i) => {
        const br = r * (i === 1 ? 0.28 : 0.22)
        const cy = r * y
        ctx.beginPath()
        ctx.arc(0, cy, br, 0, Math.PI * 2)
        ctx.fillStyle = glass(ctx, br, i === 1 ? '#f4f7fb' : color)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(-br * 0.28, cy - br * 0.32, br * 0.28, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.fill()
      })
      break
    }
    case 'lantern': {
      goldCap(ctx, r * 0.55)
      const g = ctx.createLinearGradient(0, -r * 0.4, 0, r * 0.6)
      g.addColorStop(0, mix(color, '#fff', 0.16))
      g.addColorStop(0.5, mix(color, '#fff4d2', 0.22 + tw * 0.08))
      g.addColorStop(1, mix(color, '#2a1608', 0.3))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(-r * 0.42, -r * 0.42)
      ctx.lineTo(r * 0.42, -r * 0.42)
      ctx.quadraticCurveTo(r * 0.62, r * 0.1, r * 0.4, r * 0.58)
      ctx.lineTo(-r * 0.4, r * 0.58)
      ctx.quadraticCurveTo(-r * 0.62, r * 0.1, -r * 0.42, -r * 0.42)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(90, 50, 16, 0.45)'
      ctx.lineWidth = Math.max(0.6, r * 0.04)
      for (const x of [-0.18, 0, 0.18]) {
        ctx.beginPath()
        ctx.moveTo(r * x, -r * 0.38)
        ctx.lineTo(r * x, r * 0.52)
        ctx.stroke()
      }
      ctx.fillStyle = metal(ctx, -r * 0.45, r * 0.5, r * 0.45, r * 0.7)
      ctx.fillRect(-r * 0.46, r * 0.5, r * 0.92, r * 0.12)
      break
    }
    default:
      break
  }
  ctx.restore()
}
