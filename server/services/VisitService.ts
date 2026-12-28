import type { BookingRequest } from '/models/BookingRequest.ts'
import type { DayVisits } from '/models/DayVisits.ts'
import type { FreeTimes } from '/models/FreeTimes.ts'
import type { ListedVisit } from '/models/ListedVisit.ts'
import type { NamedSpan } from '/models/NamedSpan.ts'
import type { StoredVisit } from '/models/StoredVisit.ts'
import type { Today } from '/models/Today.ts'
import type { Visit } from '/models/Visit.ts'
import type { VisitSpan } from '/models/VisitSpan.ts'

@Service
export default class VisitService {
  private static readonly HOUR_MINUTES = 60

  @Needs
  clinicSettingsService!: ClinicSettingsService

  @Needs
  clinicTimeService!: ClinicTimeService

  @Needs
  requestCheckService!: RequestCheckService

  @Needs
  visitRulesService!: VisitRulesService

  @Needs
  visitStoreService!: VisitStoreService

  today(): Today {
    return { date: this.clinicTimeService.dayOf(new Date()) }
  }

  async visitsOfDay(date: string): Promise<DayVisits> {
    const spans = await this.visitStoreService.ofDay(this.requestCheckService.date(date))
    return { date, timezone: this.zone(), visits: spans.map((span) => this.listedVisit(span)) }
  }

  async freeTimes(type: string, date: string): Promise<FreeTimes> {
    const minutes = this.visitRulesService.minutesOf(type)
    const taken = await this.visitStoreService.ofDay(this.comingDay(date))
    const earliest = this.clinicTimeService.earliestStart(new Date())
    const starts = this.visitRulesService.freeStarts(type, date, taken, earliest)
    return { date, type, timezone: this.zone(), minutes, times: starts.map((start) => this.clinicTimeService.clockOf(start)) }
  }

  async book(request: BookingRequest): Promise<Visit> {
    const visit = this.requested(request)
    this.requireAllowed(visit)
    await this.requireAdded(visit)
    return this.answer(visit)
  }

  private comingDay(date: string): string {
    const day = this.requestCheckService.date(date)
    if (day < this.today().date) {
      throw new BookingRejected('This day is past. Choose today or a later day.')
    }
    return day
  }

  private requested(request: BookingRequest): StoredVisit {
    const start = this.clinicTimeService.minuteOf(this.requestCheckService.clock(request.start))
    return {
      id: crypto.randomUUID(),
      type: request.type,
      date: this.requestCheckService.date(request.date),
      start,
      finish: start + this.visitRulesService.minutesOf(request.type),
      patient: this.requestCheckService.name(request.patient),
    }
  }

  private requireAllowed(visit: StoredVisit): void {
    const earliest = this.clinicTimeService.earliestStart(new Date())
    const answers = [
      this.visitRulesService.isWithinHours(visit.start),
      this.visitRulesService.isOnHalfHour(visit.start),
      this.visitRulesService.endsBeforeClosing(visit.finish),
      this.visitRulesService.isBookingAllowed({ date: visit.date, minute: visit.start }, earliest),
    ]
    if (answers.includes(false)) {
      throw new BookingRejected(`A visit must be inside opening hours, start on the hour or half hour, and be at least ${this.noticeText()} from now.`)
    }
  }

  private noticeText(): string {
    const { notice } = this.clinicSettingsService.read()
    const [count, unit]: [number, string] = notice % VisitService.HOUR_MINUTES === 0 ? [notice / VisitService.HOUR_MINUTES, 'hour'] : [notice, 'minute']
    return new Intl.NumberFormat('en', { style: 'unit', unit, unitDisplay: 'long' }).format(count)
  }

  private async requireAdded(visit: StoredVisit): Promise<void> {
    if (!await this.visitStoreService.addIfFree(visit)) {
      throw new TimeTaken('This time is already taken.')
    }
  }

  private answer(visit: StoredVisit): Visit {
    const { id, type, date, patient } = visit
    const { start, end } = this.visitTime(visit)
    return { id, type, date, start, end, patient }
  }

  private listedVisit(span: NamedSpan): ListedVisit {
    return { ...this.visitTime(span), patient: span.patient }
  }

  private visitTime(span: VisitSpan): { type: string, start: string, end: string } {
    const { type, start, finish } = span
    return { type, start: this.clinicTimeService.clockOf(start), end: this.clinicTimeService.clockOf(finish) }
  }

  private zone(): string {
    return this.clinicSettingsService.read().timezone
  }
}
