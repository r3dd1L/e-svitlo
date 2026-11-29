import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { getCatalog, getAddress } from './dtek.js'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'dtek-api',
      configureServer(server) {
        server.middlewares.use('/api/dtek', async (req, res, next) => {
          try {
            if (req.url?.startsWith('/catalog')) {
              const city = new URL(req.url, 'http://localhost').searchParams.get('city')
              const catalog = await getCatalog()
              const value = city ? { ...catalog, streets: { [city]: catalog.streets?.[city] || [] } } : catalog
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(value))
              return
            }
            if (req.url === '/address' && req.method === 'POST') {
              let body = ''
              for await (const chunk of req) body += chunk
              const data = await getAddress(JSON.parse(body).city, JSON.parse(body).street, JSON.parse(body).house)
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(data))
              return
            }
            next()
          } catch (error) {
            res.statusCode = 502
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: error.message }))
          }
        })
      },
    },
  ],
})
