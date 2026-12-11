import { resolveLiveChannel } from '../playlist/iptv.js'

const CACHE_TTL = 8 * 60 * 1000
const cache = new Map()
const pending = new Map()

export async function getLiveChannel(uri, { refresh = false } = {}) {
  const now = Date.now()
  const cached = cache.get(uri)

  if (!refresh && cached && cached.expiresAt > now) return cached.value

  if (pending.has(uri)) return pending.get(uri)

  const task = resolveLiveChannel(uri)
    .then((value) => {
      cache.set(uri, { value, expiresAt: Date.now() + CACHE_TTL })
      return value
    })
    .finally(() => pending.delete(uri))

  pending.set(uri, task)
  return task
}
