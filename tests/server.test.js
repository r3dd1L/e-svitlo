import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const port = 43173
const baseUrl = `http://127.0.0.1:${port}`

async function waitForServer(process, timeoutMs = 10000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (process.exitCode !== null) throw new Error(`Server exited with code ${process.exitCode}`)
    try {
      const response = await fetch(`${baseUrl}/api/health`)
      if (response.ok) return
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Server did not start in time')
}

test('production server API and static app', async (t) => {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const serverProcess = spawn(globalThis.process.execPath, ['server.js'], {
    cwd: projectRoot,
    env: { ...globalThis.process.env, PORT: String(port) },
    stdio: 'ignore',
  })
  t.after(() => serverProcess.kill('SIGTERM'))

  await waitForServer(serverProcess)

  const health = await fetch(`${baseUrl}/api/health`)
  assert.equal(health.status, 200)
  assert.equal((await health.json()).status, 'ok')

  const catalog = await fetch(`${baseUrl}/api/dtek/catalog`)
  assert.equal(catalog.status, 200)
  const catalogData = await catalog.json()
  assert.ok(catalogData.streets)
  assert.ok(Object.keys(catalogData.streets).length > 100)

  const missing = await fetch(`${baseUrl}/api/dtek/address`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ city: 'м. Дніпро', street: '', house: '1' }),
  })
  assert.equal(missing.status, 400)
  assert.match((await missing.json()).error, /Потрібні/)

  const malformed = await fetch(`${baseUrl}/api/dtek/address`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  })
  assert.equal(malformed.status, 400)

  const method = await fetch(`${baseUrl}/api/dtek/address`)
  assert.equal(method.status, 405)

  const page = await fetch(`${baseUrl}/`)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /Світло/)
})
