import { expect, type Page, type Route, test } from '@playwright/test'

const CLINIC_DAY = '2098-05-31'
const CLINIC_NOON = `${CLINIC_DAY}T16:00:00Z`
const ROOM_FOR_A_LOADED_MACHINE = 60_000

const daysAfter = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)

const dayOfNextMonth = (number: number) => daysAfter(CLINIC_DAY, number)

const answerToday = (route: Route) => route.fulfill({ json: { date: CLINIC_DAY } })

const todayOfTheServer = async (page: Page) => (await (await page.request.get('/today')).json() as { date: string }).date

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(CLINIC_NOON)
  await page.route('**/today', answerToday)
})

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
    test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Book a visit' })).toBeVisible()
    await nothingPastTheEdge(page)
    const date = dayOfNextMonth(days)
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
  const date = dayOfNextMonth(15)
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
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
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
  const today = CLINIC_DAY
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
    await answerToday(route)
  })
  await page.goto('/')
  const waiting = page.getByRole('status').filter({ hasText: 'Loading the calendar' })
  const days = page.locator('w-date-picker [data-date]')
  await expect(waiting.or(days.first())).toBeVisible()
  await expect(page.locator('w-date-picker [data-date]:enabled')).toHaveCount(0)
  await expect(waiting).toBeVisible()
  await nothingPastTheEdge(page)
  answer()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', CLINIC_DAY)
  await expect(page.locator(`w-date-picker [data-date="${CLINIC_DAY}"]`)).toBeEnabled()
  await expect(waiting).toHaveCount(0)
})

test('says in plain words that the clinic cannot be reached', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.route('**/free-times**', (route) => route.abort())
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${dayOfNextMonth(16)}"]`).click()
  await expect(page.getByRole('alert')).toContainText('The clinic could not be reached. Check your connection and try again.')
  await nothingPastTheEdge(page)
  await page.screenshot({ path: 'dist/screenshots/unreachable-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/unreachable-desktop.png', fullPage: true, animations: 'disabled' })
})

test('a screen reader hears the number of free times, not the whole list', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${dayOfNextMonth(17)}"]`).click()
  await expect(page.getByRole('status').filter({ hasText: 'free time' })).toHaveText('15 free times.')
  expect(await page.locator('.times__grid').evaluate((grid) => grid.closest('[aria-live], [role="status"]'))).toBeNull()
})

test('says that the clinic had a problem when the server fails', async ({ page }) => {
  await page.goto('/')
  await page.route('**/free-times**', (route) => route.fulfill({ status: 500, body: '' }))
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${dayOfNextMonth(18)}"]`).click()
  await expect(page.getByRole('alert')).toContainText('The clinic had a problem. Try again in a few minutes.')
})

