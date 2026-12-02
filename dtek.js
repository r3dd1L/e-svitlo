const BASE = 'https://www.dtek-dnem.com.ua'

function cookiesFrom(response) {
  const raw = response.headers.getSetCookie?.() ?? []
  if (raw.length) return raw.map((value) => value.split(';', 1)[0]).join('; ')
  return (response.headers.get('set-cookie') || '').split(/,(?=[^ ;]+=)/).map((value) => value.split(';', 1)[0]).join('; ')
}

function rawObject(text, name) {
  const marker = `DisconSchedule.${name} = `
  const index = text.indexOf(marker)
  if (index === -1) return null
  const start = index + marker.length
  let depth = 0
  let quoted = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') quoted = false
      continue
    }
    if (char === '"') quoted = true
    else if (char === '{' || char === '[') depth++
    else if (char === '}' || char === ']') {
      depth--
      if (depth === 0) return JSON.parse(text.slice(start, i + 1))
    }
  }
  return null
}

async function session() {
  const paths = [
    `${BASE}/ua/shutdowns`,
    'https://dtek-dnem.com.ua/ua/shutdowns',
    `${BASE}/ua/shutdowns/`,
  ]
  let lastStatus = null

  for (const url of paths) {
    let page
    let html
    try {
      page = await fetch(url, {
      headers: {
        'User-Agent': 'Svitlo-PWA/1.0',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'uk-UA,uk;q=0.9',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
      })
      lastStatus = page.status
      if (!page.ok) continue
      html = await page.text()

      const csrf =
        html.match(/<meta\s+name=["']csrf-token["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
        html.match(/<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']csrf-token["']/i)?.[1] ||
        html.match(/<input[^>]+name=["']_csrf-dtek-dnem["'][^>]+value=["']([^"']+)["']/i)?.[1]
      if (csrf) {
        const cookies = cookiesFrom(page)
        return { html, csrf, cookies }
      }
      const preview = html.replace(/\s+/g, ' ').slice(0, 160)
      console.warn(`DTEK session: ${page.status}, no CSRF, ${html.length} bytes, preview="${preview}"`)
    } catch (error) {
      console.warn(`DTEK session request failed: ${error.message}`)
    }
  }

  throw new Error(lastStatus
    ? `Не вдалося отримати захист сесії ДТЕК (останній HTTP ${lastStatus})`
    : 'Не вдалося підключитися до сервісу ДТЕК')
}

export async function getCatalog() {
  const { html, csrf, cookies } = await session()
  const streets = rawObject(html, 'streets')
  const preset = rawObject(html, 'preset')
  const fact = rawObject(html, 'fact')
  if (!streets) throw new Error('Каталог адрес ДТЕК недоступний')
  return { streets, preset, fact }
}

export async function getAddress(city, street, house) {
  const { html, csrf, cookies } = await session()
  const preset = rawObject(html, 'preset')
  const fact = rawObject(html, 'fact')
  const body = new URLSearchParams({
    method: 'getHomeNum',
    '_csrf-dtek-dnem': csrf,
  })
  ;[
    ['city', city],
    ['street', street],
    ['house_num', house],
  ].forEach(([name, value], index) => {
    body.append(`data[${index}][name]`, name)
    body.append(`data[${index}][value]`, value)
  })

  const response = await fetch(`${BASE}/ua/ajax`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      'User-Agent': 'Svitlo-PWA/1.0',
      Cookie: cookies,
    },
    body,
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`ДТЕК повернув помилку ${response.status}`)
  const answer = await response.json()
  if (!answer.result) throw new Error('Адресу не знайдено')
  const item = answer.data?.[house]
  if (!item) throw new Error('Для цього будинку немає даних')
  const groups = item.sub_type_reason?.filter((group) => group.startsWith('GPV'))
  if (!groups?.length) throw new Error('Для цієї адреси графік не застосовується')

  const group = groups[0]
  const today = new Date()
  const dayKey = today.getDay() === 0 ? 7 : today.getDay()
  const tomorrow = new Date(today)
  tomorrow.setDate(today.getDate() + 1)
  const tomorrowDayKey = tomorrow.getDay() === 0 ? 7 : tomorrow.getDay()
  const factTodayEpoch = fact?.today ? Number(fact.today) : null
  const tomorrowEpoch = factTodayEpoch ? factTodayEpoch + 86400 : null

  const actualToday = fact?.data?.[factTodayEpoch]?.[group] || fact?.data?.[String(factTodayEpoch)]?.[group]
  const actualTomorrow = tomorrowEpoch
    ? fact?.data?.[tomorrowEpoch]?.[group] || fact?.data?.[String(tomorrowEpoch)]?.[group]
    : null
  const plannedToday = preset?.data?.[group]?.[dayKey]
  const plannedTomorrow = preset?.data?.[group]?.[tomorrowDayKey]

  const makeHours = (source) => {
    if (!source) return null
    return Array.from({ length: 24 }, (_, index) => {
      const raw = source[String(index + 1)]
      const state = raw === 'mfirst' ? 'first' : raw === 'msecond' ? 'second' : raw
      return {
        hour: index,
        on: state === 'yes',
        state,
      }
    })
  }

  return {
    city,
    street,
    house,
    label: `${street}, ${house}`,
    queue: preset?.sch_names?.[group] || group,
    group,
    updated: answer.updateTimestamp,
    today: makeHours(actualToday || plannedToday),
    tomorrow: actualTomorrow ? makeHours(actualTomorrow) : null,
    tomorrowUnavailable: !actualTomorrow,
  }
}
