import './style.css'
import { App } from './app'

/** Crawlers need absolute OG URLs; resolve against the deployed origin. */
function absolutizeOgTags() {
  const origin = window.location.origin
  for (const sel of ['meta[property="og:image"]', 'meta[name="twitter:image"]', 'meta[property="og:url"]']) {
    const el = document.querySelector(sel)
    if (!el) continue
    const content = el.getAttribute('content')
    if (content && content.startsWith('/')) {
      el.setAttribute('content', new URL(content, origin).href)
    }
  }
  let urlMeta = document.querySelector('meta[property="og:url"]')
  if (!urlMeta) {
    urlMeta = document.createElement('meta')
    urlMeta.setAttribute('property', 'og:url')
    document.head.appendChild(urlMeta)
  }
  urlMeta.setAttribute('content', `${origin}${window.location.pathname}`)
}

absolutizeOgTags()

const root = document.querySelector<HTMLElement>('#app')
if (!root) throw new Error('#app missing')

const app = new App(root)
void app.start()
