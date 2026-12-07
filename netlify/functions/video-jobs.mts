import { ApiError, errorResponse, json, model, readJobId, runwayKey, runwayRequest } from '../lib/runway.mts'

export default async function jobs(request: Request, context: { params: { id?: string } }) {
  try {
    const key = runwayKey()
    const pathname = new URL(request.url).pathname
    const route = pathname.replace(/\/$/, '')
    if (route === '/api/health') return json(key ? { provider: 'runway', model } : { provider: null })
    if (!key) throw new ApiError(503, 'Layanan video belum dikonfigurasi.')

    const token = context.params.id ?? ''
    const task = await runwayRequest(`/tasks/${readJobId(token, key)}`, key)
    if (task?.status === 'SUCCEEDED') {
      const output = videoOutput(task.output?.[0])
      if (route.endsWith('/video')) return await streamVideo(request, output)
      return json({ status: 'done', videoUrl: `/api/jobs/${token}/video` })
    }
    if (route.endsWith('/video')) throw new ApiError(404, 'Hasil video belum tersedia.')
    if (task?.status === 'FAILED' || task?.status === 'CANCELLED') {
      return json({ status: 'failed', error: 'Runway tidak dapat membuat video ini. Coba foto atau prompt lain.' })
    }
    if (task?.status === 'PENDING' || task?.status === 'THROTTLED') return json({ status: 'queued' })
    if (task?.status === 'RUNNING') {
      const progress = task.progress
      return json({ status: 'processing', ...(typeof progress === 'number' && progress > 0 && progress <= 1
        ? { progress: Math.min(99, Math.round(progress * 100)) } : {}) })
    }
    throw new ApiError(502, 'Status video dari Runway tidak dikenali.')
  } catch (error) {
    return errorResponse(error)
  }
}

export const config = {
  path: ['/api/health', '/api/jobs/:id', '/api/jobs/:id/video'],
  method: 'GET',
}

function videoOutput(output: unknown) {
  const url = typeof output === 'string' ? URL.parse(output) : null
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password
      || !url.hostname.endsWith('.cloudfront.net')) {
    throw new ApiError(502, 'Runway tidak mengembalikan tautan hasil yang valid.')
  }
  return url
}

async function streamVideo(request: Request, url: URL) {
  const range = request.headers.get('Range')
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) throw new ApiError(416, 'Rentang video tidak valid.')
  let video: Response
  try {
    video = await fetch(url, {
      headers: range ? { Range: range } : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
    })
  } catch {
    throw new ApiError(502, 'Hasil video tidak dapat diambil dari Runway.')
  }
  if (video.status === 416) {
    await video.body?.cancel()
    const contentRange = video.headers.get('Content-Range')
    return json({ error: 'Rentang video tidak tersedia.' }, 416, contentRange ? { 'Content-Range': contentRange } : {})
  }
  const contentType = video.headers.get('Content-Type')?.split(';')[0].toLowerCase()
  if (!video.ok || !video.body || !['video/mp4', 'application/octet-stream', 'binary/octet-stream'].includes(contentType ?? '')) {
    await video.body?.cancel()
    throw new ApiError(502, 'Hasil video tidak dapat diambil atau sudah kedaluwarsa.')
  }
  if (Number(video.headers.get('Content-Length')) > 19_000_000) {
    await video.body.cancel()
    throw new ApiError(413, 'Hasil video melebihi batas unduhan situs. Coba durasi yang lebih pendek.')
  }
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'video/mp4',
    'X-Content-Type-Options': 'nosniff',
  })
  for (const name of ['Accept-Ranges', 'Content-Length', 'Content-Range']) {
    const value = video.headers.get(name)
    if (value) headers.set(name, value)
  }
  return new Response(video.body, { status: video.status, headers })
}