test('offers no day until the clinic has named today', async ({ page }) => {
  await page.route('**/today', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(page.locator('w-date-picker')).toHaveCount(0)
  await page.unroute('**/today')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', await todayOfTheServer(page))
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('leaves a day unmarked when its times cannot be loaded, and loads it on the next press', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const picker = page.locator('w-date-picker')
  await expect(picker).toHaveAttribute('min', CLINIC_DAY)
  await page.route('**/free-times**', (route) => route.abort())
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  const day = page.locator(`w-date-picker [data-date="${dayOfNextMonth(19)}"]`)
  await day.click()
  await expect(page.getByRole('alert')).toContainText('The clinic could not be reached.')
  await expect(day).toHaveAttribute('aria-selected', 'false')
  await expect(picker).toHaveAttribute('min', CLINIC_DAY)
  await page.screenshot({ path: 'dist/screenshots/unmarked-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/unmarked-desktop.png', fullPage: true, animations: 'disabled' })
  await page.unroute('**/free-times**')
  await day.click()
  await expect(day).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('status').filter({ hasText: 'free time' })).toHaveText('15 free times.')
})

test('stops waiting when the clinic does not answer, and offers to try again', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  const silent = () => new Promise<void>(() => {})
  await page.route('**/today', silent)
  await page.goto('/')
  const waiting = page.getByRole('status').filter({ hasText: 'Loading the calendar' })
  const again = page.getByRole('button', { name: 'Try again' })
  await expect(waiting).toBeVisible()
  await expect(again).toBeVisible({ timeout: 10_000 })
  await expect(waiting).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('The clinic could not be reached. Check your connection and try again.')
  await nothingPastTheEdge(page)
  await page.screenshot({ path: 'dist/screenshots/too-slow-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/too-slow-desktop.png', fullPage: true, animations: 'disabled' })
  await page.unroute('**/today', silent)
  await again.click()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', CLINIC_DAY)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

const silent = () => new Promise<void>(() => {})

const VISITS_OF_A_DAY = /\/visits\?date=/

const chooseInNextMonth = async (page: Page, date: string) => {
  await page.getByRole('button', { name: 'Next month', exact: true }).click()
  await page.locator(`w-date-picker [data-date="${date}"]`).click()
}

const fillTheForm = async (page: Page, date: string) => {
  await chooseInNextMonth(page, date)
  await page.getByRole('button', { name: '10:00', exact: true }).click()
  await page.getByRole('textbox', { name: 'Your name' }).pressSequentially('Sam')
}

const MAY_BE_BOOKED = 'The clinic did not answer in time. Your visit may already be booked.'

const offersToTryAgain = async (page: Page, message = 'could not be reached') => {
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible()
  await nothingPastTheEdge(page)
}

const freeTimeCount = (page: Page) => page.getByRole('status').filter({ hasText: 'free time' })

test('stops waiting for a day that does not answer, and loads it on Try again', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.route('**/free-times**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5000))
    await route.continue()
  })
  await page.route(VISITS_OF_A_DAY, silent)
  await chooseInNextMonth(page, dayOfNextMonth(20))
  await offersToTryAgain(page)
  await page.screenshot({ path: 'dist/screenshots/day-too-slow-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/day-too-slow-desktop.png', fullPage: true, animations: 'disabled' })
  await page.unroute('**/free-times**')
  await page.unroute(VISITS_OF_A_DAY)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(freeTimeCount(page)).toHaveText('15 free times.')
  await expect(page.locator(`w-date-picker [data-date="${dayOfNextMonth(20)}"]`)).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
})

test('stops waiting when the type change does not answer, and offers to try again', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.goto('/')
  await chooseInNextMonth(page, dayOfNextMonth(21))
  await expect(freeTimeCount(page)).toHaveText('15 free times.')
  await page.route('**/free-times**', silent)
  await page.getByRole('combobox', { name: 'Visit type' }).click()
  await page.getByRole('option', { name: 'Check-in, 30 minutes' }).click()
  await offersToTryAgain(page)
  await page.unroute('**/free-times**')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(freeTimeCount(page)).toHaveText('16 free times.')
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
})

test('stops waiting when a booking does not answer, and sends it again on Try again', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await fillTheForm(page, dayOfNextMonth(22))
  await page.route('**/visits', silent)
  await page.getByRole('button', { name: 'Book visit' }).click()
  await offersToTryAgain(page, MAY_BE_BOOKED)
  await expect(page.getByRole('alert')).toContainText('Not confirmed')
  await page.screenshot({ path: 'dist/screenshots/booking-too-slow-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/booking-too-slow-desktop.png', fullPage: true, animations: 'disabled' })
  await page.unroute('**/visits')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toContainText(`${dayOfNextMonth(22)} from 10:00 to 11:00, for Sam.`)
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
})

test('says booked, and offers to load the day again, when the day does not load after a booking', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.goto('/')
  await fillTheForm(page, dayOfNextMonth(23))
  await page.route('**/free-times**', silent)
  await page.getByRole('button', { name: 'Book visit' }).click()
  await offersToTryAgain(page)
  await expect(page.getByRole('alert').filter({ hasText: 'Booked' })).toContainText(`${dayOfNextMonth(23)} from 10:00 to 11:00, for Sam.`)
  await page.unroute('**/free-times**')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(freeTimeCount(page)).toHaveText('12 free times.')
})

