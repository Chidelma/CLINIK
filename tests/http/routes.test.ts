import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import ClinicDay from '../support/ClinicDay'
import RunningApp from '../support/RunningApp'
import StartLimit from '../support/StartLimit'

let app: RunningApp

const get = (path: string) => fetch(`${app.address}${path}`)

const post = (body: unknown) =>
  fetch(`${app.address}/visits`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const booking = (date: string, start: string, type = 'standard') => ({ type, date, start, patient: 'Alex' })

beforeAll(async () => {
  app = await RunningApp.start(18474)
}, StartLimit.MILLISECONDS)

afterAll(async () => {
  await app?.stop()
})

describe('book', () => {
  test('books a visit and answers 201 with its end', async () => {
    const answer = await post(booking(ClinicDay.ahead(2), '10:00'))
    expect(answer.status).toBe(201)
    expect(await answer.json()).toMatchObject({ type: 'standard', start: '10:00', end: '11:00', patient: 'Alex' })
  })

  test('refuses a time inside another visit with 409 and accepts the next one', async () => {
    const date = ClinicDay.ahead(3)
    expect((await post(booking(date, '10:00'))).status).toBe(201)
    const taken = await post(booking(date, '10:30', 'check-in'))
    expect(taken.status).toBe(409)
    expect(await taken.json()).toEqual({ code: 'time-taken', message: 'This time is already taken.' })
    expect((await post(booking(date, '11:00', 'check-in'))).status).toBe(201)
  })

  test('books one of two requests for the same time', async () => {
    const date = ClinicDay.ahead(4)
    const answers = await Promise.all([post(booking(date, '09:00')), post(booking(date, '09:00'))])
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409])
  })

  test.each([
    ['a visit that ends after closing time', booking(ClinicDay.ahead(2), '16:30')],
    ['a time before opening', booking(ClinicDay.ahead(2), '08:00')],
    ['a day in the past', booking(ClinicDay.ahead(-2), '10:00')],
    ['a time between the half hours', booking(ClinicDay.ahead(2), '13:15')],
    ['an unknown type', booking(ClinicDay.ahead(2), '13:00', 'surgery')],
    ['a day that does not exist', booking('2030-02-30', '10:00')],
    ['a time that is not a time', booking(ClinicDay.ahead(2), '25:00')],
    ['an empty name', { ...booking(ClinicDay.ahead(2), '13:00'), patient: '  ' }],
    ['a long name', { ...booking(ClinicDay.ahead(2), '13:00'), patient: 'a'.repeat(81) }],
  ])('refuses %s with 422', async (_, body) => {
    const answer = await post(body)
    expect(answer.status).toBe(422)
    expect((await answer.json() as { code: string }).code).toBe('booking-rejected')
  })

  test.each([
    ['a missing field', { type: 'standard' }],
    ['an extra field', { ...booking(ClinicDay.ahead(2), '13:00'), id: 'mine' }],
    ['text that is not JSON', '{'],
  ])('refuses %s with 400', async (_, body) => {
    expect((await post(body)).status).toBe(400)
  })

  test('refuses a body that is too large with 413', async () => {
    expect((await post({ ...booking(ClinicDay.ahead(2), '13:00'), patient: 'a'.repeat(5000) })).status).toBe(413)
  })
})

describe('visits of a day', () => {
  test('lists the taken times with no name or other personal field', async () => {
    const date = ClinicDay.ahead(5)
    await post({ ...booking(date, '14:00'), patient: 'Zelda Quill' })
    const answer = await get(`/visits?date=${date}`)
    expect(answer.status).toBe(200)
    const text = await answer.text()
    expect(text).not.toContain('Zelda')
    expect(JSON.parse(text)).toStrictEqual({ date, timezone: 'America/Toronto', visits: [{ type: 'standard', start: '14:00', end: '15:00' }] })
  })

  test.each(['', '?date=tomorrow', '?date=2030-13-01'])('refuses the query "%s"', async (query) => {
    expect([400, 422]).toContain((await get(`/visits${query}`)).status)
  })
})

describe('free times', () => {
  test('refuses a past day with 422', async () => {
    const answer = await get(`/free-times?type=standard&date=${ClinicDay.ahead(-2)}`)
    expect(answer.status).toBe(422)
    expect(await answer.json()).toEqual({ code: 'booking-rejected', message: 'This day is past. Choose today or a later day.' })
  })

  test('names today in the clinic zone', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
    expect(await (await get('/today')).json()).toEqual({ date: today })
  })

  test('leaves out booked times and times that end after closing', async () => {
    const date = ClinicDay.ahead(6)
    await post(booking(date, '10:00'))
    const answer = await get(`/free-times?type=standard&date=${date}`)
    expect(answer.status).toBe(200)
    const free = await answer.json() as { times: string[], minutes: number, timezone: string }
    expect(free.minutes).toBe(60)
    expect(free.timezone).toBe('America/Toronto')
    expect(free.times).toContain('09:00')
    expect(free.times).toContain('11:00')
    expect(free.times).not.toContain('09:30')
    expect(free.times).not.toContain('10:30')
    expect(free.times.at(-1)).toBe('16:00')
  })

  test.each(['', '?type=standard', '?type=surgery&date=2030-01-02', '?type=standard&date=nope'])('refuses the query "%s"', async (query) => {
    expect([400, 422]).toContain((await get(`/free-times${query}`)).status)
  })
})
