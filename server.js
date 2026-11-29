import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getCatalog, getAddress } from './dtek.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(__dirname, 'dist')
const port = Number(process.env.PORT || 4173)
const catalogCache = new Map()
const scheduleCache = new Map()

async function readJson(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 16384) throw new Error('Занадто великий запит')
  }
  return body ? JSON.parse(body) : {}
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }

  try {
    if (url.pathname === '/api/dtek/catalog') {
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
      const key = `${body.city}|${body.street}|${body.house}`.toLowerCase()
      const cached = scheduleCache.get(key)
      if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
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
  } catch (error) {
    res.statusCode = 502
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: error.message || 'Не вдалося отримати дані ДТЕК' }))
    return
  }

  let file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname)
  if (!file.startsWith(dist)) file = path.join(dist, 'index.html')
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html')
  const ext = path.extname(file)
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
  res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})

server.listen(port, '0.0.0.0', () => console.log(`Svitlo running at http://localhost:${port}`))