test('says that the taken time may be their own, when the clinic saved a booking it did not answer', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await fillTheForm(page, dayOfNextMonth(24))
  await page.route('**/visits', async (route) => {
    await route.fetch()
  })
  await page.getByRole('button', { name: 'Book visit' }).click()
  await offersToTryAgain(page, MAY_BE_BOOKED)
  await page.unroute('**/visits')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toContainText('Not confirmed')
  await expect(page.getByRole('alert')).toContainText(`This time is already taken. ${MAY_BE_BOOKED}`)
  await expect(page.getByRole('button', { name: '10:00', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await nothingPastTheEdge(page)
  await page.screenshot({ path: 'dist/screenshots/own-time-taken-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/own-time-taken-desktop.png', fullPage: true, animations: 'disabled' })
})

const visitsList = (page: Page) => page.getByRole('region', { name: 'Visits of the day' })

test('shows the visits of the chosen day after a booking that got no answer', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await fillTheForm(page, dayOfNextMonth(4))
  await page.route('**/visits', async (route) => {
    await route.fetch()
  })
  await page.getByRole('button', { name: 'Book visit' }).click()
  await offersToTryAgain(page, MAY_BE_BOOKED)
  await expect(visitsList(page)).not.toContainText('Choose a day')
  await expect(page.getByRole('table', { name: 'Visits of the day' })).toContainText('Standard visit')
  await page.screenshot({ path: 'dist/screenshots/no-answer-visits-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/no-answer-visits-desktop.png', fullPage: true, animations: 'disabled' })
})

test('does not ask to choose a day when the visits of the chosen day cannot be loaded', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.route(VISITS_OF_A_DAY, (route) => route.abort())
  await chooseInNextMonth(page, dayOfNextMonth(5))
  await offersToTryAgain(page)
  await expect(visitsList(page)).not.toContainText('Choose a day')
  await expect(visitsList(page)).toContainText('Not loaded')
  await page.screenshot({ path: 'dist/screenshots/visits-not-loaded-mobile.png', fullPage: true, animations: 'disabled' })
  await page.unroute(VISITS_OF_A_DAY)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(visitsList(page)).toContainText('No visit is booked on this day.')
})

test('does not ask to choose a day while the chosen day loads', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const clinic = Promise.withResolvers<void>()
  await page.route('**/free-times**', async (route) => {
    await clinic.promise
    await route.continue()
  })
  await chooseInNextMonth(page, dayOfNextMonth(8))
  await expect(page.getByRole('region', { name: 'Your visit' })).not.toContainText('Choose a day to')
  await expect(visitsList(page)).not.toContainText('Choose a day')
  clinic.resolve()
  await expect(freeTimeCount(page)).toHaveText('15 free times.')
})

test('leaves no old visits list when the day cannot be read after a booking', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.request.post('/visits', { data: { type: 'standard', date: dayOfNextMonth(9), start: '14:00', patient: 'Kim' } })
  await fillTheForm(page, dayOfNextMonth(9))
  const table = page.getByRole('table', { name: 'Visits of the day' })
  await expect(table).toContainText('14:00')
  await page.route(VISITS_OF_A_DAY, (route) => route.abort())
  await page.getByRole('button', { name: 'Book visit' }).click()
  await offersToTryAgain(page)
  await expect(page.getByRole('alert').filter({ hasText: 'Booked' })).toContainText('for Sam.')
  await expect(table).toHaveCount(0)
  await expect(visitsList(page)).toContainText('Not loaded')
  await page.screenshot({ path: 'dist/screenshots/booked-list-not-loaded-mobile.png', fullPage: true, animations: 'disabled' })
  await page.unroute(VISITS_OF_A_DAY)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(table).toContainText('10:00')
  await expect(table).toContainText('14:00')
})

const UNREACHABLE_MAY_BE_BOOKED = 'The clinic could not be reached. Check your connection and try again. Your visit may already be booked.'
const FAULT_MAY_BE_BOOKED = 'The clinic had a problem. Try again in a few minutes. Your visit may already be booked.'

