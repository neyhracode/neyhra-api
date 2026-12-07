/* upscale image
   by: FruatreMaou
   tags: -
   source: https://www.snippetlearn.web.id/snippets/b98340b5-ba09-48c5-9385-4a92981057b1
*/

import crypto from 'node:crypto'

const LOGIN_API = 'https://login.nero.com'
const NERO_API = 'https://ai.nero.com'
const CLIENT_ID = 'imgsr-web'
const CLIENT_SECRET_KEY = 'nBSNiufN75sNXpMz7JEQIfgJnQqVs5k3'
const TICKET_KEY = 'vhjkfrbhufidsajr'

export const NERO_UPSCALE_MODELS = {
    photo: 'imgsr_phov3',
    cartoon: 'imgsr_aniv3',
    anime: 'imgsr_aniv3',
    standard: 'imgsr_stdv3',
    text: 'imgsr_text',
    sharp: 'imgsr_sharp'
}

function md5Hex(str) {
    return crypto.createHash('md5').update(str, 'utf8').digest('hex')
}

function zeroPad(buf, blockSize = 16) {
    const rem = buf.length % blockSize
    if (rem === 0) return buf
    return Buffer.concat([buf, Buffer.alloc(blockSize - rem, 0)])
}

function encryptAes(data, keyString) {
    const keyHex = md5Hex(keyString)
    const ivHex = md5Hex(keyHex).slice(0, 16)
    const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(keyHex, 'utf8'), Buffer.from(ivHex, 'utf8'))
    cipher.setAutoPadding(false)
    const plain = zeroPad(Buffer.from(typeof data === 'string' ? data : JSON.stringify(data), 'utf8'))
    return Buffer.concat([cipher.update(plain), cipher.final()]).toString('base64')
}

function encryptTicket(payload) {
    return Buffer.from(encryptAes(payload, TICKET_KEY), 'utf8').toString('base64')
}

/**
 * Upscale gambar via Nero AI Image Upscaler menggunakan URL gambar publik
 * (langsung ke /api/v2/task tanpa perlu endpoint upload yang ber-Turnstile).
 *
 * @param {string} imageUrl URL gambar publik (http/https)
 * @param {{
 *   model?: 'photo'|'cartoon'|'anime'|'standard'|'text'|'sharp',
 *   scale?: 2|4,
 *   faceEnhance?: boolean,
 *   timeoutMs?: number,
 *   pollIntervalMs?: number,
 *   downloadBuffer?: boolean
 * }} [options]
 */
export async function neroUpscale(imageUrl, options = {}) {
    if (!imageUrl || !/^https?:\/\//i.test(String(imageUrl).trim())) {
        throw new Error('URL gambar publik (http/https) wajib diisi.')
    }

    const modelKey = String(options.model || 'photo').toLowerCase()
    const taskType = NERO_UPSCALE_MODELS[modelKey] || NERO_UPSCALE_MODELS.photo
    const scale = Number(options.scale) === 4 ? 4 : 2
    const faceEnhance = Boolean(options.faceEnhance)
    const timeoutMs = Math.max(10000, Number(options.timeoutMs) || 60000)
    const pollIntervalMs = Math.max(1000, Number(options.pollIntervalMs) || 2000)
    const downloadBuffer = options.downloadBuffer !== false

    const machineCode = crypto.randomBytes(10).toString('hex')
    const clientSecret = encryptAes({ client_id: CLIENT_ID, machine_code: machineCode }, CLIENT_SECRET_KEY)

    const authRes = await fetch(`${LOGIN_API}/api/oauth/token`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Origin: NERO_API,
            Referer: `${NERO_API}/`
        },
        body: JSON.stringify({
            grant_type: 'client_credentials',
            machine_code: machineCode,
            client_id: CLIENT_ID,
            client_secret: clientSecret,
            scope: 'user'
        })
    })
    const authJson = await authRes.json().catch(() => null)
    if (!authRes.ok || !authJson?.access_token) {
        throw new Error(authJson?.error_description || authJson?.error || `Nero auth gagal (HTTP ${authRes.status})`)
    }

    const body = {
        image: String(imageUrl).trim(),
        client_id: CLIENT_ID,
        param_dict: {
            model_scale: scale,
            face_enhance: faceEnhance
        }
    }

    const taskRes = await fetch(`${NERO_API}/api/v2/task`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authJson.access_token}`,
            'x-client-id': CLIENT_ID,
            Origin: NERO_API,
            Referer: `${NERO_API}/`
        },
        body: JSON.stringify({
            body,
            ticket: encryptTicket(body),
            type: taskType,
            client_id: CLIENT_ID
        })
    })
    const taskJson = await taskRes.json().catch(() => null)
    if (!taskRes.ok || !taskJson?.task_id) {
        throw new Error(taskJson?.msg || taskJson?.error || `Gagal membuat task Nero (HTTP ${taskRes.status})`)
    }

    const deadline = Date.now() + timeoutMs
    let finalResult = null
    while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, pollIntervalMs))
        const stRes = await fetch(`${NERO_API}/api/v2/task/status?task_id=${encodeURIComponent(taskJson.task_id)}`, {
            headers: {
                Authorization: `Bearer ${authJson.access_token}`,
                'x-client-id': CLIENT_ID
            }
        })
        const stJson = await stRes.json().catch(() => null)
        if (!stRes.ok || !stJson) continue

        if (stJson.status === 'done' && stJson.result?.output) {
            finalResult = stJson.result
            break
        }
        if (stJson.status === 'failed' || stJson.status === 'error') {
            throw new Error(stJson.result?.error || stJson.msg || 'Proses upscale Nero gagal.')
        }
    }

    if (!finalResult?.output) {
        throw new Error('Timeout menunggu hasil upscale Nero AI.')
    }

    let buffer = null
    if (downloadBuffer) {
        const outRes = await fetch(finalResult.output)
        if (outRes.ok) {
            buffer = Buffer.from(await outRes.arrayBuffer())
        }
    }

    return {
        ok: true,
        taskId: taskJson.task_id,
        model: modelKey,
        taskType,
        scale,
        url: finalResult.output,
        buffer,
        width: finalResult.img_out_w || null,
        height: finalResult.img_out_h || null,
        filesize: finalResult.filesize || buffer?.length || null,
        duration: finalResult.duration || null
    }
}

export default neroUpscale