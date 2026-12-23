import type { WallTime } from '/models/WallTime.ts'

@Service
export default class ClinicTimeService {
  private static readonly MINUTE = 60000
  private static readonly HOUR_MINUTES = 60

  @Needs
  clinicSettingsService!: ClinicSettingsService

  earliestStart(now: Date): WallTime {
    const { notice, timezone } = this.clinicSettingsService.read()
    return this.wallTime(new Date(now.getTime() + notice * ClinicTimeService.MINUTE), timezone)
  }

  minuteOf(clock: string): number {
    const [hour, minute] = clock.split(':').map(Number)
    return hour * ClinicTimeService.HOUR_MINUTES + minute
  }

  clockOf(minute: number): string {
    const hour = Math.floor(minute / ClinicTimeService.HOUR_MINUTES)
    return [hour, minute % ClinicTimeService.HOUR_MINUTES].map((part) => String(part).padStart(2, '0')).join(':')
  }

  private wallTime(instant: Date, timeZone: string): WallTime {
    const format = new Intl.DateTimeFormat('en-CA', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    })
    const parts = Object.fromEntries(format.formatToParts(instant).map((part) => [part.type, part.value]))
    return { date: `${parts.year}-${parts.month}-${parts.day}`, minute: this.minuteOf(`${parts.hour}:${parts.minute}`) }
  }
}
