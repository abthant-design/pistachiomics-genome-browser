// sw.js: joins the genome pieces back into one file. Copy as-is.

const SPLIT_FILES = {
  'pistachio.fa.gz': {
    partSize: 20000000,
    totalSize: 139518594,
    parts: [
      'pistachio.fa.gz.part00',
      'pistachio.fa.gz.part01',
      'pistachio.fa.gz.part02',
      'pistachio.fa.gz.part03',
      'pistachio.fa.gz.part04',
      'pistachio.fa.gz.part05',
      'pistachio.fa.gz.part06',
    ],
  },
}

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  const scope = new URL(self.registration.scope)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) {
    return
  }
  const name = url.pathname.slice(scope.pathname.length)
  const info = SPLIT_FILES[name]
  if (info) {
    event.respondWith(serveSplit(event.request, info, scope))
  }
})

async function serveSplit(request, info, scope) {
  const { partSize, totalSize, parts } = info
  let start = 0
  let end = totalSize - 1
  const range = request.headers.get('Range')
  const m = range && /bytes=(\d*)-(\d*)/.exec(range)
  if (m) {
    if (m[1] === '') {
      start = Math.max(0, totalSize - Number(m[2]))
    } else {
      start = Number(m[1])
      if (m[2] !== '') {
        end = Math.min(Number(m[2]), totalSize - 1)
      }
    }
  }
  if (start > end || start >= totalSize) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${totalSize}` },
    })
  }

  const pieces = []
  for (let i = Math.floor(start / partSize); i <= Math.floor(end / partSize); i++) {
    const partStart = i * partSize
    const from = Math.max(start, partStart) - partStart
    const to = Math.min(end, partStart + partSize - 1) - partStart
    const res = await fetch(new URL(parts[i], scope), {
      headers: { Range: `bytes=${from}-${to}` },
    })
    if (!res.ok) {
      return new Response(`Could not load ${parts[i]} (${res.status})`, { status: 502 })
    }
    let buf = new Uint8Array(await res.arrayBuffer())
    if (res.status === 200) {
      // server ignored the range request and sent the whole piece
      buf = buf.subarray(from, to + 1)
    }
    pieces.push(buf)
  }

  const body = new Uint8Array(end - start + 1)
  let offset = 0
  for (const p of pieces) {
    body.set(p, offset)
    offset += p.length
  }
  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Length': String(body.length),
    'Accept-Ranges': 'bytes',
  }
  if (m) {
    headers['Content-Range'] = `bytes ${start}-${end}/${totalSize}`
    return new Response(body, { status: 206, headers })
  }
  return new Response(body, { status: 200, headers })
}
