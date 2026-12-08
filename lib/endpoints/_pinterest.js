const PINTEREST_HOST = 'https://www.pinterest.com'
const SEARCH_API = `${PINTEREST_HOST}/resource/BaseSearchResource/get/`
const SEARCH_PAGE = `${PINTEREST_HOST}/search/pins/`
const APP_VERSION = 'cad034b'

const MAX_RESULTS = 50 // ini batas max nya, sesuaikan saja nanti

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
]

const ua = () => USER_AGENTS[(Math.random() * USER_AGENTS.length) | 0]

function apiHeaders(query) {
  return {
    'User-Agent': ua(),
    Accept: 'application/json, text/javascript, */*, q=0.01',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: `${SEARCH_PAGE}?q=${encodeURIComponent(query)}`,
    'X-Requested-With': 'XMLHttpRequest',
    'X-APP-VERSION': APP_VERSION,
    'X-Pinterest-Appstate': 'active',
    'X-Pinterest-PWS-Handler': 'www/search/[scope].js',
    'X-Pinterest-Source-Url': `/search/pins/?q=${query}`,
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
  }
}

function buildSearchUrl(query, bookmark = null) {
  const options = {
    appliedProductFilters: '---',
    auto_correction_disabled: false,
    query,
    redux_normalize_feed: true,
    rs: 'typed',
    scope: 'pins',
    source_id: `/search/pins/?q=${query}`,
    no_fetch_context_on_resource: false,
    page_size: 50, // tetap 50 per halaman
  }
  if (bookmark) options.bookmarks = [bookmark]
  const data = encodeURIComponent(JSON.stringify({ options, context: {} }))
  const src = encodeURIComponent(`/search/pins/?q=${query}`)
  return `${SEARCH_API}?source_url=${src}&data=${data}`
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function normalizePin(raw, variant = 'orig', full = false) {
  const imgs = raw?.images || {}
  const pick = (k) => (imgs[k]?.url ? { url: imgs[k].url, width: imgs[k].width, height: imgs[k].height } : null)
  const order = [variant, 'orig', '736x', '474x', '236x']
  let best = null
  for (const k of order) { best = pick(k); if (best) break }
  if (!best) return null
  const isVideo = !!(raw?.videos || raw?.story_pin_data?.pages?.some?.((p) => p?.videos))
  const pinUrl = raw.id ? `${PINTEREST_HOST}/pin/${raw.id}/` : null
  // Default ramping: cuma id, pinUrl, dan gambar sesuai variant. Sisanya hanya kalau full=true.
  if (!full) return { id: raw.id, pinUrl, image: best }
  const thumbs = {}
  for (const k of ['236x', '474x', '736x']) if (imgs[k]?.url) thumbs[k] = imgs[k].url
  return {
    id: raw.id,
    title: raw.grid_title || raw.title || '',
    description: (raw.description || '').trim(),
    altText: raw.seo_alt_text || raw.auto_alt_text || '',
    link: raw.link || null,
    pinUrl,
    pinner: raw?.pinner?.username || null,
    isVideo,
    width: best.width,
    height: best.height,
    image: best,
    thumbnails: thumbs,
  }
}

function extractPage(json) {
  const d = json?.resource_response?.data || {}
  return {
    results: Array.isArray(d.results) ? d.results : [],
    bookmark: json?.resource?.options?.bookmarks?.[0] || '-end-',
  }
}

async function fetchPage(query, bookmark = null, timeoutMs = 15_000) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const r = await fetch(buildSearchUrl(query, bookmark), {
      headers: apiHeaders(query),
      signal: ac.signal,
      redirect: 'follow',
    })
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`)
    return JSON.parse(await r.text())
  } finally {
    clearTimeout(t)
  }
}

export async function searchPins(query, opts = {}) {
  const { count = 5, variant = 'orig', excludeVideo = true, maxPages = 5, full = false } = opts
  if (!query?.trim()) throw new Error('query kosong')
  query = query.trim()

  // Batasi count maksimal 50
  const finalCount = Math.min(Math.max(1, count), MAX_RESULTS)

  const pages = []
  let bookmark = null
  let collected = 0
  // wanted tidak boleh melebihi MAX_RESULTS
  const wanted = Math.min(Math.max(finalCount * 3, 20), MAX_RESULTS)

  for (let p = 0; p < maxPages; p++) {
    const json = await fetchPage(query, bookmark)
    const { results, bookmark: bm } = extractPage(json)
    if (!results.length) break
    pages.push(json)
    collected += results.length
    bookmark = bm
    if (bookmark === '-end-' || collected >= wanted) break
  }

  const seen = new Set()
  const pins = []
  for (const pg of pages) {
    for (const raw of extractPage(pg).results) {
      if (raw?.type !== 'pin' || !raw?.id || seen.has(raw.id)) continue
      seen.add(raw.id)
      const pin = normalizePin(raw, variant, full)
      if (!pin) continue
      if (excludeVideo && pin.isVideo) continue
      pins.push(pin)
    }
  }

  if (!pins.length) return []
  shuffle(pins)
  // Potong sesuai finalCount (maks 50)
  return pins.slice(0, finalCount)
}

export default { searchPins }