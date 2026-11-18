import { facingAmount, resolvePos, wrapAngle } from './treeLayout'
import type { Experiments, Glyph } from './types'
import { DEFAULT_EXPERIMENTS } from './types'

export type TreeParams = {
  sway: number
  sparkle: number
}

export type TreeMode = 'view' | 'select' | 'place'

type PointerHandlers = {
  onSelect?: (id: string | null) => void
  onPlace?: (x: number, y: number) => void
  onMove?: (id: string, x: number, y: number) => void
  onOutside?: () => void
  onWheelResize?: (id: string, delta: number) => void
  onRotate?: (rotation: number) => void
}

type Snowflake = { x: number; y: number; s: number; v: number; o: number }
type Mote = { x: number; y: number; s: number; phase: number }

export class TreeView {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private glyphs: Glyph[] = []
  private params: TreeParams = { sway: 0.45, sparkle: 0.35 }
  private experiments: Experiments = { ...DEFAULT_EXPERIMENTS }
  private selectedId: string | null = null
  private mode: TreeMode = 'select'
  private pendingText = ''
  private ghost: { x: number; y: number; valid: boolean } | null = null
  private draggingId: string | null = null
  private rotating = false
  private rotateLastX = 0
  /** Settled / drag target */
  private targetRotation = 0
  /** What we render — eased toward target + inertia */
  private displayRotation = 0
  private angularVel = 0
  private animatingToTarget = false
  private trails: { x: number; y: number; a: number; text: string; color: string }[] = []
  private snow: Snowflake[] = []
  private motes: Mote[] = []
  private raf = 0
  private start = performance.now()
  private lastTs = performance.now()
  private dpr = 1
  private handlers: PointerHandlers = {}
  private onResize = () => this.resize()
  private ro: ResizeObserver | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas unsupported')
    this.ctx = ctx
    this.resize()
    this.seedSnow()
    this.seedMotes()
    window.addEventListener('resize', this.onResize)
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.ro = new ResizeObserver(() => this.resize())
      this.ro.observe(canvas.parentElement)
    }
    canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e))
    canvas.addEventListener('pointermove', (e) => this.onPointerMove(e))
    canvas.addEventListener('pointerup', (e) => this.onPointerUp(e))
    canvas.addEventListener('pointercancel', () => this.endDrag())
    canvas.addEventListener('pointerleave', () => {
      if (this.mode === 'place') this.ghost = null
    })
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.mode === 'place') return
        if (this.selectedId && this.mode === 'select' && !e.shiftKey) {
          e.preventDefault()
          this.handlers.onWheelResize?.(this.selectedId, e.deltaY > 0 ? -0.06 : 0.06)
          return
        }
        e.preventDefault()
        this.nudgeRotation(e.deltaY * 0.0035)
      },
      { passive: false },
    )
  }

  setGlyphs(glyphs: Glyph[]) {
    this.glyphs = glyphs
  }

  setParams(params: Partial<TreeParams>) {
    this.params = { ...this.params, ...params }
  }

  setExperiments(exp: Experiments) {
    this.experiments = exp
  }

  setSelected(id: string | null) {
    this.selectedId = id
  }

  /** @param animate soft tween for buttons; drag uses nudgeRotation */
  setViewRotation(r: number, animate = false) {
    this.targetRotation = wrapAngle(r)
    this.animatingToTarget = animate
    if (!animate) {
      this.displayRotation = this.targetRotation
      this.angularVel = 0
      this.handlers.onRotate?.(this.displayRotation)
    }
  }

  getViewRotation() {
    return this.displayRotation
  }

  setMode(mode: TreeMode, pendingText = '') {
    this.mode = mode
    this.pendingText = pendingText
    this.ghost = null
    this.canvas.style.cursor =
      mode === 'place' ? 'crosshair' : mode === 'view' ? 'ew-resize' : 'grab'
  }

  setHandlers(handlers: PointerHandlers) {
    this.handlers = handlers
  }

  startLoop() {
    const tick = (t: number) => {
      const dt = Math.min(0.032, (t - this.lastTs) / 1000)
      this.lastTs = t
      this.stepRotation(dt)
      this.draw(t - this.start)
      this.raf = requestAnimationFrame(tick)
    }
    this.lastTs = performance.now()
    this.raf = requestAnimationFrame(tick)
  }

  stop() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.onResize)
    this.ro?.disconnect()
    this.ro = null
  }

  private nudgeRotation(delta: number) {
    this.animatingToTarget = false
    this.targetRotation = wrapAngle(this.targetRotation + delta)
    this.displayRotation = wrapAngle(this.displayRotation + delta)
    this.angularVel = delta * 0.65
    this.handlers.onRotate?.(this.displayRotation)
  }

  private stepRotation(dt: number) {
    const prev = this.displayRotation

    if (this.rotating) {
      // light follow lag while dragging for creamier feel
      const diff = wrapAngle(this.targetRotation - this.displayRotation)
      this.displayRotation = wrapAngle(this.displayRotation + diff * Math.min(1, 14 * dt))
    } else if (this.animatingToTarget) {
      const diff = wrapAngle(this.targetRotation - this.displayRotation)
      if (Math.abs(diff) < 0.004) {
        this.displayRotation = this.targetRotation
        this.animatingToTarget = false
        this.angularVel = 0
      } else {
        // ease-out
        this.displayRotation = wrapAngle(this.displayRotation + diff * Math.min(1, 7 * dt))
      }
    } else {
      // inertia
      this.displayRotation = wrapAngle(this.displayRotation + this.angularVel)
      this.angularVel *= Math.pow(0.9, dt * 60)

      if (Math.abs(this.angularVel) < 0.0018) {
        this.angularVel = 0
        // soft magnetic snap to front (0) or back (π)
        const snaps = [0, Math.PI, -Math.PI]
        let best = snaps[0]
        let bestAbs = Math.abs(wrapAngle(snaps[0] - this.displayRotation))
        for (const s of snaps) {
          const a = Math.abs(wrapAngle(s - this.displayRotation))
          if (a < bestAbs) {
            bestAbs = a
            best = s
          }
        }
        if (bestAbs < 0.4) {
          const d = wrapAngle(best - this.displayRotation)
          this.displayRotation = wrapAngle(this.displayRotation + d * Math.min(1, 5 * dt))
          if (Math.abs(d) < 0.008) {
            this.displayRotation = best === -Math.PI ? Math.PI : best
            this.targetRotation = this.displayRotation
          }
        } else {
          this.targetRotation = this.displayRotation
        }
      } else {
        this.targetRotation = this.displayRotation
      }
    }

    if (Math.abs(wrapAngle(prev - this.displayRotation)) > 0.0005) {
      this.handlers.onRotate?.(this.displayRotation)
    }
  }

  private seedSnow() {
    this.snow = Array.from({ length: 48 }, () => ({
      x: Math.random(),
      y: Math.random(),
      s: 0.6 + Math.random() * 1.8,
      v: 0.03 + Math.random() * 0.08,
      o: 0.2 + Math.random() * 0.5,
    }))
  }

  private seedMotes() {
    this.motes = Array.from({ length: 28 }, () => ({
      x: 0.2 + Math.random() * 0.6,
      y: 0.1 + Math.random() * 0.7,
      s: 0.6 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
    }))
  }

  private resize() {
    const parent = this.canvas.parentElement
    const w = parent?.clientWidth ?? 360
    const h = parent?.clientHeight ?? 520
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = Math.floor(w * this.dpr)
    this.canvas.height = Math.floor(h * this.dpr)
    this.canvas.style.width = `${w}px`
    this.canvas.style.height = `${h}px`
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
  }

  private norm(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
      clientX: e.clientX,
    }
  }

  private project(g: Glyph): { x: number; y: number; facing: number } {
    const facing = facingAmount(g.angle ?? 0, this.displayRotation)
    // smoother depth curve (not linear squash)
    const depth = 0.18 + 0.82 * Math.pow(Math.max(0, facing), 0.85)
    return {
      x: 0.5 + (g.x - 0.5) * depth,
      y: g.y - (1 - Math.abs(facing)) * 0.008,
      facing,
    }
  }

  private hitTest(x: number, y: number): Glyph | null {
    const coarse = matchMedia('(pointer: coarse)').matches
    let hit: Glyph | null = null
    let best = coarse ? 0.085 : 0.055
    for (const g of this.glyphs) {
      const p = this.project(g)
      if (p.facing < 0.2) continue
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < best) {
        best = d
        hit = g
      }
    }
    return hit
  }

  private onPointerDown(e: PointerEvent) {
    const { x, y, clientX } = this.norm(e)

    if (this.mode === 'place') {
      const resolved = resolvePos(x, y, this.experiments.freePlace)
      if (!resolved.valid && !this.experiments.freePlace) {
        this.handlers.onOutside?.()
        return
      }
      this.handlers.onPlace?.(resolved.x, resolved.y)
      return
    }

    if (this.mode === 'select') {
      const hit = this.hitTest(x, y)
      this.selectedId = hit?.id ?? null
      this.handlers.onSelect?.(this.selectedId)
      if (hit) {
        this.draggingId = hit.id
        this.canvas.setPointerCapture(e.pointerId)
        this.canvas.style.cursor = 'grabbing'
        return
      }
    }

    this.rotating = true
    this.animatingToTarget = false
    this.angularVel = 0
    this.rotateLastX = clientX
    this.canvas.setPointerCapture(e.pointerId)
    this.canvas.style.cursor = 'ew-resize'
  }

  private onPointerMove(e: PointerEvent) {
    const { x, y, clientX } = this.norm(e)

    if (this.mode === 'place') {
      this.ghost = resolvePos(x, y, this.experiments.freePlace)
      return
    }

    if (this.rotating) {
      const dx = clientX - this.rotateLastX
      this.rotateLastX = clientX
      const delta = dx * 0.01
      this.targetRotation = wrapAngle(this.targetRotation + delta)
      // blend velocity for inertia
      this.angularVel = this.angularVel * 0.65 + delta * 0.55
      return
    }

    if (!this.draggingId) return
    const g = this.glyphs.find((item) => item.id === this.draggingId)
    if (!g) return
    const facing = facingAmount(g.angle ?? 0, this.displayRotation)
    if (facing < 0.22) return
    const localX = 0.5 + (x - 0.5) / Math.max(facing, 0.22)
    const resolved = resolvePos(localX, y, this.experiments.freePlace)
    this.handlers.onMove?.(this.draggingId, resolved.x, resolved.y)
    if (this.experiments.trail) {
      this.trails.push({
        x: resolved.x,
        y: resolved.y,
        a: 0.55,
        text: g.text,
        color: g.color ?? '#efe6d6',
      })
      if (this.trails.length > 40) this.trails.shift()
    }
  }

  private onPointerUp(e: PointerEvent) {
    if (this.draggingId || this.rotating) {
      try {
        this.canvas.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }
    this.endDrag()
  }

  private endDrag() {
    this.draggingId = null
    if (this.rotating) {
      // clamp runaway spin
      this.angularVel = Math.max(-0.18, Math.min(0.18, this.angularVel))
    }
    this.rotating = false
    this.canvas.style.cursor =
      this.mode === 'place' ? 'crosshair' : this.mode === 'view' ? 'ew-resize' : 'grab'
  }

  private draw(elapsedMs: number) {
    const ctx = this.ctx
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    const t = elapsedMs / 1000
    const rot = this.displayRotation
    const cosR = Math.cos(rot)
    const sinR = Math.sin(rot)

    ctx.clearRect(0, 0, w, h)
    this.drawAtmosphere(w, h, t, rot)
    this.drawTurntable(w, h, rot)

    // Strong foreshortening so the body clearly turns (side ≈ thin)
    const widthScale = 0.42 + 0.58 * Math.abs(cosR)
    const shear = sinR * 0.12
    ctx.save()
    ctx.translate(w * 0.5, h * 0.015)
    // shearX: makes the cone lean as it spins
    ctx.transform(widthScale, 0, shear * widthScale, 1, 0, 0)
    ctx.translate(-w * 0.5, 0)

    if (this.experiments.showSilhouette) {
      this.drawSilhouette(w, h, this.mode === 'place' && !this.experiments.freePlace, t, rot)
    }
    if (this.experiments.snow) this.drawSnow(w, h, t)
    this.drawTrails(w, h)

    const sorted = [...this.glyphs].sort(
      (a, b) => facingAmount(a.angle ?? 0, rot) - facingAmount(b.angle ?? 0, rot),
    )
    for (const g of sorted) {
      const facing = facingAmount(g.angle ?? 0, rot)
      if (facing < 0.04) continue
      const alpha = 0.15 + 0.85 * Math.pow(Math.max(0, facing), 1.1)
      this.drawGlyph(g, w, h, t, this.selectedId === g.id, alpha)
    }

    if (this.mode === 'place' && this.ghost && this.pendingText) {
      const ghostGlyph: Glyph = {
        id: 'ghost',
        text: this.pendingText,
        x: this.ghost.x,
        y: this.ghost.y,
        size: this.pendingText.length <= 1 ? 1 : 0.85,
        phase: 0,
        rot: 0,
        angle: rot,
        color: '#e6c27a',
        motion: 'still',
        alpha: 1,
      }
      this.drawGlyph(ghostGlyph, w, h, t, true, this.ghost.valid ? 0.92 : 0.35)
      const p = this.project(ghostGlyph)
      this.drawPlaceRing(p.x * w, p.y * h, this.ghost.valid)
    }

    ctx.restore()
    this.drawVignette(w, h)
  }

  /** Orbit ring under the tree — makes yaw readable even when the fir looks similar */
  private drawTurntable(w: number, h: number, rot: number) {
    const ctx = this.ctx
    const cx = w * 0.5
    const cy = h * 0.91
    const rx = w * 0.36
    const ry = h * 0.048

    ctx.save()
    // plate
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(12, 22, 18, 0.65)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(230, 194, 122, 0.28)'
    ctx.lineWidth = 1.25
    ctx.stroke()

    // inner ring
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(230, 194, 122, 0.12)'
    ctx.stroke()

    // ticks that spin with the tree
    for (let i = 0; i < 12; i++) {
      const a = rot + (i / 12) * Math.PI * 2
      const x0 = cx + Math.sin(a) * rx * 0.78
      const y0 = cy - Math.cos(a) * ry * 0.78
      const x1 = cx + Math.sin(a) * rx * 0.96
      const y1 = cy - Math.cos(a) * ry * 0.96
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(230, 194, 122, 0.55)' : 'rgba(230, 194, 122, 0.2)'
      ctx.lineWidth = i % 3 === 0 ? 2 : 1
      ctx.stroke()
    }

    // front marker (camera-facing notch) — fixed on ring world, opposite of spinning feel:
    // marker at angle 0 in tree-local, projected
    const frontA = rot
    const fx = cx + Math.sin(frontA) * rx * 0.55
    const fy = cy - Math.cos(frontA) * ry * 0.55
    ctx.beginPath()
    ctx.arc(fx, fy, 4, 0, Math.PI * 2)
    ctx.fillStyle = '#e6c27a'
    ctx.shadowColor = 'rgba(230, 194, 122, 0.8)'
    ctx.shadowBlur = 8
    ctx.fill()
    ctx.shadowBlur = 0

    const backA = rot + Math.PI
    const bx = cx + Math.sin(backA) * rx * 0.55
    const by = cy - Math.cos(backA) * ry * 0.55
    ctx.beginPath()
    ctx.arc(bx, by, 3, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(180, 200, 190, 0.45)'
    ctx.fill()

    ctx.font = '600 11px Syne, system-ui, sans-serif'
    ctx.fillStyle = 'rgba(230, 194, 122, 0.75)'
    ctx.textAlign = 'center'
    ctx.fillText('앞', fx, fy - 10)
    ctx.fillStyle = 'rgba(180, 200, 190, 0.55)'
    ctx.fillText('뒤', bx, by - 9)

    ctx.restore()
  }

  private drawAtmosphere(w: number, h: number, t: number, rot: number) {
    const ctx = this.ctx
    // night wash
    const base = ctx.createLinearGradient(0, 0, 0, h)
    base.addColorStop(0, 'rgba(18, 36, 30, 0.15)')
    base.addColorStop(0.55, 'rgba(0,0,0,0)')
    base.addColorStop(1, 'rgba(6, 12, 10, 0.35)')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)

    // warm lamp glow — shifts slightly with rotation
    const gx = w * (0.5 + Math.sin(rot) * 0.04)
    const glow = ctx.createRadialGradient(gx, h * 0.36, 6, gx, h * 0.48, w * 0.58)
    const pulse = 0.22 + Math.sin(t * 0.55) * 0.04
    glow.addColorStop(0, `rgba(232, 198, 120, ${pulse})`)
    glow.addColorStop(0.35, 'rgba(90, 120, 80, 0.14)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)

    // floating motes
    for (const m of this.motes) {
      const mx = (m.x + Math.sin(t * 0.25 + m.phase) * 0.03) * w
      const my = (m.y + Math.cos(t * 0.2 + m.phase) * 0.02) * h
      ctx.globalAlpha = 0.15 + Math.sin(t + m.phase) * 0.1
      ctx.fillStyle = '#f0e2c0'
      ctx.beginPath()
      ctx.arc(mx, my, m.s, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawVignette(w: number, h: number) {
    const ctx = this.ctx
    const v = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.25, w * 0.5, h * 0.5, w * 0.78)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(4, 10, 8, 0.45)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, w, h)
  }

  private drawGlyph(g: Glyph, w: number, h: number, t: number, selected: boolean, alphaMul: number) {
    const ctx = this.ctx
    const motion = g.motion ?? 'sway'
    const freeze = this.mode === 'place' || this.draggingId === g.id
    const swayAmp = 4 + this.params.sway * 10
    const projected = this.project(g)

    let ox = 0
    let oy = 0
    let rotExtra = 0
    let twinkle = 1

    if (!freeze) {
      if (motion === 'sway') {
        ox = Math.sin(t * (0.7 + this.params.sway) + g.phase) * swayAmp * Math.max(0.2, projected.facing)
        oy = Math.cos(t * 0.55 + g.phase) * (swayAmp * 0.35)
        rotExtra = Math.sin(t + g.phase) * 2
        twinkle =
          0.75 +
          0.25 * Math.sin(t * (1.2 + this.params.sparkle * 2) + g.phase * 2) * this.params.sparkle
      } else if (motion === 'orbit') {
        const r = 6 + this.params.sway * 14
        ox = Math.cos(t * 1.4 + g.phase) * r * Math.max(0.2, projected.facing)
        oy = Math.sin(t * 1.4 + g.phase) * r * 0.7
        rotExtra = t * 20
      } else if (motion === 'pulse') {
        twinkle = 1 + Math.sin(t * 2.2 + g.phase) * (0.08 + this.params.sparkle * 0.12)
        oy = Math.sin(t * 1.1 + g.phase) * 2
      } else {
        twinkle = 0.92
      }
    }

    const px = projected.x * w + ox
    const py = projected.y * h + oy
    const sizeMul = motion === 'pulse' && !freeze ? twinkle : 1
    const depthSize = 0.72 + 0.28 * Math.max(0, projected.facing)
    const fontPx = Math.max(
      11,
      Math.min(w, h) * 0.035 * g.size * sizeMul * depthSize * (g.text.length <= 1 ? 1.35 : 1),
    )

    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(((g.rot + rotExtra) * Math.PI) / 180)
    ctx.globalAlpha =
      (g.alpha ?? 1) * (motion === 'pulse' ? Math.min(1, twinkle) : twinkle) * alphaMul
    ctx.font = `${g.text.length <= 2 ? 500 : 600} ${fontPx}px "Cormorant Garamond", serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = g.color ?? '#efe6d6'
    if (selected) {
      ctx.shadowColor = 'rgba(230, 194, 122, 0.9)'
      ctx.shadowBlur = 18
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.4)'
      ctx.shadowBlur = 8
    }
    ctx.fillText(g.text, 0, 0)
    ctx.restore()
  }

  private drawTrails(w: number, h: number) {
    if (!this.experiments.trail || this.trails.length === 0) return
    const ctx = this.ctx
    for (const tr of this.trails) {
      ctx.save()
      ctx.globalAlpha = tr.a
      ctx.fillStyle = tr.color
      ctx.font = '500 12px "Cormorant Garamond", serif'
      ctx.textAlign = 'center'
      ctx.fillText(tr.text, tr.x * w, tr.y * h)
      ctx.restore()
      tr.a *= 0.94
    }
    this.trails = this.trails.filter((tr) => tr.a > 0.05)
  }

  private drawSnow(w: number, h: number, t: number) {
    const ctx = this.ctx
    for (const f of this.snow) {
      const x = ((f.x + Math.sin(t * 0.3 + f.o) * 0.02) % 1) * w
      const y = ((f.y + t * f.v) % 1) * h
      ctx.globalAlpha = f.o
      ctx.fillStyle = '#f5efe4'
      ctx.beginPath()
      ctx.arc(x, y, f.s, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawPlaceRing(x: number, y: number, valid: boolean) {
    const ctx = this.ctx
    const coarse = matchMedia('(pointer: coarse)').matches
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, coarse ? 26 : 18, 0, Math.PI * 2)
    ctx.strokeStyle = valid ? 'rgba(230, 194, 122, 0.9)' : 'rgba(217, 137, 122, 0.7)'
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 4])
    ctx.stroke()
    ctx.restore()
  }

  private drawSilhouette(w: number, h: number, highlight: boolean, t: number, rot: number) {
    const ctx = this.ctx
    const sinR = Math.sin(rot)
    const cosR = Math.cos(rot)
    const lightSide = sinR
    ctx.save()

    // ground shadow stretches with yaw
    ctx.beginPath()
    ctx.ellipse(w * 0.5 + sinR * w * 0.02, h * 0.905, w * (0.26 + 0.06 * Math.abs(cosR)), h * 0.028, sinR * 0.15, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'
    ctx.fill()

    // snow skirt
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.895, w * 0.33, h * 0.032, 0, 0, Math.PI * 2)
    const snowGrad = ctx.createRadialGradient(w * 0.5, h * 0.88, 4, w * 0.5, h * 0.9, w * 0.33)
    snowGrad.addColorStop(0, 'rgba(245, 238, 224, 0.28)')
    snowGrad.addColorStop(1, 'rgba(245, 238, 224, 0.06)')
    ctx.fillStyle = snowGrad
    ctx.fill()

    const tiers = [
      { y0: 0.065, y1: 0.3, half1: 0.175, z: 0 },
      { y0: 0.24, y1: 0.52, half1: 0.285, z: 1 },
      { y0: 0.46, y1: 0.755, half1: 0.395, z: 2 },
    ]

    // Far side volume (darker twin) — reads as the back of the cone swinging by
    ctx.save()
    ctx.translate(-sinR * w * 0.045, h * 0.008)
    ctx.globalAlpha = 0.35 + 0.25 * (1 - Math.abs(cosR))
    for (const tier of tiers) {
      this.drawFirTier(w, h, tier.y0, tier.y1, tier.half1 * 0.92, false, tier.z, -lightSide, t, true)
    }
    ctx.restore()

    // Near / main body with parallax per tier
    for (const tier of tiers) {
      const shift = sinR * (0.012 + tier.z * 0.014) * w
      ctx.save()
      ctx.translate(shift, 0)
      this.drawFirTier(w, h, tier.y0, tier.y1, tier.half1, highlight, tier.z, lightSide, t, false)
      ctx.restore()
    }

    // vertical rim (silhouette edge) when near side view
    const rimStrength = Math.pow(1 - Math.abs(cosR), 1.4)
    if (rimStrength > 0.05) {
      const rimX = w * (0.5 + Math.sign(sinR || 1) * 0.02)
      const rim = ctx.createLinearGradient(rimX - 8, 0, rimX + 8, 0)
      rim.addColorStop(0, 'rgba(0,0,0,0)')
      rim.addColorStop(0.5, `rgba(220, 235, 200, ${0.35 * rimStrength})`)
      rim.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = rim
      ctx.fillRect(rimX - 10, h * 0.08, 20, h * 0.7)
    }

    // trunk leans with spin
    const trunkShift = sinR * w * 0.018
    const trunkGrad = ctx.createLinearGradient(w * 0.46 + trunkShift, h * 0.75, w * 0.56 + trunkShift, h * 0.9)
    trunkGrad.addColorStop(0, 'rgba(110, 78, 52, 0.85)')
    trunkGrad.addColorStop(0.45, 'rgba(78, 52, 34, 0.9)')
    trunkGrad.addColorStop(1, 'rgba(42, 28, 18, 0.92)')
    ctx.beginPath()
    ctx.moveTo(w * 0.462 + trunkShift, h * 0.752)
    ctx.quadraticCurveTo(w * 0.5 + trunkShift, h * 0.77, w * 0.538 + trunkShift, h * 0.752)
    ctx.lineTo(w * 0.555 + trunkShift * 1.2, h * 0.9)
    ctx.quadraticCurveTo(w * 0.5 + trunkShift, h * 0.915, w * 0.445 + trunkShift * 1.2, h * 0.9)
    ctx.closePath()
    ctx.fillStyle = trunkGrad
    ctx.fill()

    this.drawGarland(w, h, t, highlight, rot)
    this.drawStar(w * 0.5 + sinR * w * 0.01, h * 0.048, Math.min(w, h) * 0.032, highlight, t)

    ctx.restore()
  }

  private drawFirTier(
    w: number,
    h: number,
    y0: number,
    y1: number,
    half1: number,
    highlight: boolean,
    depth: number,
    lightSide: number,
    t: number,
    isBack: boolean,
  ) {
    const ctx = this.ctx
    const topY = y0 * h
    const botY = y1 * h
    const left = 0.5 - half1
    const right = 0.5 + half1
    const scallops = 6 + depth * 2

    const buildPath = () => {
      ctx.beginPath()
      ctx.moveTo(w * 0.5, topY)
      ctx.lineTo(w * right, botY - h * 0.02)
      for (let i = 0; i < scallops; i++) {
        const t0 = i / scallops
        const t1 = (i + 1) / scallops
        const x0 = right - (right - left) * t0
        const x1 = right - (right - left) * t1
        const midX = (x0 + x1) / 2
        const valley = botY + h * (0.02 + (i % 2) * 0.012 + Math.sin(i + depth) * 0.004)
        ctx.quadraticCurveTo(w * midX, valley, w * x1, botY - h * 0.01)
      }
      ctx.lineTo(w * left, botY - h * 0.02)
      ctx.closePath()
    }

    buildPath()
    const fill = ctx.createLinearGradient(
      w * (0.5 - 0.25 * lightSide),
      topY,
      w * (0.5 + 0.3 * lightSide),
      botY,
    )
    const a = isBack ? 0.4 : highlight ? 0.74 : 0.64
    if (isBack) {
      fill.addColorStop(0, `rgba(20, 36, 28, ${a})`)
      fill.addColorStop(1, `rgba(8, 16, 12, ${a + 0.1})`)
    } else {
      fill.addColorStop(0, `rgba(${90 + depth * 8}, ${140 - depth * 6}, ${100}, ${a})`)
      fill.addColorStop(0.45, `rgba(${48 + depth * 6}, ${92 - depth * 4}, ${68}, ${a + 0.05})`)
      fill.addColorStop(1, `rgba(18, ${42 - depth * 2}, 28, ${a + 0.1})`)
    }
    ctx.fillStyle = fill
    ctx.fill()

    if (!isBack) {
      buildPath()
      ctx.strokeStyle = highlight ? 'rgba(230, 194, 122, 0.22)' : 'rgba(160, 190, 150, 0.12)'
      ctx.lineWidth = 1
      ctx.stroke()

      ctx.beginPath()
      ctx.moveTo(w * 0.5, topY + h * 0.012)
      ctx.lineTo(w * (0.5 - half1 * (0.55 - lightSide * 0.15)), botY - h * 0.05)
      ctx.lineTo(w * 0.5, botY - h * 0.07)
      ctx.closePath()
      ctx.fillStyle = `rgba(200, 230, 180, ${0.07 + depth * 0.02 + Math.abs(lightSide) * 0.04})`
      ctx.fill()

      ctx.strokeStyle = `rgba(245, 238, 224, ${0.2 + Math.sin(t + depth) * 0.05})`
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      for (let i = 0; i < scallops; i += 2) {
        const t0 = i / scallops
        const t1 = (i + 0.55) / scallops
        const x0 = right - (right - left) * t0
        const x1 = right - (right - left) * t1
        const yCap = botY - h * 0.01
        ctx.beginPath()
        ctx.moveTo(w * x0, yCap)
        ctx.quadraticCurveTo(w * ((x0 + x1) / 2), yCap - h * 0.012, w * x1, yCap)
        ctx.stroke()
      }
    }
  }

  private drawGarland(w: number, h: number, t: number, highlight: boolean, rot: number) {
    const ctx = this.ctx
    const sinR = Math.sin(rot)
    const absCos = Math.abs(Math.cos(rot))
    const rows = [
      { y: 0.28, amp: 0.12, phase: 0 },
      { y: 0.48, amp: 0.2, phase: 1.2 },
      { y: 0.66, amp: 0.28, phase: 2.1 },
    ]
    for (const row of rows) {
      ctx.beginPath()
      for (let i = 0; i <= 24; i++) {
        const u = i / 24
        const wrap = Math.sin((u - 0.5) * Math.PI)
        const x = 0.5 + (u - 0.5) * 2 * row.amp * (0.7 + 0.3 * absCos) + sinR * 0.028 * wrap
        const y = row.y + Math.sin(u * Math.PI * 2 + row.phase + rot) * 0.018
        if (i === 0) ctx.moveTo(w * x, h * y)
        else ctx.lineTo(w * x, h * y)
      }
      ctx.strokeStyle = highlight ? 'rgba(230, 194, 122, 0.4)' : 'rgba(230, 194, 122, 0.22)'
      ctx.lineWidth = 1.25
      ctx.stroke()

      for (let i = 0; i <= 10; i++) {
        const u = i / 10
        const wrap = Math.sin((u - 0.5) * Math.PI)
        const x = 0.5 + (u - 0.5) * 2 * row.amp * (0.7 + 0.3 * absCos) + sinR * 0.028 * wrap
        const y = row.y + Math.sin(u * Math.PI * 2 + row.phase + rot) * 0.018
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.5 + i + row.phase))
        ctx.beginPath()
        ctx.arc(w * x, h * y, 1.6 + (i % 3) * 0.4, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(240, 210, 130, ${0.3 * tw})`
        ctx.fill()
      }
    }
  }

  private drawStar(cx: number, cy: number, r: number, highlight: boolean, t: number) {
    const ctx = this.ctx
    const pulse = 0.85 + Math.sin(t * 1.8) * 0.15

    // rays
    ctx.save()
    ctx.translate(cx, cy)
    ctx.globalAlpha = highlight ? 0.35 : 0.22
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 4)
      const ray = ctx.createLinearGradient(0, 0, 0, -r * 3.2 * pulse)
      ray.addColorStop(0, 'rgba(240, 210, 130, 0.65)')
      ray.addColorStop(1, 'rgba(240, 210, 130, 0)')
      ctx.fillStyle = ray
      ctx.beginPath()
      ctx.moveTo(-1.2, 0)
      ctx.lineTo(0, -r * 3.2 * pulse)
      ctx.lineTo(1.2, 0)
      ctx.fill()
    }
    ctx.restore()

    const spikes = 5
    ctx.beginPath()
    for (let i = 0; i < spikes * 2; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / spikes
      const radius = i % 2 === 0 ? r * pulse : r * 0.38
      const x = cx + Math.cos(angle) * radius
      const y = cy + Math.sin(angle) * radius
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    const starFill = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    starFill.addColorStop(0, '#fff6d8')
    starFill.addColorStop(0.55, '#e6c27a')
    starFill.addColorStop(1, '#b8893f')
    ctx.fillStyle = starFill
    ctx.shadowColor = 'rgba(230, 194, 122, 0.85)'
    ctx.shadowBlur = 16
    ctx.fill()
    ctx.shadowBlur = 0
  }
}