const savedThenLost = async (route: Route) => {
  await route.fetch()
  await route.abort()
}

const savedThenFault = async (route: Route) => {
  await route.fetch()
  await route.fulfill({ status: 500, body: '' })
}

for (const [cause, day, answer, message] of [
  ['the connection is lost', 25, savedThenLost, UNREACHABLE_MAY_BE_BOOKED],
  ['the server fails', 26, savedThenFault, FAULT_MAY_BE_BOOKED],
] as const) {
  test(`does not say Not booked when ${cause} after the clinic saved the visit`, async ({ page }) => {
    test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await fillTheForm(page, dayOfNextMonth(day))
    await page.route('**/visits', answer)
    await page.getByRole('button', { name: 'Book visit' }).click()
    await offersToTryAgain(page, message)
    await expect(page.getByRole('alert')).toContainText('Not confirmed')
    await expect(page.getByRole('alert')).not.toContainText('Not booked')
    await expect(page.getByRole('table', { name: 'Visits of the day' })).toContainText('Standard visit')
    await page.screenshot({ path: `dist/screenshots/unconfirmed-${day}-mobile.png`, fullPage: true, animations: 'disabled' })
    await page.unroute('**/visits')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('alert')).toContainText(`This time is already taken. ${message}`)
    await expect(page.getByRole('alert')).toContainText('Not confirmed')
  })
}

const showsTheDayOfTheDoubt = async (page: Page, date: string) => {
  await expect(page.getByRole('alert')).toContainText('Your visit may already be booked.')
  await expect(page.getByRole('alert')).not.toContainText('The clinic')
  await expect(page.getByRole('alert')).toContainText('Not confirmed')
  await expect(page.locator(`w-date-picker [data-date="${date}"]`)).toHaveAttribute('aria-selected', 'true')
  await nothingPastTheEdge(page)
}

test('remembers an unanswered booking after a reload, and shows its day', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const date = dayOfNextMonth(27)
  await fillTheForm(page, date)
  await page.route('**/visits', savedThenLost)
  await page.getByRole('button', { name: 'Book visit' }).click()
  await offersToTryAgain(page, UNREACHABLE_MAY_BE_BOOKED)
  await page.unroute('**/visits')
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).toContain(date)
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('Sam')
  await page.reload()
  await showsTheDayOfTheDoubt(page, date)
  await expect(page.getByRole('table', { name: 'Visits of the day' })).toContainText('Standard visit')
  await expect(page.getByRole('button', { name: '10:00', exact: true })).toHaveCount(0)
  await page.screenshot({ path: 'dist/screenshots/reloaded-mobile.png', fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'dist/screenshots/reloaded-desktop.png', fullPage: true, animations: 'disabled' })
})

test('remembers a booking when the page is reloaded before the clinic answers', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.goto('/')
  const date = dayOfNextMonth(28)
  await fillTheForm(page, date)
  await page.route('**/visits', silent)
  const sent = page.waitForRequest((request) => request.method() === 'POST')
  await page.getByRole('button', { name: 'Book visit' }).click()
  await sent
  await page.unroute('**/visits', silent)
  await page.reload()
  await showsTheDayOfTheDoubt(page, date)
})

test('keeps no warning after a reload when the clinic answered the booking', async ({ page }) => {
  test.setTimeout(ROOM_FOR_A_LOADED_MACHINE)
  await page.goto('/')
  const date = dayOfNextMonth(29)
  await fillTheForm(page, date)
  await page.request.post('/visits', { data: { type: 'standard', date, start: '10:00', patient: 'Kim' } })
  await page.getByRole('button', { name: 'Book visit' }).click()
  await expect(page.getByRole('alert')).toContainText('Not booked')
  await page.reload()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', CLINIC_DAY)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await fillTheForm(page, dayOfNextMonth(30))
  await page.getByRole('button', { name: 'Book visit' }).click()
  await expect(page.getByRole('alert')).toContainText('Booked')
  await page.reload()
  await expect(page.locator('w-date-picker')).toHaveAttribute('min', CLINIC_DAY)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

