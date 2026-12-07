import { createHmac, timingSafeEqual } from 'node:crypto'

declare const Netlify: { env: { get(name: string): string | undefined } }

export const model = 'gen4_turbo'

export function runwayKey() {
  return Netlify.env.get('RUNWAYML_API_SECRET')?.trim()
}

export function json(data: object, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { ...headers, 'Cache-Control': 'no-store' } })
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof ApiError) return json({ error: error.message }, error.status)
  return json({ error: 'Server tidak dapat memproses permintaan. Coba lagi nanti.' }, 500)
}

export async function runwayRequest(path: string, key: string, data?: object) {
  let response: Response
  try {
    response = await fetch(`https://api.dev.runwayml.com/v1${path}`, {
      method: data ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        'X-Runway-Version': '2024-11-06',
        ...(data && { 'Content-Type': 'application/json' }),
      },
      body: data ? JSON.stringify(data) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new ApiError(502, 'Tidak dapat menghubungi Runway. Coba lagi nanti.')
  }
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(503, 'Kunci API Runway ditolak. Hubungi pengelola situs.')
    }
    if (response.status === 402) throw new ApiError(503, 'Kredit API Runway tidak mencukupi.')
    if (response.status === 404 && !data) throw new ApiError(404, 'Proses video tidak ditemukan.')
    if (response.status === 429) throw new ApiError(429, 'Batas permintaan tercapai. Coba lagi nanti.')
    if (data && [400, 413, 422].includes(response.status)) {
      throw new ApiError(422, 'Runway menolak foto atau pengaturan ini. Coba foto atau prompt lain.')
    }
    throw new ApiError(502, 'Runway tidak dapat memproses permintaan. Coba lagi nanti.')
  }
  try {
    return await response.json()
  } catch {
    throw new ApiError(502, 'Runway mengirim respons yang tidak dapat dibaca.')
  }
}

const taskIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function sign(payload: string, key: string) {
  return createHmac('sha256', key).update(`rafadigitalid:runway-task:v1:${payload}`).digest()
}

export function issueJobId(taskId: unknown, key: string) {
  if (typeof taskId !== 'string' || !taskIdPattern.test(taskId)) {
    throw new ApiError(502, 'Runway tidak mengembalikan ID proses yang valid.')
  }
  const payload = `${taskId}.${Date.now() + 2 * 60 * 60 * 1000}`
  return `${payload}.${sign(payload, key).toString('base64url')}`
}

export function readJobId(token: string, key: string) {
  const parts = token.split('.')
  const [taskId, expires, signature] = parts
  if (parts.length !== 3 || !taskIdPattern.test(taskId) || !/^\d{13}$/.test(expires)
      || !/^[\w-]{43}$/.test(signature)
      || !timingSafeEqual(sign(`${taskId}.${expires}`, key), Buffer.from(signature, 'base64url'))) {
    throw new ApiError(404, 'Proses video tidak ditemukan.')
  }
  if (Number(expires) <= Date.now()) throw new ApiError(410, 'Tautan hasil video sudah kedaluwarsa.')
  return taskId
}
