import { paintOrnament } from './ornaments'
import { resolvePos, treeHalfAt, wrapAngle } from './treeLayout'
import type { Experiments, FoliageMode, Glyph, GlyphKind } from './types'
import {
  DEFAULT_EXPERIMENTS,
  DEFAULT_GLYPH_FONT,
  FOLIAGE_GREEN,
  FOLIAGE_LIME,
  defaultGlyphColor,
} from './types'

export type TreeParams = {
  sway: number
  sparkle: number
  glow: number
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
  private params: TreeParams = { sway: 0.45, sparkle: 0.35, glow: 0 }
  private experiments: Experiments = { ...DEFAULT_EXPERIMENTS }
  private foliage: FoliageMode = 'green'
  private foliageColor = '#3d6fbf'
  private foliageMixA = FOLIAGE_GREEN
  private foliageMixB = FOLIAGE_LIME
  private selectedId: string | null = null
  private mode: TreeMode = 'select'
  private pendingText = ''
  private pendingKind: GlyphKind = 'text'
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
  /** Hide editor chrome (selection, turntable labels) for export frames */
  private captureClean = false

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

  setFoliage(mode: FoliageMode, color?: string, mixB?: string) {
    this.foliage = mode
    if (mode === 'mix') {
      if (color) this.foliageMixA = color
      if (mixB) this.foliageMixB = mixB
    } else if (color) {
      this.foliageColor = color
    }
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

  setMode(mode: TreeMode, pendingText = '', pendingKind: GlyphKind = 'text') {
    this.mode = mode
    this.pendingText = pendingText
    this.pendingKind = pendingKind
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

  getCanvas() {
    return this.canvas
  }

  /** One clean PNG frame of the live tree (no selection / place chrome). */
  async snapshotPng(): Promise<Blob> {
    const prevSelected = this.selectedId
    const prevMode = this.mode
    const prevGhost = this.ghost
    this.captureClean = true
    this.selectedId = null
    this.mode = 'view'
    this.ghost = null
    this.draw(performance.now() - this.start)
    const blob = await new Promise<Blob>((resolve, reject) => {
      this.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('snapshot failed'))), 'image/png')
    })
    this.captureClean = false
    this.selectedId = prevSelected
    this.mode = prevMode
    this.ghost = prevGhost
    return blob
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

  /** Place the glyph on the cone. x is where it sat on the face you were looking at. */
  private project(g: Glyph): { x: number; y: number; facing: number } {
    const tier = Math.max(0.04, treeHalfAt(g.y))
    const outside = Math.abs(g.x - 0.5) > tier + 0.01
    const half = outside ? Math.max(tier, Math.abs(g.x - 0.5)) : tier
    const local = Math.max(-1, Math.min(1, (g.x - 0.5) / half))
    const beta = Math.asin(local)
    const rel = wrapAngle((g.angle ?? 0) + beta - this.displayRotation)
    const facing = Math.cos(rel)
    return {
      x: 0.5 + Math.sin(rel) * half,
      y: g.y - Math.abs(Math.sin(rel)) * 0.014,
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
    if (this.project(g).facing < 0.12) return
    const resolved = resolvePos(x, y, this.experiments.freePlace)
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

    ctx.clearRect(0, 0, w, h)
    this.drawAtmosphere(w, h, t, rot)
    if (!this.captureClean) this.drawTurntable(w, h, rot)

    ctx.save()
    if (this.experiments.showSilhouette) {
      this.drawSilhouette(w, h, this.mode === 'place' && !this.experiments.freePlace, t, rot)
    }
    if (this.experiments.snow) this.drawSnow(w, h, t)
    this.drawTrails(w, h)
    ctx.restore()

    const sorted = [...this.glyphs].sort((a, b) => this.project(a).facing - this.project(b).facing)
    for (const g of sorted) {
      const facing = this.project(g).facing
      if (facing < 0.05) continue
      const ornament = (g.kind ?? 'text') !== 'text'
      const alpha = ornament
        ? 0.82 + 0.18 * Math.pow(Math.max(0, facing), 1.05)
        : 0.78 + 0.22 * Math.pow(Math.max(0, facing), 1.05)
      this.drawGlyph(g, w, h, t, !this.captureClean && this.selectedId === g.id, alpha)
    }

    if (!this.captureClean && this.mode === 'place' && this.ghost && this.pendingText) {
      const ghostGlyph: Glyph = {
        id: 'ghost',
        text: this.pendingText,
        x: this.ghost.x,
        y: this.ghost.y,
        size: this.pendingKind === 'text' && this.pendingText.length > 1 ? 0.85 : 1,
        phase: 0,
        rot: 0,
        angle: rot,
        color: defaultGlyphColor(this.pendingKind, this.pendingText),
        motion: 'still',
        alpha: 1,
        kind: this.pendingKind,
      }
      this.drawGlyph(ghostGlyph, w, h, t, true, this.ghost.valid ? 0.92 : 0.35)
      const p = this.project(ghostGlyph)
      this.drawPlaceRing(p.x * w, p.y * h, this.ghost.valid)
    }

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
    ctx.fillStyle = 'rgba(255, 252, 248, 0.62)'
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

    ctx.font = '400 12px "Gowun Dodum", sans-serif'
    ctx.fillStyle = 'rgba(230, 194, 122, 0.75)'
    ctx.textAlign = 'center'
    ctx.fillText('앞', fx, fy - 10)
    ctx.fillStyle = 'rgba(180, 200, 190, 0.55)'
    ctx.fillText('뒤', bx, by - 9)

    ctx.restore()
  }

  private drawAtmosphere(w: number, h: number, t: number, rot: number) {
    const ctx = this.ctx
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#8eb6d6')
    sky.addColorStop(0.38, '#d7e7f2')
    sky.addColorStop(0.68, '#f6f1e6')
    sky.addColorStop(1, '#f3efe6')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)

    const berry = ctx.createRadialGradient(w * 0.08, h * 0.08, 8, w * 0.08, h * 0.12, w * 0.42)
    berry.addColorStop(0, 'rgba(196, 64, 74, 0.16)')
    berry.addColorStop(1, 'rgba(196, 64, 74, 0)')
    ctx.fillStyle = berry
    ctx.fillRect(0, 0, w, h)

    const pine = ctx.createRadialGradient(w * 0.96, h * 0.02, 8, w, 0, w * 0.4)
    pine.addColorStop(0, 'rgba(46, 120, 78, 0.18)')
    pine.addColorStop(1, 'rgba(46, 120, 78, 0)')
    ctx.fillStyle = pine
    ctx.fillRect(0, 0, w, h)

    const gx = w * (0.5 + Math.sin(rot) * 0.04)
    const glow = ctx.createRadialGradient(gx, h * 0.28, 6, gx, h * 0.42, w * 0.55)
    const pulse = 0.28 + Math.sin(t * 0.55) * 0.06
    glow.addColorStop(0, `rgba(255, 214, 140, ${pulse})`)
    glow.addColorStop(0.45, 'rgba(255, 236, 200, 0.12)')
    glow.addColorStop(1, 'rgba(255, 236, 200, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)

    for (const m of this.motes) {
      const mx = (m.x + Math.sin(t * 0.25 + m.phase) * 0.03) * w
      const my = (m.y + Math.cos(t * 0.2 + m.phase) * 0.02) * h
      const snow = m.phase > 2
      ctx.globalAlpha = (snow ? 0.55 : 0.35) + Math.sin(t + m.phase) * 0.12
      ctx.fillStyle = snow ? '#ffffff' : '#fff1c9'
      ctx.beginPath()
      ctx.arc(mx, my, m.s * (snow ? 1.35 : 1), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawVignette(w: number, h: number) {
    const ctx = this.ctx
    const v = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.25, w * 0.5, h * 0.5, w * 0.78)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(70, 110, 140, 0.16)')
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
    const textScale = (g.kind ?? 'text') === 'text' && g.text.length <= 1 ? 1.35 : 1
    // A floor of 11px sat on top of the default size on a phone canvas, so the
    // slider could grow a glyph but not shrink it.
    const fontPx = Math.max(3, Math.min(w, h) * 0.035 * g.size * sizeMul * depthSize * textScale)

    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(((g.rot + rotExtra) * Math.PI) / 180)
    const isText = (g.kind ?? 'text') === 'text'
    ctx.globalAlpha =
      (g.alpha ?? 1) *
      (isText ? 1 : motion === 'pulse' ? Math.min(1, twinkle) : twinkle) *
      alphaMul
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = g.color ?? '#fffaf3'
    if (selected) {
      ctx.shadowColor = 'rgba(255, 220, 140, 0.95)'
      ctx.shadowBlur = 16
    } else if (!isText) {
      ctx.shadowColor = 'rgba(40, 60, 40, 0.28)'
      ctx.shadowBlur = 8
    }
    if (isText) {
      const family = g.font || DEFAULT_GLYPH_FONT
      ctx.font = `400 ${fontPx}px "${family}", sans-serif`
      const weight = Math.max(0, Math.min(1, g.weight ?? 0.18))
      ctx.lineJoin = 'round'
      ctx.miterLimit = 2
      if (weight > 0.02) {
        ctx.lineWidth = fontPx * 0.2 * weight
        ctx.strokeStyle = g.color ?? '#fffaf3'
        ctx.strokeText(g.text, 0, 0)
      }
      ctx.shadowBlur = 0
      ctx.fillText(g.text, 0, 0)
    } else {
      const r = fontPx * 1.28
      const glowAmt = Math.max(0, Math.min(1, this.params.glow ?? 0))
      if (glowAmt > 0.01) {
        ctx.save()
        ctx.shadowBlur = 0
        const glow = ctx.createRadialGradient(0, r * 0.04, r * 0.15, 0, r * 0.04, r * 1.15)
        glow.addColorStop(0, `rgba(255, 252, 244, ${0.96 * glowAmt})`)
        glow.addColorStop(0.58, `rgba(255, 248, 232, ${0.72 * glowAmt})`)
        glow.addColorStop(1, 'rgba(255, 248, 232, 0)')
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(0, r * 0.04, r * 1.15, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      paintOrnament(ctx, g.kind ?? 'sparkle', r, g.color ?? '#fffaf3', t, g.phase)
    }
    ctx.restore()
  }

  private drawTrails(w: number, h: number) {
    if (!this.experiments.trail || this.trails.length === 0) return
    const ctx = this.ctx
    for (const tr of this.trails) {
      ctx.save()
      ctx.globalAlpha = tr.a
      ctx.fillStyle = tr.color
      ctx.font = '400 13px "Gowun Dodum", sans-serif'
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
    ctx.save()

    // ground shadow stretches with yaw
    ctx.beginPath()
    ctx.ellipse(w * 0.5 + sinR * w * 0.02, h * 0.905, w * 0.3, h * 0.028, sinR * 0.12, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(70, 100, 120, 0.2)'
    ctx.fill()

    // snow skirt
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.895, w * 0.33, h * 0.032, 0, 0, Math.PI * 2)
    const snowGrad = ctx.createRadialGradient(w * 0.5, h * 0.88, 4, w * 0.5, h * 0.9, w * 0.33)
    snowGrad.addColorStop(0, 'rgba(255, 252, 248, 0.96)')
    snowGrad.addColorStop(1, 'rgba(226, 236, 244, 0.72)')
    ctx.fillStyle = snowGrad
    ctx.fill()

    type Sprig = {
      facing: number
      y: number
      radius: number
      rel: number
      shade: number
      seed: number
      back: boolean
      tone: number
    }
    const sprigs: Sprig[] = []
    const whorls = 16
    for (let i = 0; i < whorls; i++) {
      const y = 0.08 + (i / (whorls - 1)) * 0.67
      const radius = treeHalfAt(y) * 0.98
      const count = i < 3 ? 6 : i < 8 ? 8 : 9
      const spin = i * 0.71
      for (let k = 0; k < count; k++) {
        const world = spin + (k / count) * Math.PI * 2
        const rel = wrapAngle(world - rot)
        sprigs.push({
          facing: Math.cos(rel),
          y,
          radius,
          rel,
          shade: 1,
          seed: i * 19 + k * 5 + 1,
          back: Math.cos(world) < -0.05,
          tone: k % 2,
        })
        if ((i + k) % 2 === 0) {
          const worldIn = world + Math.PI / count
          const relIn = wrapAngle(worldIn - rot)
          sprigs.push({
            facing: Math.cos(relIn),
            y: y - 0.01,
            radius: radius * 0.7,
            rel: relIn,
            shade: 0.82,
            seed: i * 19 + k * 5 + 8,
            back: Math.cos(worldIn) < -0.05,
            tone: (k + 1) % 2,
          })
        }
      }
    }
    sprigs.sort((a, b) => a.facing - b.facing)

    const trunkAt = Math.max(0, sprigs.findIndex((s) => s.facing > 0.04))
    for (let i = 0; i < sprigs.length; i++) {
      if (i === trunkAt) {
        this.drawWrappedLights(w, h, t, highlight, rot, 'back')
        this.drawTrunk(w, h, rot)
      }
      this.drawBough(w, h, sprigs[i], highlight)
    }
    this.drawWrappedLights(w, h, t, highlight, rot, 'front')
    this.drawStar(w * 0.5 + sinR * w * 0.012, h * 0.048, Math.min(w, h) * 0.042, highlight, t)

    ctx.restore()
  }

  private drawTrunk(w: number, h: number, rot: number) {
    const ctx = this.ctx
    const shift = Math.sin(rot) * w * 0.02
    const lit = Math.cos(rot)
    const trunkGrad = ctx.createLinearGradient(w * 0.45 + shift, h * 0.74, w * 0.57 + shift, h * 0.9)
    trunkGrad.addColorStop(0, `rgba(${90 + lit * 30}, ${64 + lit * 16}, 42, 0.92)`)
    trunkGrad.addColorStop(0.5, 'rgba(72, 48, 32, 0.94)')
    trunkGrad.addColorStop(1, 'rgba(38, 24, 16, 0.95)')
    ctx.beginPath()
    ctx.moveTo(w * 0.458 + shift, h * 0.748)
    ctx.quadraticCurveTo(w * 0.5 + shift, h * 0.768, w * 0.542 + shift, h * 0.748)
    ctx.lineTo(w * 0.562 + shift * 1.15, h * 0.9)
    ctx.quadraticCurveTo(w * 0.5 + shift, h * 0.918, w * 0.438 + shift * 1.15, h * 0.9)
    ctx.closePath()
    ctx.fillStyle = trunkGrad
    ctx.fill()
  }

  /** One bough on the cone. `facing` 1 is toward the camera, -1 is the far side. */
  private drawBough(
    w: number,
    h: number,
    s: {
      facing: number
      y: number
      radius: number
      rel: number
      shade: number
      seed: number
      back: boolean
      tone: number
    },
    highlight: boolean,
  ) {
    const vary = this.leafVary(s.seed, s.back)
    const side = Math.sin(s.rel)
    const skirt = Math.max(0, Math.min(1, (s.y - 0.64) / 0.12))
    const skirtScale = 1 - skirt * (s.back ? 0.48 : 0.34)
    const depth = 1 + s.facing * (s.back ? 0.05 : 0.1)
    const radius = s.radius * depth * (0.9 + vary.reach * 0.14) * skirtScale
    const tipX = w * (0.5 + side * radius)
    const tipY =
      h * (s.y + (s.back ? 0.04 : 0.024) * vary.droop * (1 - skirt * 0.55)) +
      h * Math.max(0, s.facing) * 0.01
    const rootX = w * (0.5 + side * radius * (s.back ? 0.18 : 0.08))
    const rootY = h * (s.y - (s.back ? 0.016 : 0.026))
    const tang =
      w * radius * (s.back ? 0.26 : 0.34) +
      w * radius * (s.back ? 0.28 : 0.48) * Math.abs(s.facing)
    const lit = Math.max(
      0,
      Math.min(1, (0.26 + 0.56 * s.facing - 0.05 * side) * s.shade * (s.back ? 0.78 : 1) + (highlight ? 0.04 : 0)),
    )
    const base = this.leafColor(s.tone)
    const clumps = vary.clumps
    for (let k = 0; k < clumps; k++) {
      const u = clumps === 1 ? 0 : (k - (clumps - 1) / 2) / ((clumps - 1) / 2)
      const fork = vary.fork && k === clumps - 1 ? vary.bulge : 0
      this.fillSprig(
        rootX,
        rootY,
        tipX + tang * u * (s.back ? 0.28 : 0.34) + tang * fork * 0.12,
        tipY + Math.abs(u) * h * (s.back ? 0.016 : 0.008),
        tang *
          (s.back ? 0.3 : 0.38) *
          vary.fat *
          (1 - Math.abs(u) * 0.1) *
          (1 + (1 - Math.abs(s.facing)) * 0.32),
        lit * (1 - Math.abs(u) * 0.08),
        s.facing > 0.4 && k === Math.floor(clumps / 2),
        base,
        vary,
      )
    }
  }

  /** Stable per leaf. Back-of-tree leaves droop more and stay narrower. */
  private leafVary(seed: number, back: boolean) {
    const n = (shift: number) => {
      const x = Math.sin(seed * 12.9898 + shift * 78.233) * 43758.5453
      return x - Math.floor(x)
    }
    return {
      bulge: (n(1) * 2 - 1) * (back ? 1 : 0.55),
      fat: (back ? 0.55 : 0.78) + n(2) * (back ? 0.3 : 0.4),
      droop: (back ? 1.25 : 0.7) + n(3) * (back ? 0.6 : 0.4),
      reach: (back ? 0.92 : 0.78) + n(4) * 0.3,
      fork: n(5) > (back ? 0.42 : 0.74),
      clumps: back ? (n(6) > 0.55 ? 2 : 1) : n(6) > 0.45 ? 3 : 2,
    }
  }

  private leafColor(tone: number) {
    if (this.foliage === 'lime') return FOLIAGE_LIME
    if (this.foliage === 'custom') return this.foliageColor
    if (this.foliage === 'mix') return tone % 2 === 0 ? this.foliageMixA : this.foliageMixB
    return FOLIAGE_GREEN
  }

  private fillSprig(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    lit: number,
    tipBright: boolean,
    base: string,
    vary: { bulge: number; droop: number; reach: number },
  ) {
    const ctx = this.ctx
    const dx = (x1 - x0) * vary.reach
    const dy = (y1 - y0) * vary.reach
    const len = Math.hypot(dx, dy) || 1
    let px = -dy / len
    let py = dx / len
    if (py < 0) {
      px = -px
      py = -py
    }
    const droop = Math.min(22, len * 0.1) * vary.droop
    const b = vary.bulge
    const xT = x0 + dx
    const yT = y0 + dy
    const up = 0.46 + b * 0.08
    const down = 0.52 - b * 0.06
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.quadraticCurveTo(
      x0 + dx * 0.4 - px * width * up,
      y0 + dy * 0.34 - py * width * up,
      xT - px * width * 0.06,
      yT - py * width * 0.04,
    )
    ctx.quadraticCurveTo(
      xT + px * droop * 0.15,
      yT + py * (width * 0.08 + droop * 0.85),
      x0 + dx * 0.56 + px * width * down,
      y0 + dy * 0.6 + py * (width * down + droop * 0.28),
    )
    ctx.quadraticCurveTo(
      x0 + dx * 0.18 + px * width * 0.22,
      y0 + dy * 0.22 + py * droop * 0.15,
      x0,
      y0,
    )
    ctx.closePath()
    const g = ctx.createLinearGradient(x0, y0, xT, yT + droop)
    g.addColorStop(0, this.firTone(base, lit * 0.5))
    g.addColorStop(0.62, this.firTone(base, lit))
    g.addColorStop(1, this.firTone(base, Math.min(1, lit + (tipBright ? 0.22 : 0.06))))
    ctx.fillStyle = g
    ctx.fill()
  }

  private firTone(hex: string, lit: number) {
    const t = Math.max(0, Math.min(1, lit))
    const h = hex.replace('#', '')
    const v = Number.parseInt(h.slice(0, 6), 16)
    const r = (v >> 16) & 255
    const g = (v >> 8) & 255
    const b = v & 255
    const shade = 0.26 + 0.74 * t
    const lift = t * t * 0.28
    const ch = (c: number, light: number) => Math.max(0, Math.min(255, Math.round(c * shade + light * lift)))
    return `rgb(${ch(r, 244)},${ch(g, 255)},${ch(b, 220)})`
  }

  private drawWrappedLights(
    w: number,
    h: number,
    t: number,
    highlight: boolean,
    rot: number,
    pass: 'back' | 'front',
  ) {
    const ctx = this.ctx
    const rows = [
      { y: 0.26, span: 0.05, turns: 1.15, phase: 0.3 },
      { y: 0.44, span: 0.055, turns: 1.2, phase: 1.7 },
      { y: 0.62, span: 0.06, turns: 1.25, phase: 2.8 },
    ]
    for (const row of rows) {
      let prev: { x: number; y: number; facing: number } | null = null
      for (let i = 0; i <= 56; i++) {
        const u = i / 56
        const y = row.y + (u - 0.5) * row.span
        const ang = row.phase + u * Math.PI * 2 * row.turns - rot
        const facing = Math.cos(ang)
        const show = pass === 'back' ? facing < 0.08 : facing >= 0.08
        const rad = treeHalfAt(y) * 0.8 * (1 + facing * 0.1)
        const x = w * (0.5 + Math.sin(ang) * rad)
        const yy = h * (y + 0.012) + h * Math.max(0, facing) * 0.01
        const prevShow = prev ? (pass === 'back' ? prev.facing < 0.08 : prev.facing >= 0.08) : false
        if (prev && show && prevShow) {
          ctx.beginPath()
          ctx.moveTo(prev.x, prev.y)
          ctx.lineTo(x, yy)
          const alpha = pass === 'back' ? 0.16 : highlight ? 0.55 : 0.36
          ctx.strokeStyle = `rgba(212, 168, 84, ${alpha})`
          ctx.lineWidth = pass === 'front' ? 1.35 : 1
          ctx.stroke()
        }
        if (show && i % 4 === 0) {
          const tw = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.4 + i + row.phase))
          const bulbR = (pass === 'front' ? 2.7 : 2) + (i % 3) * 0.35
          const alpha = (pass === 'back' ? 0.32 : 0.95) * tw
          ctx.beginPath()
          ctx.arc(x, yy, bulbR, 0, Math.PI * 2)
          ctx.fillStyle = i % 5 === 0 ? `rgba(196, 48, 58, ${alpha})` : `rgba(255, 214, 130, ${alpha})`
          ctx.fill()
          if (pass === 'front') {
            ctx.beginPath()
            ctx.arc(x - bulbR * 0.28, yy - bulbR * 0.32, bulbR * 0.28, 0, Math.PI * 2)
            ctx.fillStyle = `rgba(255,255,255,${0.75 * tw})`
            ctx.fill()
          }
        }
        prev = { x, y: yy, facing }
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
