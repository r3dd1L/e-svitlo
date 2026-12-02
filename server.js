import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getCatalog, getAddress } from './dtek.js'
import {
  getPublicKey,
  saveSubscription,
  removeSubscription,
  getSubscriptionSettings,
  startNotifications,
} from './notifications.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(__dirname, 'dist')
const port = Number(process.env.PORT || 4173)
const catalogCache = new Map()
const scheduleCache = new Map()
const startedAt = Date.now()

async function readJson(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 16384) throw new Error('Занадто великий запит')
  }
  try {
    return body ? JSON.parse(body) : {}
  } catch {
    const error = new Error('Некоректний JSON')
    error.statusCode = 400
    throw error
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()')
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }

  try {
    if (url.pathname === '/api/notifications/vapid-public-key') {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ publicKey: getPublicKey() }))
      return
    }
    if (url.pathname === '/api/notifications/subscribe' && req.method === 'POST') {
      const body = await readJson(req)
      if (!body.subscription?.endpoint) {
        res.statusCode = 400
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Некоректна push-підписка' }))
        return
      }
      saveSubscription(body.subscription, body.addresses, body.options)
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ status: 'subscribed' }))
      return
    }
    if (url.pathname === '/api/notifications/settings') {
      const endpoint = url.searchParams.get('endpoint')
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(getSubscriptionSettings(endpoint) || null))
      return
    }
    if (url.pathname === '/api/notifications/unsubscribe' && req.method === 'POST') {
      const body = await readJson(req)
      removeSubscription(body.endpoint)
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ status: 'unsubscribed' }))
      return
    }
    if (url.pathname === '/api/health') {
      if (req.method !== 'GET') {
        res.statusCode = 405
        res.setHeader('Allow', 'GET')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Метод не підтримується' }))
        return
      }
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-store')
      res.end(JSON.stringify({ status: 'ok', uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) }))
      return
    }
    if (url.pathname === '/api/dtek/catalog') {
      if (req.method !== 'GET') {
        res.statusCode = 405
        res.setHeader('Allow', 'GET')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Метод не підтримується' }))
        return
      }
      const city = url.searchParams.get('city')
      const cached = catalogCache.get('catalog')
      if (cached && Date.now() - cached.time < 15 * 60 * 1000) {
        const value = city ? { ...cached.value, streets: { [city]: cached.value.streets?.[city] || [] } } : cached.value
        res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); return
      }
      const catalog = await getCatalog()
      catalogCache.set('catalog', { time: Date.now(), value: catalog })
      const value = city ? { ...catalog, streets: { [city]: catalog.streets?.[city] || [] } } : catalog
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); return
    }
    if (url.pathname === '/api/dtek/address' && req.method === 'POST') {
      const body = await readJson(req)
      for (const field of ['city', 'street', 'house']) {
        if (typeof body[field] !== 'string' || !body[field].trim()) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Потрібні місто, вулиця та номер будинку' }))
          return
        }
      }
      if (Object.values(body).some((value) => typeof value === 'string' && value.length > 200)) {
        res.statusCode = 400
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Значення адреси занадто довгі' }))
        return
      }
      body.city = body.city.trim()
      body.street = body.street.trim()
      body.house = body.house.trim()
      const key = `${body.city}|${body.street}|${body.house}`.toLowerCase()
      const forceRefresh = body.refresh === true
      const cached = scheduleCache.get(key)
      if (!forceRefresh && cached && Date.now() - cached.time < 5 * 60 * 1000) {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'private, max-age=60')
        res.end(JSON.stringify(cached.value))
        return
      }
      const data = await getAddress(body.city, body.street, body.house)
      if (scheduleCache.size >= 500) scheduleCache.delete(scheduleCache.keys().next().value)
      scheduleCache.set(key, { time: Date.now(), value: data })
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); return
    }
    if (url.pathname === '/api/dtek/address') {
      res.statusCode = 405
      res.setHeader('Allow', 'POST')
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'Метод не підтримується' }))
      return
    }
  } catch (error) {
    if (error.statusCode === 400) {
      res.statusCode = 400
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: error.message }))
      return
    }
    if (url.pathname === '/api/dtek/catalog') {
      const stale = catalogCache.get('catalog')
      if (stale) {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'private, max-age=60')
        res.setHeader('Warning', '110 - Response Is Stale')
        res.end(JSON.stringify(stale.value))
        return
      }
    }
    if (url.pathname === '/api/dtek/address' && req.method === 'POST') {
      try {
        const body = await readJson(req)
        if (body.city && body.street && body.house) {
          const key = `${body.city.trim()}|${body.street.trim()}|${body.house.trim()}`.toLowerCase()
          const stale = scheduleCache.get(key)
          if (stale) {
            res.setHeader('Content-Type', 'application/json')
            res.setHeader('Cache-Control', 'private, max-age=60')
            res.setHeader('Warning', '110 - Response Is Stale')
            res.end(JSON.stringify(stale.value))
            return
          }
        }
      } catch {}
    }
    res.statusCode = error.statusCode || 502
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: error.message || 'Не вдалося отримати дані ДТЕК' }))
    return
  }

  if (url.pathname.startsWith('/api/')) {
    res.statusCode = 404
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'Маршрут API не знайдено' }))
    return
  }

  const requested = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '')
  let file = path.resolve(dist, requested)
  if (file !== dist && !file.startsWith(`${dist}${path.sep}`)) file = path.join(dist, 'index.html')
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html')
  const ext = path.extname(file)
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
  res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})

server.listen(port, '0.0.0.0', () => {
  console.log(`Svitlo running at http://localhost:${port}`)
  startNotifications()
})
