export function availabilityAt(hours, date) {
  if (!hours?.length) return null
  const item = hours.find((entry) => entry.hour === date.getHours())
  if (!item) return null
  if (item.state === 'no') return false
  if (item.state === 'first') return date.getMinutes() >= 30
  if (item.state === 'second') return date.getMinutes() < 30
  if (item.state === 'maybe') return true
  return item.on === true
}

export function getPowerChangeText(hours, now = new Date()) {
  if (!hours?.length) return 'Увімкнення найближчим часом невідоме'

  const currentAvailable = availabilityAt(hours, now)
  if (currentAvailable === null) return 'Увімкнення найближчим часом невідоме'

  const formatTime = (date) =>
    `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`

  for (let offset = 0; offset < 24 * 60; offset++) {
    const candidate = new Date(now.getTime() + offset * 60 * 1000)
    if (candidate.getDate() !== now.getDate()) break
    if (candidate.getMinutes() !== 0 && candidate.getMinutes() !== 30) continue

    const candidateAvailable = availabilityAt(hours, candidate)
    if (candidateAvailable === null || candidateAvailable === currentAvailable) continue

    const label = candidateAvailable ? 'Увімкнеться' : 'Вимкнеться'
    return `Приблизно ${label.charAt(0).toLowerCase()}${label.slice(1)} о ${formatTime(candidate)}`
  }

  return currentAvailable
    ? 'Відключень найближчим часом немає'
    : 'Увімкнення найближчим часом невідоме'
}
