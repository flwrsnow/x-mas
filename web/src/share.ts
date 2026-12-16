export type SharePayload = {
  url?: string
  title?: string
  text?: string
  file?: File
}

export function canNativeShare(data?: SharePayload): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
  if (!data) return true
  try {
    if (typeof navigator.canShare === 'function') {
      const probe: ShareData = {}
      if (data.title) probe.title = data.title
      if (data.text) probe.text = data.text
      if (data.url) probe.url = data.url
      if (data.file) probe.files = [data.file]
      return navigator.canShare(probe)
    }
    return true
  } catch {
    return Boolean(data.url || data.text || data.file)
  }
}

export function canShareFiles(): boolean {
  if (!canNativeShare()) return false
  try {
    const file = new File([new Blob(['x'], { type: 'image/png' })], 't.png', { type: 'image/png' })
    return typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false
  } catch {
    return false
  }
}

function captionWithoutLink(text: string | undefined, url: string): string | undefined {
  if (!text) return undefined
  const stripped = text.split(url).join('').replace(/\n{2,}/g, '\n').trim()
  return stripped || undefined
}

export async function nativeShare(data: SharePayload): Promise<'shared' | 'dismissed' | 'unavailable'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return 'unavailable'

  // A URL in the same payload makes KakaoTalk and Messages drop the photo and
  // show a link card instead. Send the picture first, with no link attached.
  const attempts: ShareData[] = []
  if (data.file) {
    const caption = captionWithoutLink(data.text, data.url ?? '')
    if (caption) attempts.push({ files: [data.file], title: data.title, text: caption })
    attempts.push({ files: [data.file], title: data.title })
  }
  if (data.url) {
    attempts.push({
      title: data.title,
      text: data.text,
      url: data.url,
    })
  }

  let lastErr: unknown
  for (const shareData of attempts) {
    if (
      !canNativeShare({
        title: shareData.title,
        text: shareData.text,
        url: shareData.url,
        file: shareData.files?.[0],
      })
    ) {
      continue
    }
    try {
      await navigator.share(shareData)
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'dismissed'
      lastErr = err
    }
  }
  if (lastErr) throw lastErr
  return 'unavailable'
}

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  const ok = document.execCommand('copy')
  ta.remove()
  if (!ok) throw new Error('copy failed')
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.split(/\n/).map((p) => p.trim()).filter(Boolean)
  const lines: string[] = []
  for (const para of paragraphs) {
    let line = ''
    for (const ch of para) {
      const next = line + ch
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line)
        line = ch
        if (lines.length >= maxLines) return lines
      } else {
        line = next
      }
    }
    if (line) lines.push(line)
    if (lines.length >= maxLines) break
  }
  if (lines.length > maxLines) {
    const clipped = lines.slice(0, maxLines)
    const last = clipped[maxLines - 1]
    clipped[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : '…'
    return clipped
  }
  return lines
}

