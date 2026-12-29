import { expect, type Page, test } from '@playwright/test'

const inNextMonth = (number: number) => {
  const day = new Date()
  day.setUTCDate(1)
  day.setUTCMonth(day.getUTCMonth() + 1, number)
  return day.toISOString().slice(0, 10)
}

const clinicToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())

const monthThatEndsOnSaturday = () => {
  const day = new Date()
  day.setUTCMonth(day.getUTCMonth() + 1, 0)
  while (day.getUTCDay() !== 6) day.setUTCMonth(day.getUTCMonth() + 2, 0)
  return day.toISOString().slice(0, 10)
}

const daysAfter = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)

const nothingPastTheEdge = async (page: Page) =>
  expect(await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const past = [...document.querySelectorAll('main *')]
      .filter((element) => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().right > width + 0.5)
      .map((element) => `${element.tagName}.${element.className}`)
    return past.concat(document.documentElement.scrollWidth > width ? ['the page scrolls sideways'] : [])
  })).toEqual([])

for (const [name, width, height, days] of [['desktop', 1280, 900, 2], ['mobile', 390, 844, 3]] as const) {
  test(`books a visit at ${name} size`, async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    const today = monthThatEndsOnSaturday()
    await page.clock.setFixedTime(`${today}T16:00:00Z`)
    await page.route('**/today', (route) => route.fulfill({ json: { date: today } }))
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Book a visit' })).toBeVisible()
    await nothingPastTheEdge(page)
    const date = daysAfter(today, days)
    await page.getByRole('button', { name: 'Next month', exact: true }).click()
    await page.locator(`w-date-picker [data-date="${date}"]`).click()
    await page.getByRole('button', { name: '10:00', exact: true }).click()
    await expect(page.getByRole('button', { name: '10:00', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('textbox', { name: 'Your name' }).pressSequentially('Alex')
    await page.getByRole('button', { name: 'Book visit' }).click()
    await expect(page.getByRole('alert')).toContainText(`${date} from 10:00 to 11:00, for Alex.`)
    await expect(page.getByRole('table', { name: 'Visits of the day' })).toContainText('Standard visit')
    await expect(page.getByRole('button', { name: '10:00', exact: true })).toHaveCount(0)
    await nothingPastTheEdge(page)
    await page.screenshot({ path: `dist/screenshots/booked-${name}.png`, fullPage: true, animations: 'disabled' })
    expect(problems).toEqual([])
  })
}

test('books in the next month and shows why a taken time is refused', async ({ page }) => {
  const day = new Date()
  day.setUTCDate(1)
  day.setUTCMonth(day.getUTCMonth() + 1, 15)
  const date = day.toISOString().slice(0, 10)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${date}"]`).click()
  await page.getByRole('button', { name: '14:00', exact: true }).click()
  await page.getByRole('textbox', { name: 'Your name' }).pressSequentially('Sam')
  await page.screenshot({ path: 'dist/screenshots/chosen-mobile.png', fullPage: true, animations: 'disabled' })
  await page.request.post('/visits', { data: { type: 'standard', date, start: '14:00', patient: 'Kim' } })
  await page.getByRole('button', { name: 'Book visit' }).click()
  await expect(page.getByRole('alert')).toContainText('This time is already taken.')
  await expect(page.getByRole('alert')).toContainText('Not booked')
  await nothingPastTheEdge(page)
})

test('the visit type, the name and the month controls are at least 44 px high', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Next month', exact: true })).toBeVisible()
  const heights = await page
    .locator('div.w-select, .w-text-field-control, .w-date-picker-nav, .w-date-picker-title')
    .evaluateAll((controls) => controls.map((control) => control.getBoundingClientRect().height))
  expect(heights).toHaveLength(5)
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44)
})

