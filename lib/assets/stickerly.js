/**
 * lib/stickerly.js — klien DIRECT ke API asli sticker.ly (api.sticker.ly).
 *
 * TANPA API key, TANPA pihak ketiga (theresav/rapidapi dsb). Dua endpoint
 * resmi app android sticker.ly yang dipakai:
 *
 *   1. SEARCH : POST https://api.sticker.ly/v4/stickerPack/smartSearch
 *      body   : { keyword, enabledKeywordSearch, filter { sortBy, languages,
 *                minStickerCount, searchBy, stickerType, extendSearchResult } }
 *      hasil  : result.stickerPacks[] — packId, name, authorName, viewCount,
 *               exportCount, isAnimated, shareUrl, resourceUrlPrefix,
 *               resourceFiles[], trayIndex, user{}
 *
 *   2. DETAIL : GET https://api.sticker.ly/v3.1/stickerPack/<packId>
 *      hasil  : result.stickers[] + resourceUrlPrefix (paling segar; dipakai
 *               utk download pack dari URL/nomor supaya metadata lengkap).
 *
 *   Gambar   : <resourceUrlPrefix><fileName>  → PNG statis, WebP animasi.
 *   ZIP pack : <resourceUrlPrefix>pack.zip    → arsip semua stiker.
 *
 * Semua request pakai User-Agent app android (UA browser/web ditolak).
 * Kelas error: StickerlyError (kind: network | timeout | http | parse |
 * empty | invalid_url) — paritas bentuk TheresavError theresav.js.
 */

const API_BASE = 'https://api.sticker.ly'
/** UA app android — WAJIB; UA browser/curl polos ditolak sama API-nya. */
const APP_UA =
    'androidapp.stickerly/3.31.0 (M2006C3LG; U; Android 29; in-ID; id;)'

/** Timeout bawaan tiap request (ms). */
export const STICKERLY_TIMEOUT_MS = 20_000

// ---------------------------------------------------------------------------
// Error
// ---------------------------------------------------------------------------

export class StickerlyError extends Error {
    /**
     * @param {'network'|'timeout'|'http'|'parse'|'empty'|'invalid_url'} kind
     * @param {string} message
     */
    constructor(kind, message) {
        super(message)
        this.name = 'StickerlyError'
        this.kind = kind
    }
}

/** Selalu true — klien direct tidak butuh konfigurasi apa pun. */
export function isStickerlyConfigured() {
    return true
}

// ---------------------------------------------------------------------------
// Core request
// ---------------------------------------------------------------------------

async function apiFetch(path, { method = 'GET', body, timeoutMs = STICKERLY_TIMEOUT_MS } = {}) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
        const res = await fetch(`${API_BASE}${path}`, {
            method,
            headers: {
                'User-Agent': APP_UA,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: method === 'GET' ? undefined : JSON.stringify(body),
            signal: ctrl.signal,
        })

        // API balik 200 + body {"error":{...}} kalau pack tidak ada → anggap 404
        const text = await res.text()
        let json = null
        try {
            json = JSON.parse(text)
        } catch {
            /* biarkan null — dicek di bawah */
        }
        if (json?.error) {
            const code = json.error.errorCode || '?'
            throw new StickerlyError(
                'http',
                code === '404' || code === '20001'
                    ? 'Pack tidak ditemukan di sticker.ly.'
                    : `API sticker.ly balik error ${code}.`
            )
        }
        if (!res.ok) {
            throw new StickerlyError('http', `HTTP ${res.status} dari api.sticker.ly.`)
        }
        if (!json) {
            throw new StickerlyError('parse', `Respons bukan JSON: ${text.slice(0, 80)}…`)
        }
        return json
    } catch (e) {
        if (e instanceof StickerlyError) throw e
        if (e?.name === 'AbortError') {
            throw new StickerlyError('timeout', `sticker.ly tidak merespon dalam ${timeoutMs} ms.`)
        }
        throw new StickerlyError('network', `Gagal terhubung ke api.sticker.ly: ${e?.message || e}`)
    } finally {
        clearTimeout(timer)
    }
}

// ---------------------------------------------------------------------------
// Normalisasi pack → bentuk yang dipakai plugin (paritas theresav.js)
// ---------------------------------------------------------------------------

/** URL gambar absolut utk satu fileName pack. Pure. */
export function packImageUrl(pack, fileName) {
    return `${pack.resourceUrlPrefix || ''}${fileName}`
}

/**
 * Thumbnail pack = stiker index trayIndex (default 0). Pure.
 * Dipakai di hasil search (resourceFiles) maupun detail pack (stickers).
 */
