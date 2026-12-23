import type { DayEvent } from '/models/DayEvent.ts'
import type { DayVisits } from '/models/DayVisits.ts'
import type { FieldEvent } from '/models/FieldEvent.ts'
import type { FreeTimes } from '/models/FreeTimes.ts'
import type { Problem } from '/models/Problem.ts'
import type { Visit } from '/models/Visit.ts'
import type { VisitTime } from '/models/VisitTime.ts'

@Service
export default class BookingService {
  private static readonly LABELS: Record<string, string> = {
    'initial-consultation': 'Initial consultation', standard: 'Standard visit', 'check-in': 'Check-in',
  }

  @Needs
  readonly visitClient!: VisitClient

  type = 'standard'
  date = ''
  start = ''
  patient = ''
  timezone = ''
  times: string[] = []
  visits: VisitTime[] = []
  timesNote = 'Choose a day to see the free times.'
  visitsNote = 'Choose a day to see its visits.'
  problem = ''
  confirmation = ''

  async chooseType(event: FieldEvent): Promise<void> {
    this.clear()
    this.type = event.target.value
    await this.report(async () => this.load())
  }

  async chooseDay(event: DayEvent): Promise<void> {
    await this.report(async () => this.showDay(this.dayOf(event)))
  }

  chooseTime(event: FieldEvent): void {
    this.clear()
    this.start = event.target.value
  }

  enterName(event: FieldEvent): void {
    this.patient = event.target.value
  }

  async book(): Promise<void> {
    this.clear()
    await this.report(async () => this.send())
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
    await this.loadDay()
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

  private async loadTimes(): Promise<void> {
    const free = await this.visitClient.freeTimes(this.type, this.date) as FreeTimes
    this.times = free.times
    this.timezone = free.timezone
    this.timesNote = 'There is no free time on this day.'
  }

  private async loadVisits(): Promise<void> {
    const day = await this.visitClient.visits(this.date) as DayVisits
    this.visits = day.visits.map((visit) => ({ ...visit, label: BookingService.LABELS[visit.type] }))
    this.visitsNote = 'No visit is booked on this day.'
  }

  private async send(): Promise<void> {
    this.requireComplete()
    const visit = await this.requested()
    await this.loadDay()
    this.confirmation = `${visit.date} from ${visit.start} to ${visit.end}, for ${visit.patient}.`
  }

  private async requested(): Promise<Visit> {
    const request = { type: this.type, date: this.date, start: this.start, patient: this.patient }
    try {
      return await this.visitClient.book(request) as Visit
    } catch (error) {
      await this.loadDay()
      throw error
    }
  }

  private requireComplete(): void {
    if (this.isIncomplete()) {
      throw new Error('Choose a day and a time, and write your name.')
    }
  }

  private isIncomplete(): boolean {
    return [this.date, this.start, this.patient.trim()].includes('')
  }

  private async report(action: () => Promise<void>): Promise<void> {
    try {
      await action()
    } catch (error) {
      const { message } = { message: (error as Error).message, ...Behaviors.errorBody<Problem>(error) }
      this.problem = message
    }
  }
}