test('the calendar does not offer a past day', async ({ page }) => {
  await page.goto('/')
  const today = clinicToday()
  await expect(page.locator(`w-date-picker [data-date="${today}"]`)).toBeEnabled()
  const lastMonthEnd = new Date(Date.parse(`${today.slice(0, 8)}01T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
  await page.getByRole('button', { name: 'Previous month', exact: true }).click()
  await expect(page.locator(`w-date-picker [data-date="${lastMonthEnd}"]`)).toBeDisabled()
})

test('lets no past day be chosen before the clinic has named today', async ({ page }) => {
  let answer = () => {}
  const held = new Promise<void>((resolve) => { answer = resolve })
  await page.route('**/today', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/')
  const waiting = page.getByRole('status').filter({ hasText: 'Loading the calendar' })
  const days = page.locator('w-date-picker [data-date]')
  await expect(waiting.or(days.first())).toBeVisible()
  await expect(page.locator('w-date-picker [data-date]:enabled')).toHaveCount(0)
  await expect(waiting).toBeVisible()
  await nothingPastTheEdge(page)
  answer()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', clinicToday())
  await expect(page.locator(`w-date-picker [data-date="${clinicToday()}"]`)).toBeEnabled()
  await expect(waiting).toHaveCount(0)
})

test('says in plain words that the clinic cannot be reached', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.route('**/free-times**', (route) => route.abort())
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${inNextMonth(16)}"]`).click()
  await expect(page.getByRole('alert')).toContainText('The clinic could not be reached. Check your connection and try again.')
  await nothingPastTheEdge(page)
  await page.screenshot({ path: 'dist/screenshots/unreachable-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/unreachable-desktop.png', fullPage: true, animations: 'disabled' })
})

test('a screen reader hears the number of free times, not the whole list', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${inNextMonth(17)}"]`).click()
  await expect(page.getByRole('status').filter({ hasText: 'free time' })).toHaveText('15 free times.')
  expect(await page.locator('.times__grid').evaluate((grid) => grid.closest('[aria-live], [role="status"]'))).toBeNull()
})

test('says that the clinic had a problem when the server fails', async ({ page }) => {
  await page.goto('/')
  await page.route('**/free-times**', (route) => route.fulfill({ status: 500, body: '' }))
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${inNextMonth(18)}"]`).click()
  await expect(page.getByRole('alert')).toContainText('The clinic had a problem. Try again in a few minutes.')
})

test('offers no day until the clinic has named today', async ({ page }) => {
  await page.route('**/today', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(page.locator('w-date-picker')).toHaveCount(0)
  await page.unroute('**/today')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', clinicToday())
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('leaves a day unmarked when its times cannot be loaded, and loads it on the next press', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const picker = page.locator('w-date-picker')
  await expect(picker).toHaveAttribute('min', clinicToday())
  await page.route('**/free-times**', (route) => route.abort())
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  const day = page.locator(`w-date-picker [data-date="${inNextMonth(19)}"]`)
  await day.click()
  await expect(page.getByRole('alert')).toContainText('The clinic could not be reached.')
  await expect(day).toHaveAttribute('aria-selected', 'false')
  await expect(picker).toHaveAttribute('min', clinicToday())
  await page.screenshot({ path: 'dist/screenshots/unmarked-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/unmarked-desktop.png', fullPage: true, animations: 'disabled' })
  await page.unroute('**/free-times**')
  await day.click()
  await expect(day).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('status').filter({ hasText: 'free time' })).toHaveText('15 free times.')
})

test('stops waiting when the clinic does not answer, and offers to try again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install()
  await page.route('**/today', () => new Promise<void>(() => {}))
  await page.goto('/')
  const waiting = page.getByRole('status').filter({ hasText: 'Loading the calendar' })
  const again = page.getByRole('button', { name: 'Try again' })
  await expect(waiting).toBeVisible()
  await page.clock.fastForward(10_000)
  await expect(again).toBeVisible()
  await expect(waiting).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('The clinic could not be reached. Check your connection and try again.')
  await nothingPastTheEdge(page)
  await page.screenshot({ path: 'dist/screenshots/too-slow-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/too-slow-desktop.png', fullPage: true, animations: 'disabled' })
  await page.unroute('**/today')
  await again.click()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', clinicToday())
  await expect(page.getByRole('alert')).toHaveCount(0)
})