export function packThumbnail(pack) {
    const files = pack.stickers?.length
        ? pack.stickers.map((s) => s.fileName)
        : (pack.resourceFiles || [])
    const i = typeof pack.trayIndex === 'number' ? pack.trayIndex : 0
    const fileName = files[Math.min(i, Math.max(files.length - 1, 0))]
    return fileName ? packImageUrl(pack, fileName) : null
}

function normalizePack(raw) {
    // hasil search: file ada di resourceFiles[]; hasil detail: stickers[]
    const stickerFiles = raw.stickers?.length
        ? raw.stickers.map((s) => s.fileName)
        : (raw.resourceFiles || [])
    const isAnim = !!raw.isAnimated
    const stickers = stickerFiles.map((fileName) => ({
        fileName,
        isAnimated: isAnim,
    }))
    return {
        packId: raw.packId,
        name: raw.name || '',
        author: raw.authorName || raw.owner || '',
        user: raw.user || null,
        stickerCount: stickers.length,
        isAnimated: isAnim,
        viewCount: raw.viewCount || 0,
        exportCount: raw.exportCount || 0,
        url: raw.shareUrl || (raw.packId ? `https://sticker.ly/s/${raw.packId}` : ''),
        resourceUrlPrefix: raw.resourceUrlPrefix || '',
        resourceZip: raw.resourceZip || 'pack.zip',
        trayIndex: typeof raw.trayIndex === 'number' ? raw.trayIndex : 0,
        stickers,
    }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Search pack stiker.
 * @param {string} query
 * @param {{timeoutMs?:number}} [opts]
 * @returns {Promise<{query:string, total:number, packs:Array<object>}>}
 */
export async function stickerlySearch(query, { timeoutMs = STICKERLY_TIMEOUT_MS } = {}) {
    const q = String(query || '').trim()
    if (!q) throw new StickerlyError('empty', 'Query kosong.')

    const data = await apiFetch('/v4/stickerPack/smartSearch', {
        method: 'POST',
        timeoutMs,
        body: {
            keyword: q,
            enabledKeywordSearch: true,
            filter: {
                extendSearchResult: false,
                sortBy: 'RECOMMENDED',
                languages: ['ALL'],
                minStickerCount: 5,
                searchBy: 'ALL',
                stickerType: 'ALL',
            },
        },
    })

    const rawPacks = data?.result?.stickerPacks || []
    if (!rawPacks.length) {
        throw new StickerlyError('empty', `Tidak ada pack stiker untuk "${q}".`)
    }
    const packs = rawPacks.map(normalizePack)
    return { query: q, total: data?.result?.totalCount ?? packs.length, packs }
}

/**
 * Ambil metadata pack full (dipakai sebelum kirim pack).
 * @param {string} urlOrId URL share (https://sticker.ly/s/XXXX) atau packId langsung
 * @param {{timeoutMs?:number}} [opts]
 * @returns {Promise<object>} pack ternormalisasi (stickers[] lengkap)
 */
export async function stickerlyDownload(urlOrId, { timeoutMs = STICKERLY_TIMEOUT_MS } = {}) {
    const packId = extractStickerlyPackId(urlOrId)
    if (!packId) {
        throw new StickerlyError('invalid_url', `Bukan link/packId sticker.ly yang valid: ${urlOrId}`)
    }

    const data = await apiFetch(`/v3.1/stickerPack/${encodeURIComponent(packId)}`, { timeoutMs })
    const raw = data?.result
    if (!raw || !raw.packId) {
        throw new StickerlyError('parse', 'Respons pack dari sticker.ly tidak berbentuk.')
    }
    return normalizePack(raw)
}

/**
 * Ekstrak packId dari input apa pun bentuknya. Pure.
 * @returns {string|null} packId uppercase (mis. "FICTIG") atau null
 */
export function extractStickerlyPackId(input) {
    const s = String(input || '').trim()
    if (!s) return null
    // full URL: https://sticker.ly/s/FICTIG?utm... / /id/s/... dsb.
    const m = s.match(/sticker\.ly\/(?:[a-z-]{2,5}\/)?s\/([A-Za-z0-9]+)/i)
    if (m) return m[1].toUpperCase()
    // packId telanjang (6 karakter alfanumerik, bukan query multi-kata)
    if (/^[A-Za-z0-9]{6}$/.test(s)) return s.toUpperCase()
    return null
}

/** Kompatibilitas plugin lama: alias extractStickerlyUrl → packId. */
export function extractStickerlyUrl(input) {
    return extractStickerlyPackId(input)
}
