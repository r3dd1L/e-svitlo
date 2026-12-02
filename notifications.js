import fs from 'node:fs'
import path from 'node:path'
import * as webPushModule from 'web-push'
import { getAddress } from './dtek.js'

const webPush = webPushModule.default || webPushModule

const dataDir = path.join(process.cwd(), '.data')
const subscriptionsFile = path.join(dataDir, 'push-subscriptions.json')
const vapidFile = path.join(dataDir, 'vapid.json')

fs.mkdirSync(dataDir, { recursive: true })

function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

function saveJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 })
}

let vapid = loadJson(vapidFile, null)
if (!vapid) {
  vapid = webPush.generateVAPIDKeys()
  saveJson(vapidFile, vapid)
}

const subject = process.env.VAPID_SUBJECT || 'mailto:admin@localhost'
webPush.setVapidDetails(subject, vapid.publicKey, vapid.privateKey)

let subscriptions = loadJson(subscriptionsFile, [])
const scheduleSnapshots = new Map()
const warnedOutages = new Map()

export function getPublicKey() {
  return vapid.publicKey
}

export function saveSubscription(subscription, addresses, options = {}) {
  const endpoint = subscription?.endpoint
  if (!endpoint) throw new Error('Некоректна push-підписка')
  const normalizedAddresses = (addresses || []).map((address) => ({
    id: address.id,
    city: address.city,
    street: address.street,
    house: address.house,
  }))
  const existingIndex = subscriptions.findIndex((item) => item.subscription?.endpoint === endpoint)
  const record = {
    subscription,
    addresses: normalizedAddresses,
    scheduleChanges: options.scheduleChanges !== false,
    outage30: options.outage30 !== false,
  }
  if (existingIndex === -1) subscriptions.push(record)
  else subscriptions[existingIndex] = record
  saveJson(subscriptionsFile, subscriptions)
  for (const address of normalizedAddresses) baselineAddress(address)
}

export function removeSubscription(endpoint) {
  subscriptions = subscriptions.filter((item) => item.subscription?.endpoint !== endpoint)
  saveJson(subscriptionsFile, subscriptions)
}

export function getSubscriptionSettings(endpoint) {
  return subscriptions.find((item) => item.subscription?.endpoint === endpoint) || null
}

async function send(subscription, title, body) {
  try {
    await webPush.sendNotification(subscription, JSON.stringify({
      title,
      body,
      icon: '/icon.svg',
      badge: '/icon.svg',
    }))
  } catch (error) {
    if (error.statusCode === 404 || error.statusCode === 410) {
      removeSubscription(subscription.endpoint)
    }
  }
}

async function baselineAddress(address) {
  if (scheduleSnapshots.has(address.id)) return
  try {
    const data = await getAddress(address.city, address.street, address.house)
    scheduleSnapshots.set(address.id, JSON.stringify([data.today, data.tomorrow]))
  } catch {}
}

function addressLabel(address) {
  return `${address.city}, ${address.street}, ${address.house}`
}

function outageWithin30(schedule, now = new Date()) {
  if (!schedule?.length) return false
  for (let minutes = 1; minutes <= 30; minutes++) {
    const candidate = new Date(now.getTime() + minutes * 60 * 1000)
    const hour = schedule.find((item) => item.hour === candidate.getHours())
    if (!hour) continue
    if (candidate.getMinutes() >= 30) {
      if (hour.state === 'first') continue
    } else if (hour.state === 'second') continue
    if (hour.state === 'no' || hour.state === 'maybe') return true
  }
  return false
}

async function pollAddress(address) {
  let data
  try {
    data = await getAddress(address.city, address.street, address.house)
  } catch {
    return
  }

  const snapshot = JSON.stringify([data.today, data.tomorrow])
  const previous = scheduleSnapshots.get(address.id)
  scheduleSnapshots.set(address.id, snapshot)
  if (!previous || previous === snapshot) {
    const warningKey = `${address.id}:${new Date().toISOString().slice(0, 13)}`
    if (!warnedOutages.has(warningKey) && outageWithin30(data.today)) {
      warnedOutages.set(warningKey, true)
      for (const record of subscriptions) {
        if (!record.outage30) continue
        if (!record.addresses.some((item) => item.id === address.id)) continue
        await send(record.subscription, 'Вимкнення світла через 30 хвилин', addressLabel(address))
      }
    }
    return
  }

  for (const record of subscriptions) {
    if (!record.scheduleChanges) continue
    if (!record.addresses.some((item) => item.id === address.id)) continue
    await send(record.subscription, 'Зміна графіку за адресою', `${addressLabel(address)}\nГрафік ДТЕК оновлено`)
  }
}

export function startNotifications() {
  for (const record of subscriptions) {
    record.addresses.forEach(baselineAddress)
  }
  setInterval(async () => {
    const pending = new Map()
    for (const record of subscriptions) {
      for (const address of record.addresses) {
        pending.set(address.id, address)
      }
    }
    for (const address of pending.values()) await pollAddress(address)
  }, 5 * 60 * 1000)
}
