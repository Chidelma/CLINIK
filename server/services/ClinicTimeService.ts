import type { WallTime } from '/models/WallTime.ts'

@Service
export default class ClinicTimeService {
  private static readonly MINUTE = 60000
  private static readonly HOUR_MINUTES = 60
  private static readonly SEPARATOR = ':'
  private static readonly DIGITS = '2-digit'

  @Needs
  clinicSettingsService!: ClinicSettingsService

  earliestStart(now: Date): WallTime {
    const { notice, timezone } = this.clinicSettingsService.read()
    return this.wallTime(new Date(now.getTime() + notice * ClinicTimeService.MINUTE), timezone)
  }

  dayOf(instant: Date): string {
    return this.wallTime(instant, this.clinicSettingsService.read().timezone).date
  }

  minuteOf(clock: string): number {
    const [hour, minute] = clock.split(ClinicTimeService.SEPARATOR).map(Number)
    return hour * ClinicTimeService.HOUR_MINUTES + minute
  }

  clockOf(minute: number): string {
    const hour = Math.floor(minute / ClinicTimeService.HOUR_MINUTES)
    return [hour, minute % ClinicTimeService.HOUR_MINUTES].map((part) => String(part).padStart(2, '0')).join(ClinicTimeService.SEPARATOR)
  }

  private wallTime(instant: Date, timeZone: string): WallTime {
    const format = new Intl.DateTimeFormat('en-CA', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: ClinicTimeService.DIGITS, day: ClinicTimeService.DIGITS,
      hour: ClinicTimeService.DIGITS, minute: ClinicTimeService.DIGITS,
    })
    const parts = Object.fromEntries(format.formatToParts(instant).map((part) => [part.type, part.value]))
    return { date: `${parts.year}-${parts.month}-${parts.day}`, minute: this.minuteOf([parts.hour, parts.minute].join(ClinicTimeService.SEPARATOR)) }
  }
}
