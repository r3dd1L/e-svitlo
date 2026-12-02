import assert from 'node:assert/strict'
import test from 'node:test'
import { getPowerChangeText } from '../src/schedule.js'

test('full-hour outage is reported at the scheduled hour', () => {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    state: hour === 19 ? 'no' : 'yes',
    on: hour !== 19,
  }))

  const now = new Date(2026, 11, 1, 18, 53)
  assert.equal(getPowerChangeText(hours, now), 'Приблизно вимкнеться о 19:00')
})

test('half-hour outage is reported at the exact boundary', () => {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    state: hour === 19 ? 'first' : 'yes',
    on: hour !== 19,
  }))

  const now = new Date(2026, 11, 1, 18, 53)
  assert.equal(getPowerChangeText(hours, now), 'Приблизно вимкнеться о 19:00')
})

test('power restoration is reported at the scheduled boundary', () => {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    state: hour === 19 ? 'no' : 'yes',
    on: hour !== 19,
  }))

  const now = new Date(2026, 11, 1, 19, 20)
  assert.equal(getPowerChangeText(hours, now), 'Приблизно увімкнеться о 20:00')
})
