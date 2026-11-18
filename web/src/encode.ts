import type { CardPayload } from './types'

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/')
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4))
  const binary = atob(padded + pad)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

export async function encodePayload(payload: CardPayload): Promise<string> {
  const json = JSON.stringify(payload)
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))
  const buf = await new Response(stream).arrayBuffer()
  return toBase64Url(new Uint8Array(buf))
}

export async function decodePayload(hash: string): Promise<CardPayload | null> {
  try {
    const raw = hash.startsWith('#') ? hash.slice(1) : hash
    if (!raw.startsWith('c/')) return null
    const data = fromBase64Url(raw.slice(2))
    const stream = new Blob([data.buffer as ArrayBuffer])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
    const json = await new Response(stream).text()
    const parsed = JSON.parse(json) as CardPayload
    if (parsed.v !== 1 || !Array.isArray(parsed.glyphs)) return null
    return parsed
  } catch {
    return null
  }
}

export function buildShareUrl(encoded: string): string {
  const url = new URL(window.location.href)
  url.hash = `c/${encoded}`
  return url.toString()
}
