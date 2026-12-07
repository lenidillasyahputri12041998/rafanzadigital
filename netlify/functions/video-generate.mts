import { ApiError, errorResponse, issueJobId, json, model, runwayKey, runwayRequest } from '../lib/runway.mts'

const maxImageBytes = 3 * 1024 * 1024
const ratios = new Map([['9:16', '720:1280'], ['16:9', '1280:720'], ['1:1', '960:960']])
const cameras = new Map([
  ['static', 'locked-off camera'], ['zoom_in', 'zoom in'], ['zoom_out', 'zoom out'],
  ['pan_left', 'pan left'], ['pan_right', 'pan right'], ['tilt_up', 'tilt up'], ['orbit', 'orbit the subject'],
])
const characters = new Map([
  ['subtle', 'subtle movement'], ['none', 'remain still'], ['smile', 'smile'],
  ['head_turn', 'turn the head'], ['walk', 'walk'], ['dynamic', 'dynamic movement'],
])

export default async function generate(request: Request) {
  try {
    const origin = request.headers.get('Origin')
    if (origin && origin !== new URL(request.url).origin) throw new ApiError(403, 'Asal permintaan tidak diizinkan.')
    const key = runwayKey()
    if (!key) throw new ApiError(503, 'Layanan video belum dikonfigurasi.')
    const data = await generationInput(request)
    const task = await runwayRequest('/image_to_video', key, data)
    return json({ jobId: issueJobId(task?.id, key) }, 202)
  } catch (error) {
    return errorResponse(error)
  }
}

export const config = {
  path: '/api/generate',
  method: 'POST',
  rateLimit: { windowLimit: 6, windowSize: 60, aggregateBy: ['domain'] },
}

export async function generationInput(request: Request) {
  if (Number(request.headers.get('Content-Length')) > maxImageBytes + 32_768) {
    throw new ApiError(413, 'Foto terlalu besar untuk diunggah. Pilih foto yang lebih kecil.')
  }
  if (!/^multipart\/form-data\s*;/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new ApiError(415, 'Unggah foto sebagai formulir multipart.')
  }
  const form = await request.formData().catch(() => { throw new ApiError(400, 'Formulir unggahan tidak dapat dibaca.') })
  const image = form.get('image')
  if (!(image instanceof File) || image.size === 0) throw new ApiError(400, 'Pilih foto yang tidak kosong.')
  if (image.size > maxImageBytes) throw new ApiError(413, 'Unggahan maksimal 3 MB setelah foto disiapkan.')

  const text = form.get('prompt')
  const prompt = typeof text === 'string' ? text.trim() : ''
  if (prompt.length < 3 || prompt.length > 750) throw new ApiError(400, 'Tulis prompt antara 3 dan 750 karakter.')

  const duration = String(form.get('duration'))
  const ratio = ratios.get(String(form.get('ratio')))
  const camera = cameras.get(String(form.get('camera')))
  const character = characters.get(String(form.get('character')))
  const intensity = Number(form.get('intensity'))
  if (!['5', '10'].includes(duration) || !ratio || !camera || !character || !Number.isInteger(intensity)
      || intensity < 10 || intensity > 100) {
    throw new ApiError(400, 'Pengaturan video tidak valid.')
  }

  const bytes = Buffer.from(await image.arrayBuffer())
  if (!isImage(bytes, image.type)) throw new ApiError(415, 'Gunakan foto JPG, PNG, atau WEBP yang valid.')
  return {
    model,
    promptImage: `data:${image.type};base64,${bytes.toString('base64')}`,
    promptText: `${prompt}\nCamera: ${camera}. Subject: ${character}. Motion intensity: ${intensity}%.`,
    ratio,
    duration: Number(duration),
  }
}

function isImage(bytes: Buffer, type: string) {
  if (type === 'image/jpeg') return bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
  if (type === 'image/png') return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
  if (type === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  return false
}
