import { test, expect } from 'playwright/test'

test('loads empty address state', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Світло/)
  await expect(page.getByRole('heading', { name: 'Додайте свою адресу' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Додати вашу адресу' })).toBeVisible()
})

test('app shell loads while network is offline', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('svitlo.addresses', JSON.stringify([
      { id: 'offline-address', city: 'м. Дніпро', street: 'вул. Офлайн', house: '1', label: 'вул. Офлайн, 1' },
    ]))
    localStorage.setItem('svitlo.activeAddress', 'offline-address')
  })
  await page.goto('/')
  await context.setOffline(true)
  await page.reload({ waitUntil:'domcontentloaded' })
  await expect(page.locator('#root')).not.toBeEmpty()
  await expect(page.locator('body')).toContainText(/Світло|Офлайн/)
})

test('opens address manager and add-address dialog', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Додати вашу адресу' }).click()
  await expect(page.getByText('Мої адреси')).toBeVisible()
  await page.getByRole('button', { name: 'Додати адресу' }).click()
  await expect(page.getByText('Нова адреса')).toBeVisible()
  await expect(page.getByPlaceholder('Почніть вводити назву міста')).toBeVisible()
})

test('schedule refresh control replaces question-mark control', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('svitlo.addresses', JSON.stringify([
      { id: 'м. дніпро|вул. кулішівська|1', city: 'м. Дніпро', street: 'вул. Кулишівська', house: '1', label: 'вул. Кулишівська, 1' },
    ]))
    localStorage.setItem('svitlo.activeAddress', 'м. дніпро|вул. кулішівська|1')
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Оновити дані ДТЕК' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Інформація' })).toHaveCount(0)
})

test('opens settings and switches theme', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Налаштування' }).click()
  await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible()
  await page.getByRole('button', { name: 'Темна' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
