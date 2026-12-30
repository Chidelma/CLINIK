import type { BookingRequest } from '/models/BookingRequest.ts'
import type { DayEvent } from '/models/DayEvent.ts'
import type { DayVisits } from '/models/DayVisits.ts'
import type { FieldEvent } from '/models/FieldEvent.ts'
import type { FreeTimes } from '/models/FreeTimes.ts'
import type { Problem } from '/models/Problem.ts'
import type { TaskScheduler } from '/models/TaskScheduler.ts'
import type { Today } from '/models/Today.ts'
import type { UnansweredBooking } from '/models/UnansweredBooking.ts'
import type { Visit } from '/models/Visit.ts'
import type { VisitTime } from '/models/VisitTime.ts'

@Service
export default class BookingService {
  private static readonly LABELS: Record<string, string> = {
    'initial-consultation': 'Initial consultation', standard: 'Standard visit', 'check-in': 'Check-in',
  }

  private static readonly TIMES_NOT_LOADED = 'Choose a day to see the free times.'
  private static readonly VISITS_NOT_LOADED = 'Choose a day to see its visits.'
  private static readonly LOADING_NOTE = ''
  private static readonly FREE_TIMES: Record<string, string> = { one: 'free time', other: 'free times' }
  private static readonly NOT_BOOKED = 'Not booked'
  private static readonly NOT_LOADED = 'Not loaded'
  private static readonly UNREACHABLE = 'The clinic could not be reached. Check your connection and try again.'

  private static readonly SERVER_FAULT = 'The clinic had a problem. Try again in a few minutes.'
  private static readonly FIRST_SERVER_STATUS = 500
  private static readonly ACTION_LIMIT_MILLISECONDS = 8000
  private static readonly DOUBTED_VISITS_LIMIT_MILLISECONDS = 3000
  private static readonly NO_ANSWER = 'NoAnswer'
  private static readonly UNCONFIRMED = 'Unconfirmed'
  private static readonly NOT_CONFIRMED = 'Not confirmed'
  private static readonly NOT_IN_TIME = 'The clinic did not answer in time.'
  private static readonly MAY_BE_BOOKED = 'Your visit may already be booked.'
  private static readonly STATUS_CLASS = 100
  private static readonly REFUSAL_CLASS = 4
  private static readonly NO_DOUBT: UnansweredBooking = { type: '', date: '', start: '', warning: '' }

  @Needs
  readonly visitClient!: VisitClient

  @Needs
  readonly taskScheduler!: TaskScheduler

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
  lostDay = ''
  unanswered = false
  private sending?: Promise<void>
  @SessionState
  private doubted: UnansweredBooking = BookingService.NO_DOUBT

  @OnStart
  async loadFirstDay(): Promise<void> {
    const end = this.deadline()
    this.clear()
    await this.report(BookingService.NOT_LOADED, async () => this.showFirstDay(end))
    await this.recallDoubt(end)
  }

  async chooseType(event: FieldEvent): Promise<void> {
    this.clear()
    this.type = event.target.value
    this.forgetDay()
    await this.report(BookingService.NOT_LOADED, async () => this.load())
  }

