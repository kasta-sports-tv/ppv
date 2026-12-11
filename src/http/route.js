import { embedFromQuery, embedFromSource } from '../embed/context.js'
import { relayHls } from '../relay/hls.js'
import { resolveStream } from '../resolve/stream.js'
import { resolveEmbedStreamUrl } from '../embed/decrypt.js'
import { generatePlaylist } from '../playlist/iptv.js'
import { getLiveChannel } from '../resolve/live-cache.js'
import { json, readBody, text } from './respond.js'
import { serveStatic } from './static.js'

export async function onReq(req, res) {
  if (!req.headers.host) return text(res, 400, 'missing host')

  // Render terminates HTTPS before forwarding requests to the Node service.
  // Trust the forwarded protocol so every generated HLS relay URL stays HTTPS.
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
  const protocol = forwardedProto === 'https' ? 'https' : 'http'
  const loc = new URL(req.url ?? '/', `${protocol}://${req.headers.host}`)
  const { pathname, searchParams, origin } = loc

  // Apply CORS to successful responses and to every error response as well.
  // HLS players may request playlists, segments, byte ranges, and OPTIONS.
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Origin, Accept, Content-Type, Range, X-Requested-With')
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')
  res.setHeader('Access-Control-Max-Age', '86400')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  try {
    if (pathname === '/api/hls') {
      const target = searchParams.get('url')
      if (!target) return json(res, 400, { error: 'url required' })
      try {
        await relayHls(res, target, embedFromQuery(searchParams), origin)
      } catch (err) {
        text(res, 502, String(err.message || 'upstream error'))
      }
      return
    }

    if (pathname === '/api/stream') {
      if (req.method !== 'POST') return json(res, 405, { error: 'POST required' })
      return json(res, 200, await resolveStream(await readBody(req).catch(() => null), origin))
    }

    // Resolve an embed URL directly (for substreams).
    if (pathname === '/api/embed') {
      if (req.method !== 'POST') return json(res, 405, { error: 'POST required' })
      const body = await readBody(req).catch(() => null)
      const iframeUrl = body?.iframe
      if (!iframeUrl) return json(res, 400, { error: 'iframe url required' })

      try {
        const embed = embedFromSource({ data: iframeUrl })
        const streamUrl = await resolveEmbedStreamUrl(embed)
        const proxiedUrl = `${origin}/api/hls?url=${encodeURIComponent(streamUrl)}&embed=${encodeURIComponent(embed.path)}&embedOrigin=${encodeURIComponent(embed.origin)}`
        return json(res, 200, {
          ok: true,
          streamUrl,
          proxiedUrl,
          embed: embed.path,
          embedOrigin: embed.origin,
        })
      } catch (err) {
        return json(res, 500, { ok: false, stage: 'decrypt', error: String(err.message || err) })
      }
    }

    // IPTV M3U playlist — for TiviMate, IPTV Smarters, etc.
    if (pathname === '/playlist.m3u8' || pathname === '/playlist') {
      try {
        const category = searchParams.get('category') || ''
        const playlist = await generatePlaylist(origin, category || undefined)
        if (res.headersSent) return
        res.writeHead(200, {
          'Content-Type': 'application/x-mpegurl',
          'Content-Disposition': 'inline; filename="playlist.m3u8"',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        })
        res.end(playlist)
      } catch (err) {
        text(res, 502, String(err.message || 'playlist generation failed'))
      }
      return
    }

    // Stable event resource relay. Child playlists and segments use the event ID,
    // so an expired signed URL can be replaced without changing the player URL.
    if (pathname === '/live-resource') {
      const uri = searchParams.get('event') || ''
      const resource = searchParams.get('resource') || ''
      if (!uri || !resource) return text(res, 400, 'event and resource required')

      try {
        let current = await getLiveChannel(uri)
        const buildTarget = (streamUrl) => {
          if (!resource.startsWith('secure:')) return new URL(resource, streamUrl).href
          const stream = new URL(streamUrl)
          const prefix = stream.pathname.match(/^(.*\/secure\/[^/]+\/)/)
          if (!prefix) throw new Error('resolved stream URL has no secure token path')
          return `${stream.origin}${prefix[1]}${resource.slice(7)}`
        }
        let target = buildTarget(current.streamUrl)
        try {
          await relayHls(res, target, current.embed, origin, uri)
        } catch (err) {
          if (!/upstream (401|403)/i.test(String(err.message || err))) throw err
          current = await getLiveChannel(uri, { refresh: true })
          target = buildTarget(current.streamUrl)
          await relayHls(res, target, current.embed, origin, uri)
        }
      } catch (err) {
        text(res, 502, String(err.message || 'live resource relay failed'))
      }
      return
    }

    // Stable event entry point — resolve current provider URL and retry once
    // with a fresh token if the upstream rejects the current signed URL.
    if (pathname.startsWith('/live/')) {
      let uri = pathname.slice(6)
      if (uri.endsWith('.m3u8')) uri = uri.slice(0, -5)
      uri = decodeURIComponent(uri)
      if (!uri) return text(res, 400, 'channel uri required')

      try {
        let current = await getLiveChannel(uri)
        try {
          await relayHls(res, current.streamUrl, current.embed, origin, uri)
        } catch (err) {
          if (!/upstream (401|403)/i.test(String(err.message || err))) throw err
          current = await getLiveChannel(uri, { refresh: true })
          await relayHls(res, current.streamUrl, current.embed, origin, uri)
        }
      } catch (err) {
        text(res, 502, String(err.message || 'stream resolution failed'))
      }
      return
    }

    if (serveStatic(pathname, res)) return
    text(res, 404, 'not found')
  } catch (err) {
    json(res, 500, { ok: false, error: String(err.message || err) })
  }
}
