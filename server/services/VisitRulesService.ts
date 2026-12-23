import type { VisitSpan } from '/models/VisitSpan.ts'
import type { WallTime } from '/models/WallTime.ts'

@Service
export default class VisitRulesService {
  private static readonly STEP = 30
  private static readonly MINUTES: Record<string, number> = { 'initial-consultation': 90, standard: 60, 'check-in': 30 }

  @Needs
  clinicSettingsService!: ClinicSettingsService

  @Needs
  clinicTimeService!: ClinicTimeService

  minutesOf(type: string): number {
    if (!Object.hasOwn(VisitRulesService.MINUTES, type)) {
      throw new BookingRejected('The visit type is not known.')
    }
    return VisitRulesService.MINUTES[type]
  }

  isWithinHours(start: number): boolean {
    const { opens, closes } = this.clinicSettingsService.read()
    return start >= this.clinicTimeService.minuteOf(opens) && start < this.clinicTimeService.minuteOf(closes)
  }

  endsBeforeClosing(finish: number): boolean {
    return finish <= this.clinicTimeService.minuteOf(this.clinicSettingsService.read().closes)
  }

  isBookingAllowed(start: WallTime, earliest: WallTime): boolean {
    return start.date > earliest.date || (start.date === earliest.date && start.minute >= earliest.minute)
  }

  freeStarts(type: string, date: string, taken: VisitSpan[], earliest: WallTime): number[] {
    const minutes = this.minutesOf(type)
    return this.slots()
      .filter((start) => this.endsBeforeClosing(start + minutes))
      .filter((start) => this.isBookingAllowed({ date, minute: start }, earliest))
      .filter((start) => this.isFree(start, start + minutes, taken))
  }

  private isFree(start: number, finish: number, taken: VisitSpan[]): boolean {
    return !taken.some((visit) => start < visit.finish && visit.start < finish)
  }

  private slots(): number[] {
    const { opens, closes } = this.clinicSettingsService.read()
    const first = this.clinicTimeService.minuteOf(opens)
    const count = Math.ceil((this.clinicTimeService.minuteOf(closes) - first) / VisitRulesService.STEP)
    return Array.from({ length: count }, (_, index) => first + index * VisitRulesService.STEP)
  }
}
