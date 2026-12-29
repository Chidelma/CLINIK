import type { DayEvent } from '/models/DayEvent.ts'
import type { DayVisits } from '/models/DayVisits.ts'
import type { FieldEvent } from '/models/FieldEvent.ts'
import type { FreeTimes } from '/models/FreeTimes.ts'
import type { Problem } from '/models/Problem.ts'
import type { Today } from '/models/Today.ts'
import type { Visit } from '/models/Visit.ts'
import type { VisitTime } from '/models/VisitTime.ts'

@Service
export default class BookingService {
  private static readonly LABELS: Record<string, string> = {
    'initial-consultation': 'Initial consultation', standard: 'Standard visit', 'check-in': 'Check-in',
  }

  private static readonly TIMES_NOT_LOADED = 'Choose a day to see the free times.'
  private static readonly VISITS_NOT_LOADED = 'Choose a day to see its visits.'
  private static readonly FREE_TIMES: Record<string, string> = { one: 'free time', other: 'free times' }
  private static readonly NOT_BOOKED = 'Not booked'
  private static readonly NOT_LOADED = 'Not loaded'
  private static readonly UNREACHABLE = 'The clinic could not be reached. Check your connection and try again.'

  private static readonly SERVER_FAULT = 'The clinic had a problem. Try again in a few minutes.'
  private static readonly FIRST_SERVER_STATUS = 500
  private static readonly TODAY_LIMIT_MILLISECONDS = 10000

  @Needs
  readonly visitClient!: VisitClient

  type = 'standard'
  date = ''
  firstDay = ''
  firstDayFailed = false
  start = ''
  patient = ''
  timezone = ''
  times: string[] = []
  visits: VisitTime[] = []
  timesNote = BookingService.TIMES_NOT_LOADED
  visitsNote = BookingService.VISITS_NOT_LOADED
  timesStatus = ''
  problemTitle = ''
  problem = ''
  confirmation = ''
  private sending?: Promise<void>

  @OnStart
  async loadFirstDay(): Promise<void> {
    this.clear()
    await this.report(BookingService.NOT_LOADED, async () => this.showFirstDay())
  }

  async chooseType(event: FieldEvent): Promise<void> {
    this.clear()
    this.type = event.target.value
    this.forgetDay()
    await this.report(BookingService.NOT_LOADED, async () => this.load())
  }

  async chooseDay(event: DayEvent): Promise<void> {
    await this.report(BookingService.NOT_LOADED, async () => this.showDay(this.dayOf(event)))
  }

  chooseTime(event: FieldEvent): void {
    this.clear()
    this.start = event.target.value
  }

  enterName(event: FieldEvent): void {
    this.patient = event.target.value
  }

  async book(): Promise<void> {
    await this.oneBooking()
  }

  private oneBooking(): Promise<void> {
    this.sending ??= this.bookAndRelease()
    return this.sending
  }

  private async bookAndRelease(): Promise<void> {
    this.clear()
    await this.report(BookingService.NOT_BOOKED, async () => this.send())
    this.sending = undefined
  }

  private dayOf(event: DayEvent): string {
    return { value: '', ...event.detail }.value
  }

  private async showDay(day: string): Promise<void> {
    if (!day) {
      return
    }
    this.clear()
    this.date = day
    this.forgetDay()
    await this.loadDay()
  }

  private async showFirstDay(): Promise<void> {
    this.firstDayFailed = false
    try {
      const today = await this.inTime(this.visitClient.today()) as Today
      this.firstDay = today.date
    } catch (error) {
      this.firstDayFailed = true
      throw error
    }
  }

  private inTime<Answer>(answer: Promise<Answer>): Promise<Answer> {
    const limit = Promise.withResolvers<never>()
    const timer = setTimeout(() => limit.reject(new Error(BookingService.UNREACHABLE)), BookingService.TODAY_LIMIT_MILLISECONDS)
    return Promise.race([answer, limit.promise]).finally(() => clearTimeout(timer))
  }

  private clear(): void {
    this.problem = ''
    this.confirmation = ''
  }

  private async load(): Promise<void> {
    if (this.date) {
      await this.loadDay()
    }
  }

  private async loadDay(): Promise<void> {
    this.start = ''
    await this.loadTimes()
    await this.loadVisits()
  }

  private forgetDay(): void {
    this.times = []
    this.visits = []
    this.timesNote = BookingService.TIMES_NOT_LOADED
    this.visitsNote = BookingService.VISITS_NOT_LOADED
  }

  private async loadTimes(): Promise<void> {
    const { date, type } = this
    const free = await this.visitClient.freeTimes(type, date).catch((error: unknown) => this.forgetFailedDay(date, type, error))
    this.showTimes(free as FreeTimes)
  }

  private forgetFailedDay(date: string, type: string, error: unknown): never {
    if (this.isChosen(date, type)) {
      this.date = ''
      this.forgetDay()
    }
    throw error
  }

  private showTimes(free: FreeTimes): void {
    if (this.isChosen(free.date, free.type)) {
      this.times = free.times
      this.timezone = free.timezone
      this.timesNote = 'There is no free time on this day.'
      this.timesStatus = this.countOf(free.times.length)
    }
  }

  private countOf(count: number): string {
    return `${count} ${BookingService.FREE_TIMES[new Intl.PluralRules('en').select(count)]}.`
  }

  private async loadVisits(): Promise<void> {
    this.showVisits(await this.visitClient.visits(this.date) as DayVisits)
  }

  private showVisits(day: DayVisits): void {
    if (day.date === this.date) {
      this.visits = day.visits.map((visit) => ({ ...visit, label: BookingService.LABELS[visit.type] }))
      this.visitsNote = 'No visit is booked on this day.'
    }
  }

  private isChosen(date: string, type: string): boolean {
    return [date, type].join() === [this.date, this.type].join()
  }

  private async send(): Promise<void> {
    this.requireComplete()
    const visit = await this.requested()
    this.confirmation = `${visit.date} from ${visit.start} to ${visit.end}, for ${visit.patient}.`
    await this.reload()
  }

  private async requested(): Promise<Visit> {
    const request = { type: this.type, date: this.date, start: this.start, patient: this.patient }
    try {
      return await this.visitClient.book(request) as Visit
    } catch (error) {
      await this.reload()
      throw error
    }
  }

  private async reload(): Promise<void> {
    await this.report(BookingService.NOT_LOADED, async () => this.loadDay())
  }

  private requireComplete(): void {
    if (this.isIncomplete()) {
      throw new Error('Choose a day and a time, and write your name.')
    }
  }

  private isIncomplete(): boolean {
    return [this.date, this.start, this.patient.trim()].includes('')
  }

  private async report(title: string, action: () => Promise<void>): Promise<void> {
    try {
      await action()
    } catch (error) {
      this.problemTitle = title
      this.problem = this.textOf(error as BehaviorError)
    }
  }

  private textOf(error: BehaviorError): string {
    const { message } = { message: this.ownText(error), ...this.answerOf(error) }
    return message
  }

  private ownText({ name, message, code }: BehaviorError): string {
    const said: Record<string, string> = { [name]: message, TypeError: BookingService.UNREACHABLE, BehaviorError: BookingService.UNREACHABLE }
    const answered: Record<string, string> = { HTTP_STATUS: BookingService.SERVER_FAULT }
    return answered[String(code)] ?? said[name]
  }

  private answerOf(error: BehaviorError): Problem | undefined {
    return Number(error.status) >= BookingService.FIRST_SERVER_STATUS ? undefined : Behaviors.errorBody<Problem>(error)
  }
}