function drawEnvelope(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, name: string) {
  const ew = width
  const eh = width * 0.68
  ctx.save()
  ctx.translate(x + ew / 2, y + eh / 2)
  ctx.rotate((-8 * Math.PI) / 180)
  ctx.shadowColor = 'rgba(40, 28, 12, 0.32)'
  ctx.shadowBlur = 22
  ctx.shadowOffsetY = 12
  ctx.fillStyle = '#fffaf3'
  ctx.fillRect(-ew / 2, -eh / 2, ew, eh)
  ctx.shadowColor = 'transparent'
  ctx.strokeStyle = 'rgba(168, 124, 62, 0.55)'
  ctx.lineWidth = 2
  ctx.strokeRect(-ew / 2, -eh / 2, ew, eh)

  ctx.beginPath()
  ctx.moveTo(-ew / 2, -eh / 2)
  ctx.lineTo(ew / 2, -eh / 2)
  ctx.lineTo(0, eh * 0.06)
  ctx.closePath()
  ctx.fillStyle = '#fffdf8'
  ctx.fill()
  ctx.strokeStyle = 'rgba(168, 124, 62, 0.35)'
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, eh * 0.02, ew * 0.085, 0, Math.PI * 2)
  ctx.fillStyle = '#b42332'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(-ew * 0.02, -eh * 0.01, ew * 0.028, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
  ctx.fill()

  const label = name.trim() || '편지'
  ctx.fillStyle = '#6d5330'
  ctx.font = `400 ${Math.max(18, ew * 0.13)}px "Gowun Dodum", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let shown = label
  const maxW = ew * 0.82
  while (shown.length > 1 && ctx.measureText(shown).width > maxW) shown = shown.slice(0, -1)
  if (shown !== label) shown = `${shown.slice(0, -1)}…`
  ctx.fillText(shown, 0, eh * 0.3)
  ctx.restore()
}

/** Compose a story-ready card PNG: tree frame + letter + message plate. */
export async function buildCardImage(opts: {
  treeFrame: Blob | HTMLCanvasElement
  to: string
  message: string
  from: string
}): Promise<Blob> {
  const W = 1080
  const H = 1920
  const out = document.createElement('canvas')
  out.width = W
  out.height = H
  const ctx = out.getContext('2d')
  if (!ctx) throw new Error('canvas unsupported')

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#8eb6d6')
  bg.addColorStop(0.42, '#d7e7f2')
  bg.addColorStop(1, '#f6f1e6')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const glow = ctx.createRadialGradient(W * 0.5, H * 0.32, 40, W * 0.5, H * 0.4, W * 0.55)
  glow.addColorStop(0, 'rgba(255, 214, 140, 0.45)')
  glow.addColorStop(0.5, 'rgba(196, 64, 74, 0.08)')
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  let bitmap: ImageBitmap | null = null
  const src: CanvasImageSource =
    opts.treeFrame instanceof Blob
      ? (bitmap = await createImageBitmap(opts.treeFrame))
      : opts.treeFrame
  const sw = bitmap?.width ?? (opts.treeFrame as HTMLCanvasElement).width
  const sh = bitmap?.height ?? (opts.treeFrame as HTMLCanvasElement).height
  const areaTop = 120
  const areaH = H * 0.62
  const scale = Math.min((W * 0.92) / sw, areaH / sh)
  const dw = sw * scale
  const dh = sh * scale
  const dx = (W - dw) / 2
  const dy = areaTop + (areaH - dh) / 2
  ctx.drawImage(src, dx, dy, dw, dh)
  bitmap?.close()
  drawEnvelope(ctx, dx + dw * 0.045, dy + dh * 0.045, Math.min(196, dw * 0.2), opts.to)

  // message plate
  const plateY = Math.round(H * 0.72)
  const plate = ctx.createLinearGradient(0, plateY, 0, H)
  plate.addColorStop(0, 'rgba(246, 241, 230, 0)')
  plate.addColorStop(0.08, 'rgba(246, 241, 230, 0.94)')
  plate.addColorStop(1, 'rgba(246, 241, 230, 0.98)')
  ctx.fillStyle = plate
  ctx.fillRect(0, plateY, W, H - plateY)

  const pad = 88
  const maxTextWidth = W - pad * 2
  const brandSize = 22
  const brandTop = H - 64
  const bottomLimit = brandTop - 48
  const contentTop = plateY + 32
  const toSize = 46
  const fromSize = 28
  let msgSize = 44
  let leading = 58

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'

  type PlateLine = { kind: 'to' | 'msg' | 'from'; text: string }
  const layoutLines = (): PlateLine[] => {
    const parts: PlateLine[] = []
    if (opts.to.trim()) parts.push({ kind: 'to', text: `To. ${opts.to.trim()}` })
    ctx.font = `400 ${msgSize}px "Gowun Dodum", sans-serif`
    const msg = opts.message.trim() || '따뜻한 연말 보내요.'
    for (const line of wrapLines(ctx, msg, maxTextWidth, 8)) parts.push({ kind: 'msg', text: line })
    if (opts.from.trim()) parts.push({ kind: 'from', text: `— ${opts.from.trim()}` })
    return parts
  }
  const blockHeight = (parts: PlateLine[]) => {
    let height = 0
    for (const part of parts) {
      if (part.kind === 'to') height += toSize + 16
      else if (part.kind === 'msg') height += leading
      else height += 12 + fromSize
    }
    return height
  }

  let parts = layoutLines()
  while (contentTop + blockHeight(parts) > bottomLimit && msgSize > 30) {
    msgSize -= 2
    leading = Math.max(msgSize + 8, leading - 3)
    parts = layoutLines()
  }

  let y = contentTop
  for (const part of parts) {
    if (y >= bottomLimit) break
    if (part.kind === 'to') {
      ctx.fillStyle = '#8d3a3a'
      ctx.font = `400 ${toSize}px "Gowun Dodum", sans-serif`
      ctx.fillText(part.text, W / 2, y)
      y += toSize + 16
    } else if (part.kind === 'msg') {
      ctx.fillStyle = '#2a241c'
      ctx.font = `400 ${msgSize}px "Gowun Dodum", sans-serif`
      ctx.fillText(part.text, W / 2, y)
      y += leading
    } else {
      y += 12
      ctx.fillStyle = '#6d5b42'
      ctx.font = `400 ${fromSize}px "Gowun Dodum", sans-serif`
      ctx.fillText(part.text, W / 2, y)
      y += fromSize
    }
  }

  ctx.fillStyle = '#8d6b3c'
  ctx.font = `400 ${brandSize}px "Gowun Dodum", sans-serif`
  ctx.fillText('Letter Tree', W / 2, brandTop)

  return new Promise((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('card encode failed'))), 'image/png')
  })
}

export async function recordCanvasClip(
  canvas: HTMLCanvasElement,
  durationMs = 2800,
): Promise<Blob> {
  const stream = canvas.captureStream(30)
  const mime =
    MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : MediaRecorder.isTypeSupported('video/mp4')
          ? 'video/mp4'
          : ''
  if (!mime) throw new Error('recording unsupported')

  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 })
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error('recording failed'))
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      resolve(new Blob(chunks, { type: mime.includes('mp4') ? 'video/mp4' : 'video/webm' }))
    }
  })

  recorder.start(100)
  await new Promise((r) => window.setTimeout(r, durationMs))
  if (recorder.state !== 'inactive') recorder.stop()
  return done
}

export function clipExtension(blob: Blob): string {
  if (blob.type.includes('mp4')) return 'mp4'
  return 'webm'
}

export function shareSupportLabel(): { native: boolean; files: boolean; record: boolean } {
  return {
    native: canNativeShare({ url: location.href, title: 'Letter Tree' }),
    files: canShareFiles(),
    record: typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined',
  }
}