  async chooseDay(event: DayEvent): Promise<void> {
    await this.report(BookingService.NOT_LOADED, async () => this.showDay(this.dayOf(event), this.deadline()))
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

  async loadLostDay(): Promise<void> {
    await this.report(BookingService.NOT_LOADED, async () => this.showDay(this.lostDay, this.deadline()))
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

  private async showDay(day: string, end: number): Promise<void> {
    if (!day) {
      return
    }
    this.clear()
    this.date = day
    this.forgetDay()
    await this.loadDay(end)
  }

  private async showFirstDay(end: number): Promise<void> {
    this.firstDayFailed = false
    try {
      const today = await this.inTime(this.visitClient.today(), end) as Today
      this.firstDay = today.date
    } catch (error) {
      this.firstDayFailed = true
      throw error
    }
  }

  private async recallDoubt(end: number): Promise<void> {
    if (this.isDoubtOpen()) {
      await this.showDoubt(end)
    }
  }

  private isDoubtOpen(): boolean {
    return [this.firstDay !== '', this.doubted.date >= this.firstDay].every(Boolean)
  }

  private async showDoubt(end: number): Promise<void> {
    const { type, date, start } = this.doubted
    this.doubted = { type, date, start, warning: BookingService.MAY_BE_BOOKED }
    this.type = type
    await this.report(BookingService.NOT_LOADED, async () => this.showDay(date, end))
    this.problemTitle = BookingService.NOT_CONFIRMED
    this.problem = BookingService.MAY_BE_BOOKED
  }

  private deadline(limit: number = BookingService.ACTION_LIMIT_MILLISECONDS): number {
    return performance.now() + limit
  }

  private inTime<Answer>(answer: Promise<Answer>, end: number): Promise<Answer> {
    const limit = Promise.withResolvers<never>()
    const late = Object.assign(new Error(BookingService.UNREACHABLE), { name: BookingService.NO_ANSWER })
    const timer = setTimeout(() => limit.reject(late), end - performance.now())
    return Promise.race([answer, limit.promise]).finally(() => clearTimeout(timer))
  }

  private clear(): void {
    this.problem = ''
    this.confirmation = ''
    this.lostDay = ''
    this.unanswered = false
  }

  private async load(): Promise<void> {
    if (this.date) {
      await this.loadDay(this.deadline())
    }
  }

  private async loadDay(end: number): Promise<void> {
    this.start = ''
    this.timesNote = BookingService.LOADING_NOTE
    this.emptyVisits()
    void this.taskScheduler.render()
    await this.loadTimes(end)
    await this.loadVisits(end)
  }

  private emptyVisits(): void {
    this.visits = []
    this.visitsNote = BookingService.LOADING_NOTE
  }

  private forgetDay(): void {
    this.times = []
    this.visits = []
    this.timesNote = BookingService.TIMES_NOT_LOADED
    this.visitsNote = BookingService.VISITS_NOT_LOADED
  }

  private async loadTimes(end: number): Promise<void> {
    const { date, type } = this
    const free = await this.inTime(this.visitClient.freeTimes(type, date), end).catch((error: unknown) => this.forgetFailedDay(date, type, error))
    this.showTimes(free as FreeTimes)
  }

  private forgetFailedDay(date: string, type: string, error: unknown): never {
    if (this.isChosen(date, type)) {
      this.date = ''
      this.forgetDay()
      this.lostDay = date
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

  private async loadVisits(end: number): Promise<void> {
    const { date, type } = this
    const day = await this.inTime(this.visitClient.visits(date), end).catch((error: unknown) => this.offerDayAgain(date, type, error))
    this.showVisits(day as DayVisits)
  }

  private offerDayAgain(date: string, type: string, error: unknown): never {
    if (this.isChosen(date, type)) {
      this.visitsNote = BookingService.NOT_LOADED
      this.lostDay = date
    }
    throw error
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
    const end = this.deadline()
    const visit = await this.requested(end)
    this.confirmation = `${visit.date} from ${visit.start} to ${visit.end}, for ${visit.patient}.`
    await this.reload(end)
  }

  private async requested(end: number): Promise<Visit> {
    const request = { type: this.type, date: this.date, start: this.start, patient: this.patient }
    const earlier = this.doubted
    this.doubted = this.doubtOf(request, `${BookingService.NOT_IN_TIME} ${BookingService.MAY_BE_BOOKED}`)
    try {
      const visit = await this.inTime(this.visitClient.book(request), end) as Visit
      this.doubted = BookingService.NO_DOUBT
      return visit
    } catch (error) {
      await this.settleFailure(request, earlier, end, error as BehaviorError)
      throw error
    }
  }

  private async settleFailure(request: BookingRequest, earlier: UnansweredBooking, end: number, failure: BehaviorError): Promise<void> {
    const settlements: Record<string, () => Promise<void>> = {
      true: async () => this.reloadRefused(request, earlier, end, failure), false: async () => this.offerBooking(request, failure),
    }
    await settlements[String(this.isRefusal(failure))]()
  }

  private isRefusal({ status }: BehaviorError): boolean {
    return Math.floor(Number(status) / BookingService.STATUS_CLASS) === BookingService.REFUSAL_CLASS
  }

  private async offerBooking(request: BookingRequest, failure: BehaviorError): Promise<never> {
    const warning = `${this.causeOf(failure)} ${BookingService.MAY_BE_BOOKED}`
    this.doubted = this.doubtOf(request, warning)
    await this.refreshVisits()
    this.unanswered = this.isStillChosen(request)
    throw this.unconfirmed(warning)
  }

  private async refreshVisits(): Promise<void> {
    if (!this.date) {
      return
    }
    this.emptyVisits()
    await this.loadVisits(this.deadline(BookingService.DOUBTED_VISITS_LIMIT_MILLISECONDS)).catch(() => undefined)
  }

  private causeOf(failure: BehaviorError): string {
    const causes: Record<string, string> = { [failure.name]: this.textOf(failure), [BookingService.NO_ANSWER]: BookingService.NOT_IN_TIME }
    return causes[failure.name]
  }

  private doubtOf({ type, date, start }: BookingRequest, warning: string): UnansweredBooking {
    return { type, date, start, warning }
  }

  private async reloadRefused(request: BookingRequest, earlier: UnansweredBooking, end: number, refusal: BehaviorError): Promise<void> {
    this.doubted = earlier
    await this.reload(end)
    this.explainDoubted(request, refusal)
  }

  private explainDoubted(request: BookingRequest, refusal: BehaviorError): void {
    if (this.slotOf(request) === this.slotOf(this.doubted)) {
      throw this.unconfirmed(`${this.textOf(refusal)} ${this.doubted.warning}`)
    }
  }

  private slotOf({ date, start }: Pick<BookingRequest, 'date' | 'start'>): string {
    return [date, start].join()
  }

  private unconfirmed(message: string): Error {
    return Object.assign(new Error(message), { name: BookingService.UNCONFIRMED })
  }

  private isStillChosen({ type, date, start }: BookingRequest): boolean {
    return [type, date, start].join() === [this.type, this.date, this.start].join()
  }

  private async reload(end: number): Promise<void> {
    await this.report(BookingService.NOT_LOADED, async () => this.loadDay(end))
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
      this.problemTitle = this.titleOf(title, error as BehaviorError)
      this.problem = this.textOf(error as BehaviorError)
    }
  }

  private titleOf(title: string, { name }: BehaviorError): string {
    const titles: Record<string, string> = { [name]: title, [BookingService.UNCONFIRMED]: BookingService.NOT_CONFIRMED }
    return titles[name]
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
