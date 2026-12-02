import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { getPublicKey, saveSubscription, getSubscriptionSettings, removeSubscription } from '../notifications.js'

test('VAPID public key is available', () => {
  assert.match(getPublicKey(), /^[A-Za-z0-9_-]+$/)
})

test('notification subscription settings are saved per address', () => {
  const endpoint = `https://push.example.test/${Date.now()}`
  const addresses = [{
    id: 'test-address',
    city: 'м. Дніпро',
    street: 'вул. Тестова',
    house: '1',
  }]
  saveSubscription({ endpoint, keys: { p256dh: 'test', auth: 'test' } }, addresses, {
    scheduleChanges: true,
    outage30: true,
  })
  const settings = getSubscriptionSettings(endpoint)
  assert.equal(settings.addresses[0].id, 'test-address')
  assert.equal(settings.scheduleChanges, true)
  assert.equal(settings.outage30, true)
  removeSubscription(endpoint)
})
