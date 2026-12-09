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

/** Token from `?c=`, or from a legacy `#c/` link. Messengers drop the hash. */
export function cardTokenFromLocation(href: string = window.location.href): string {
  const url = new URL(href, 'http://localhost')
  const query = url.searchParams.get('c')
  if (query) return query
  const hash = url.hash.replace(/^#/, '')
  if (hash.startsWith('c/')) return hash.slice(2)
  return ''
}

export async function decodePayload(token: string): Promise<CardPayload | null> {
  try {
    let raw = token.trim()
    if (raw.startsWith('#')) raw = raw.slice(1)
    if (raw.startsWith('c/')) raw = raw.slice(2)
    if (!raw) return null
    const data = fromBase64Url(raw)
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
  url.hash = ''
  url.searchParams.set('c', encoded)
  return url.toString()
}
