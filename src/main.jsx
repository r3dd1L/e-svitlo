import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell, ChevronDown, ChevronRight, Clock3, Home, MapPin,
  Moon, Plus, RefreshCw, Search, Settings, Share2, Sun, Trash2, X, Zap, ZapOff,
} from 'lucide-react'
import './styles.css'
import { getPowerChangeText } from './schedule.js'

const STORAGE = {
  addresses: 'svitlo.addresses',
  active: 'svitlo.activeAddress',
  schedules: 'svitlo.cachedSchedules',
  theme: 'svitlo.theme',
}

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback } catch { return fallback }
}

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem(STORAGE.theme) || 'light')
  const [addresses, setAddresses] = useState(() => readJson(STORAGE.addresses, []))
  const [activeId, setActiveId] = useState(() => localStorage.getItem(STORAGE.active))
  const [schedules, setSchedules] = useState(() => readJson(STORAGE.schedules, {}))
  const [addressOpen, setAddressOpen] = useState(false)
  const [addAddressOpen, setAddAddressOpen] = useState(false)
  const [addressClosing, setAddressClosing] = useState(false)
  const [addAddressClosing, setAddAddressClosing] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsClosing, setSettingsClosing] = useState(false)
  const [addressLoading, setAddressLoading] = useState(false)
  const [addressError, setAddressError] = useState('')
  const [catalog, setCatalog] = useState(null)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const [citySearch, setCitySearch] = useState('')
  const [citySelected, setCitySelected] = useState('')
  const [streetSearch, setStreetSearch] = useState('')
  const [streetSelected, setStreetSelected] = useState(false)
  const [house, setHouse] = useState('')
  const [activeDay, setActiveDay] = useState('today')
  const [notificationPermission, setNotificationPermission] = useState(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )
  const [notificationLoading, setNotificationLoading] = useState(false)
  const [scheduleChanges, setScheduleChanges] = useState(true)
  const [outage30, setOutage30] = useState(true)
  const [notificationEnabled, setNotificationEnabled] = useState(false)
  const [notificationAddresses, setNotificationAddresses] = useState(null)
  const [isOffline, setIsOffline] = useState(!navigator.onLine)

  useEffect(() => {
    const goOnline = () => setIsOffline(false)
    const goOffline = () => setIsOffline(true)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(STORAGE.theme, theme)
  }, [theme])

  useEffect(() => {
    localStorage.setItem(STORAGE.addresses, JSON.stringify(addresses))
  }, [addresses])

  useEffect(() => {
    localStorage.setItem(STORAGE.active, activeId || '')
  }, [activeId])

  useEffect(() => {
    localStorage.setItem(STORAGE.schedules, JSON.stringify(schedules))
  }, [schedules])

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !addresses.length) return
    navigator.serviceWorker.ready.then(async (registration) => {
      const subscription = await registration.pushManager.getSubscription()
      if (!subscription) return
      setNotificationEnabled(true)
      const response = await fetch(`/api/notifications/settings?endpoint=${encodeURIComponent(subscription.endpoint)}`)
      if (!response.ok) return
      const settings = await response.json()
      if (settings) {
        setScheduleChanges(settings.scheduleChanges !== false)
        setOutage30(settings.outage30 !== false)
        setNotificationAddresses(settings.addresses?.map((address) => address.id) || null)
      }
    }).catch(() => {})
  }, [addresses])

  useEffect(() => {
    if (!notificationEnabled || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.ready.then(async (registration) => {
      const subscription = await registration.pushManager.getSubscription()
      if (!subscription) return
      await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription,
          addresses: notificationAddresses === null
            ? addresses
            : addresses.filter((address) => notificationAddresses.includes(address.id)),
          options: { scheduleChanges, outage30 },
        }),
      })
    }).catch(() => {})
  }, [notificationAddresses, notificationEnabled])

  useEffect(() => {
    if (!addresses.length) return
    const active = addresses.find((item) => item.id === activeId) || addresses[0]
    if (active.id !== activeId) setActiveId(active.id)
  }, [addresses, activeId])

  useEffect(() => {
    fetch('/api/dtek/catalog')
      .then((response) => response.ok ? response.json() : Promise.reject(new Error()))
      .then(setCatalog)
      .catch(() => setCatalogError('Не вдалося завантажити каталог адрес ДТЕК'))
      .finally(() => setCatalogLoading(false))
  }, [])

  const activeAddress = addresses.find((item) => item.id === activeId) || addresses[0]
  const activeSchedule = activeAddress ? schedules[activeAddress.id] : null

  useEffect(() => {
    if (!activeAddress) return
    fetch('/api/dtek/address', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(activeAddress),
    })
      .then((response) => response.ok ? response.json() : response.json().then((value) => Promise.reject(new Error(value.error))))
      .then((data) => setSchedules((current) => ({ ...current, [activeAddress.id]: { ...data, fetchedAt: Date.now() } })))
      .catch(() => {})
  }, [activeAddress?.id])

  const streets = useMemo(() => {
    if (!catalog?.streets) return []
    return catalog.streets[citySelected] || []
  }, [catalog, citySelected])

  const cityOptions = useMemo(() => {
    if (!catalog?.streets) return ['м. Дніпро']
    return Object.keys(catalog.streets).sort((a, b) => a.localeCompare(b, 'uk'))
  }, [catalog])

  const cityMatches = useMemo(() => {
    const needle = citySearch.trim().toLowerCase()
    if (!needle) return cityOptions.slice(0, 8)
    return cityOptions.filter((item) => item.toLowerCase().includes(needle)).slice(0, 8)
  }, [cityOptions, citySearch])

  const streetMatches = useMemo(() => {
    const needle = streetSearch.trim().toLowerCase()
    if (!needle) return streets.slice(0, 12)
    return streets.filter((street) => street.toLowerCase().includes(needle)).slice(0, 12)
  }, [streets, streetSearch])

  const closeAddressManager = () => {
    setAddressClosing(true)
    window.setTimeout(() => {
      setAddressOpen(false)
      setAddressClosing(false)
    }, 180)
  }

  const closeAddAddress = () => {
    setAddAddressClosing(true)
    window.setTimeout(() => {
      setAddAddressOpen(false)
      setAddAddressClosing(false)
      setAddressError('')
    }, 180)
  }

  const closeSettings = () => {
    setSettingsClosing(true)
    window.setTimeout(() => {
      setSettingsOpen(false)
      setSettingsClosing(false)
    }, 180)
  }

  const openAddAddress = () => {
    setAddressOpen(false)
    setAddressClosing(false)
    setCitySearch('')
    setCitySelected('')
    setStreetSearch('')
    setStreetSelected(false)
    setHouse('')
    setAddressError('')
    setAddAddressOpen(true)
  }

  const switchTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light'
    if (document.startViewTransition) {
      document.startViewTransition(() => setTheme(next))
    } else {
      setTheme(next)
    }
  }

  const saveAddress = async (street, selectedHouse) => {
    if (!citySelected || !streetSelected || !street || !selectedHouse) {
      setAddressError('Оберіть населений пункт, вулицю та введіть номер будинку')
      return
    }
    setAddressLoading(true)
    setAddressError('')
    try {
      const response = await fetch('/api/dtek/address', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: citySelected, street, house: selectedHouse }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Адресу не вдалося знайти')
      const id = `${citySelected}|${street}|${selectedHouse}`.toLowerCase()
      const saved = { id, city: citySelected, street, house: selectedHouse, label: `${street}, ${selectedHouse}` }
      setAddresses((current) => current.some((item) => item.id === id) ? current : [...current, saved])
      setActiveId(id)
      setSchedules((current) => ({ ...current, [id]: { ...data, fetchedAt: Date.now() } }))
      setAddAddressOpen(false)
      setStreetSearch('')
      setStreetSelected(false)
      setHouse('')
    } catch (error) {
      setAddressError(error.message)
    } finally {
      setAddressLoading(false)
    }
  }

  const removeAddress = (id) => {
    setAddresses((current) => current.filter((item) => item.id !== id))
    setSchedules((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
  }

  const [refreshing, setRefreshing] = useState(false)

  const refreshSchedule = async () => {
    if (!activeAddress || refreshing) return
    setRefreshing(true)
    try {
      const response = await fetch('/api/dtek/address', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
        body: JSON.stringify({ ...activeAddress, refresh: true }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Не вдалося оновити графік')
      setSchedules((current) => ({ ...current, [activeAddress.id]: { ...data, fetchedAt: Date.now() } }))
    } finally {
      setRefreshing(false)
    }
  }

  const shareApp = async () => {
    const shareData = { title: 'Світло', text: 'Актуальні графіки відключень', url: window.location.href }
    if (navigator.share) await navigator.share(shareData)
    else if (navigator.clipboard) await navigator.clipboard.writeText(window.location.href)
  }

  function base64UrlToUint8Array(base64Url) {
    const padding = '='.repeat((4 - base64Url.length % 4) % 4)
    const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/')
    const raw = atob(base64)
    return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)))
  }

  const configureNotifications = async (enabled) => {
    if (!('serviceWorker' in navigator) || typeof Notification === 'undefined') {
      setNotificationPermission('unsupported')
      return
    }
    setNotificationLoading(true)
    try {
      const registration = await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (enabled) {
        const permission = await Notification.requestPermission()
        setNotificationPermission(permission)
        if (permission !== 'granted') return
        const keyResponse = await fetch('/api/notifications/vapid-public-key')
        const { publicKey } = await keyResponse.json()
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToUint8Array(publicKey),
        })
        await fetch('/api/notifications/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription,
            addresses: notificationAddresses === null
              ? addresses
              : addresses.filter((address) => notificationAddresses.includes(address.id)),
            options: { scheduleChanges, outage30 },
          }),
        })
        setNotificationEnabled(true)
      } else if (subscription) {
        await fetch('/api/notifications/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        })
        await subscription.unsubscribe()
        setNotificationEnabled(false)
      }
    } finally {
      setNotificationLoading(false)
    }
  }

  const updateNotificationOptions = async (options) => {
    setScheduleChanges(options.scheduleChanges)
    setOutage30(options.outage30)
    if (!notificationEnabled) return
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (!subscription) return
      await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription,
          addresses: notificationAddresses === null
            ? addresses
            : addresses.filter((address) => notificationAddresses.includes(address.id)),
          options,
        }),
      })
    } catch {}
  }

  const hours = activeSchedule?.[activeDay] || null
  const tomorrowUnavailable = activeDay === 'tomorrow' && activeSchedule?.tomorrowUnavailable
  const currentHour = hours?.find((item) => item.hour === new Date().getHours())
  const currentStatus = !activeAddress ? 'Додайте адресу'
    : currentHour?.state === 'no' ? 'Світла немає'
    : currentHour?.state === 'first' ? 'Світла не буде перші 30 хв'
    : currentHour?.state === 'second' ? 'Світла не буде останні 30 хв'
    : currentHour?.state === 'maybe' ? 'Можливе відключення'
    : 'Світло є'

  const todayHours = activeSchedule?.today || null
  const powerChangeText = getPowerChangeText(todayHours, new Date())
  const scheduleForStats = activeSchedule?.[activeDay] || []
  const lightMinutes = scheduleForStats.reduce((total, item) => {
    if (item.on) return total + 60
    if (item.state === 'first' || item.state === 'second') return total + 30
    return total
  }, 0)
  const offMinutes = 24 * 60 - lightMinutes

  return (
    <div className="app">
      {isOffline && (
        <div className="offline-banner" role="status">
          Працює офлайн. Показано останні збережені дані.
        </div>
      )}
      <header className="topbar">
        <button className="brand" onClick={() => setActiveDay('today')} aria-label="Головна">
          <span className="brand-mark"><Zap size={20} fill="currentColor" /></span><span>Світло</span>
        </button>
        <button className="city-button" onClick={() => setAddressOpen(true)}><MapPin size={18} /><span>{activeAddress?.city?.replace(/^(м\.|с\.|смт |с-ще )/, '') || 'Дніпропетровщина'}</span><ChevronDown size={16} /></button>
        <div className="header-actions">
          <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Сповіщення"><Bell size={20} /></button>
          <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Налаштування"><Settings size={20} /></button>
        </div>
      </header>

      <main>
        <section className="address-row">
          <button className="address-card" onClick={() => setAddressOpen(true)}>
            <span className="address-icon"><MapPin size={21} /></span>
            <span className="address-copy">
              <small>{activeAddress ? 'Моя адреса' : 'Адреса не вибрана'}</small>
              <strong>{activeAddress?.label || 'Додати будинок'}</strong>
            </span>
            {addresses.length > 1 && <span className="address-count">{addresses.length}</span>}
            <ChevronRight size={20} />
          </button>
        </section>

        {!activeAddress ? (
          <section className="empty-address">
            <div className="empty-address-icon"><MapPin size={34} /></div>
            <h1>Додайте свою адресу</h1>
            <p>Оберіть населений пункт, вулицю та номер будинку, щоб побачити справжній графік відключень.</p>
            <button className="add-address-button" onClick={() => setAddressOpen(true)}>
              <MapPin size={19} />Додати вашу адресу
            </button>
          </section>
        ) : (
        <section className="dashboard">
          <div className="main-column">
            <article className="status-card">
              <div className="status-top">
                <span className="live-pill"><span className="live-dot" />Зараз</span>
                <span className="updated">{activeSchedule?.updated ? `Оновлено ${activeSchedule.updated}` : 'Очікується оновлення'}</span>
              </div>
              <div className="status-content">
                <div className={`status-icon ${currentStatus !== 'Світло є' && activeAddress ? 'status-off' : ''}`}>
                  {currentStatus !== 'Світло є' && activeAddress ? <ZapOff size={35} /> : <Zap size={35} fill="currentColor" />}
                </div>
                <div>
                  <p>{activeAddress ? currentStatus : 'Додайте адресу'}</p>
                  <span>{activeAddress ? powerChangeText : 'Щоб побачити відключення'}</span>
                </div>
              </div>
              <div className="status-footer">
                <span>{activeAddress ? powerChangeText : '—'}</span>
                <button onClick={() => setAddressOpen(true)}>Змінити адресу <ChevronRight size={16} /></button>
              </div>
            </article>

            <article className="schedule-card">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Графік відключень</span>
                  <h2>{activeDay === 'today' ? 'Сьогодні' : 'Завтра'}</h2>
                </div>
                <button className={`more-button ${refreshing ? 'refreshing' : ''}`} onClick={refreshSchedule} disabled={refreshing || !activeAddress} aria-label="Оновити дані ДТЕК" title="Оновити дані ДТЕК">
                  <RefreshCw size={20} />
                </button>
              </div>
              <div className="date-list two">
                <button className={`date-chip ${activeDay === 'today' ? 'active' : ''}`} onClick={() => setActiveDay('today')}>
                  <span>Сьогодні</span><strong>{new Date().toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}</strong>
                </button>
                <button className={`date-chip ${activeDay === 'tomorrow' ? 'active' : ''}`} onClick={() => setActiveDay('tomorrow')}>
                  <span>Завтра</span><strong>{new Date(Date.now() + 86400000).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}</strong>
                </button>
              </div>

              {tomorrowUnavailable ? (
                <div className="unavailable">Інформацію від Укренерго ще не поступала.</div>
              ) : (
                <>
                  <div className="schedule-hours">
                    {(hours || Array.from({ length: 24 }, (_, hour) => ({ hour, on: false, state: 'empty' }))).map((item) => {
                      const state =
                        item.state === 'no' ? 'off'
                        : item.state === 'first' ? 'first'
                        : item.state === 'second' ? 'second'
                        : item.state === 'maybe' ? 'maybe'
                        : item.state === 'empty' ? 'empty'
                        : 'on'
                      const label =
                        state === 'off' ? 'Світла немає'
                        : state === 'first' ? 'Немає перші 30 хв'
                        : state === 'second' ? 'Немає останні 30 хв'
                        : state === 'maybe' ? 'Можливе відключення'
                        : state === 'empty' ? 'Немає даних'
                        : 'Світло є'
                      const nextHour = item.hour === 23 ? '24' : String(item.hour + 1).padStart(2, '0')
                      return (
                        <div className={`schedule-hour ${state}`} key={item.hour}>
                          <span className="hour-time">{String(item.hour).padStart(2, '0')}:00–{nextHour}:00</span>
                          <span className="hour-state">
                            {state === 'on' ? <Zap size={14} fill="currentColor" /> : state === 'off' ? <ZapOff size={14} /> : <span className="half-dot" />}
                            {label}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                  <div className="legend">
                    <span><i className="legend-on" />Світло є</span>
                    <span><i className="legend-off" />Без світла</span>
                    <span><i className="legend-first" />Немає перші 30 хв</span>
                    <span><i className="legend-second" />Немає останні 30 хв</span>
                  </div>
                </>
              )}
            </article>
          </div>

          <aside className="side-column">
            <article className="day-summary">
              <div className="summary-heading">
                <span>{activeDay === 'today' ? 'За сьогодні' : 'За завтра'}</span>
                <span className="summary-source">ДТЕК</span>
              </div>
              <div className="summary-bars">
                <div className="summary-row">
                  <div className="summary-icon light"><Zap size={16} fill="currentColor" /></div>
                  <div className="summary-copy"><small>Світла буде</small><strong>{scheduleForStats.length ? `${Math.floor(lightMinutes / 60)} год${lightMinutes % 60 ? ` ${lightMinutes % 60} хв` : ''}` : '—'}</strong></div>
                </div>
                <div className="summary-row">
                  <div className="summary-icon off"><ZapOff size={16} /></div>
                  <div className="summary-copy"><small>Світла не буде</small><strong>{scheduleForStats.length ? `${Math.floor(offMinutes / 60)} год${offMinutes % 60 ? ` ${offMinutes % 60} хв` : ''}` : '—'}</strong></div>
                </div>
              </div>
            </article>
            <article className="info-card">
              <span className="info-icon"><Sun size={21} /></span>
              <div><small>Корисно знати</small><p>Графік може змінитися у зв’язку з аварійними роботами</p></div>
            </article>
            <a className="dtek-link" href="https://www.dtek-dnem.com.ua/ua/shutdowns" target="_blank" rel="noreferrer">Перевірити на сайті ДТЕК <ChevronRight size={18} /></a>
          </aside>
        </section>
        )}
      </main>

      <nav className="bottom-nav">
        <button className="nav-active"><Home size={21} /><span>Головна</span></button>
        <button onClick={() => setAddressOpen(true)}><MapPin size={21} /><span>Адреса</span></button>
        <button onClick={() => setSettingsOpen(true)}><Settings size={21} /><span>Налаштування</span></button>
      </nav>

      {addressOpen && (
        <div className={`modal-backdrop ${addressClosing ? 'closing' : ''}`} onMouseDown={(event) => event.target === event.currentTarget && closeAddressManager()}>
          <div className="address-modal addresses-manager">
            <div className="modal-grip" />
            <div className="modal-heading">
              <div><small>Мої адреси</small><h2>Збережені будинки</h2></div>
              <button onClick={closeAddressManager} aria-label="Закрити"><X size={18} /></button>
            </div>

            {addresses.length > 0 && (
              <div className="saved-addresses">
                {addresses.map((item) => (
                  <div key={item.id} className={`saved-address ${item.id === activeId ? 'selected' : ''}`}>
                    <button onClick={() => { setActiveId(item.id); closeAddressManager() }}>
                      <span className="result-icon"><MapPin size={18} /></span>
                      <span><strong>{item.street}, {item.house}</strong><small>{item.queue || 'Дані ДТЕК'}</small></span>
                      {item.id === activeId && <span className="check">✓</span>}
                    </button>
                    <button className="remove-address" onClick={() => removeAddress(item.id)} aria-label="Видалити адресу"><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            )}

            {addresses.length === 0 && (
              <div className="manager-empty">
                <MapPin size={24} />
                <span>У вас ще немає збережених адрес</span>
              </div>
            )}
            <button className="add-address-button modal-add-button" onClick={openAddAddress}>
              <Plus size={19} />Додати адресу
            </button>
          </div>
        </div>
      )}

      {addAddressOpen && (
        <div className={`modal-backdrop ${addAddressClosing ? 'closing' : ''}`} onMouseDown={(event) => event.target === event.currentTarget && closeAddAddress()}>
          <div className="address-modal add-address-modal">
            <div className="modal-grip" />
            <div className="modal-heading">
              <div><small>Нова адреса</small><h2>Додати будинок</h2></div>
              <button onClick={closeAddAddress} aria-label="Закрити"><X size={18} /></button>
            </div>
            <div className="add-address">
              <label className="city-field autocomplete-field">
                <span>Населений пункт</span>
                <div className="autocomplete-shell">
                  <Search size={17} />
                  <input value={citySearch} onChange={(event) => {
                    setCitySearch(event.target.value)
                    setCitySelected('')
                    setStreetSearch('')
                    setStreetSelected(false)
                  }} placeholder="Почніть вводити назву міста" />
                </div>
                {citySearch && !citySelected && cityMatches.length > 0 && (
                  <div className="suggestions city-suggestions">
                    {cityMatches.map((item) => (
                      <button key={item} onClick={() => { setCitySearch(item); setCitySelected(item); setStreetSearch(''); setStreetSelected(false) }}>{item}</button>
                    ))}
                  </div>
                )}
              </label>

              {catalogLoading && <p className="catalog-status">Завантажуємо адресу ДТЕК…</p>}
              {catalogError && <p className="address-error">{catalogError}</p>}

              <label className={`search-box ${!citySelected ? 'disabled-field' : ''}`}>
                <Search size={19} />
                <input
                  value={streetSearch}
                  disabled={!citySelected}
                  onChange={(event) => { setStreetSearch(event.target.value); setStreetSelected(false) }}
                  placeholder="Почніть вводити назву вулиці"
                />
              </label>
              {streetSearch && !streetSelected && streetMatches.length > 0 && (
                <div className="suggestions street-suggestions">
                  {streetMatches.map((street) => (
                    <button key={street} onClick={() => { setStreetSearch(street); setStreetSelected(true) }}>{street}</button>
                  ))}
                </div>
              )}

              <label className="house-field">
                <span>Номер будинку</span>
                <input value={house} disabled={!streetSelected} onChange={(event) => setHouse(event.target.value)} inputMode="text" placeholder="Наприклад, 48" />
              </label>
              {addressError && <p className="address-error">{addressError}</p>}
              <button className="primary-button" onClick={() => saveAddress(streetSearch, house)} disabled={addressLoading}>
                {addressLoading ? 'Перевіряємо адресу…' : 'Додати адресу'}
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div className={`modal-backdrop ${settingsClosing ? 'closing' : ''}`} onMouseDown={(event) => event.target === event.currentTarget && closeSettings()}>
          <div className="settings-modal">
            <div className="modal-grip" />
            <div className="modal-heading">
              <div><small>Застосунок</small><h2>Налаштування</h2></div>
              <button onClick={closeSettings} aria-label="Закрити"><X size={18} /></button>
            </div>
            <div className="settings-section">
              <span className="settings-label">Тема оформлення</span>
              <div className="theme-switcher">
                <button className={theme === 'light' ? 'active' : ''} onClick={() => theme !== 'light' && switchTheme()}><Sun size={18} />Світла</button>
                <button className={theme === 'dark' ? 'active' : ''} onClick={() => theme !== 'dark' && switchTheme()}><Moon size={18} />Темна</button>
              </div>
            </div>

            <div className="settings-section notification-section">
              <span className="settings-label">Сповіщення про графік</span>
              {notificationPermission === 'unsupported' ? (
                <p>Push-сповіщення не підтримуються цим браузером.</p>
              ) : (
                <>
                  <button
                    className="notification-toggle"
                    disabled={notificationLoading}
                    onClick={() => configureNotifications(!notificationEnabled)}
                  >
                    {notificationLoading ? 'Налаштовуємо…' : notificationEnabled ? 'Вимкнути сповіщення' : 'Увімкнути сповіщення'}
                  </button>
                  {notificationEnabled && (
                    <>
                      {addresses.length > 0 && (
                        <div className="notification-addresses">
                          <span>Адреси для сповіщень</span>
                          {addresses.map((address) => {
                            const selected = notificationAddresses === null || notificationAddresses.includes(address.id)
                            return (
                              <label className="notification-option" key={address.id}>
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={(event) => {
                                    const next = event.target.checked
                                      ? [...new Set([...(notificationAddresses || addresses.map((item) => item.id)), address.id])]
                                      : (notificationAddresses || addresses.map((item) => item.id)).filter((id) => id !== address.id)
                                    setNotificationAddresses(next)
                                  }}
                                />
                                <span>{address.city}, {address.street}, {address.house}</span>
                              </label>
                            )
                          })}
                        </div>
                      )}
                      <label className="notification-option">
                        <input
                          type="checkbox"
                          checked={scheduleChanges}
                          onChange={(event) => updateNotificationOptions({ scheduleChanges: event.target.checked, outage30 })}
                        />
                        <span>Зміна графіку для збережених адрес</span>
                      </label>
                      <label className="notification-option">
                        <input
                          type="checkbox"
                          checked={outage30}
                          onChange={(event) => updateNotificationOptions({ scheduleChanges, outage30: event.target.checked })}
                        />
                        <span>Вимкнення світла через 30 хвилин</span>
                      </label>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="settings-section install-section">
              <span className="settings-label">Встановити на головний екран</span>
              <p><b>iPhone:</b> натисніть «Поділитися» в браузері → «На початковий екран».</p>
              <p><b>Android:</b> меню браузера ⋮ → «Встановити застосунок» або «Додати на головний екран».</p>
            </div>

            <button className="share-button" onClick={shareApp}><Share2 size={19} />Поділитися <ChevronRight size={18} /></button>

            <div className="author-section">
              <span>Автор проєкту</span>
              <strong>Світло PWA</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
}
