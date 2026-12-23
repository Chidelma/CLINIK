@Service
export default class RequestCheckService {
  private static readonly CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
  private static readonly DATE = /^\d{4}-\d{2}-\d{2}$/
  private static readonly LONGEST_NAME = 80

  date(value: string): string {
    this.requireThat(this.isDay(value), 'The date must be a real day, written YYYY-MM-DD.')
    return value
  }

  clock(value: string): string {
    this.requireThat(RequestCheckService.CLOCK.test(value), 'The time must be written HH:MM.')
    return value
  }

  name(value: string): string {
    const name = value.trim()
    this.requireThat(this.fits(name), 'The name must have 1 to 80 characters.')
    return name
  }

  private requireThat(isValid: boolean, message: string): void {
    if (!isValid) {
      throw new BookingRejected(message)
    }
  }

  private isDay(value: string): boolean {
    return RequestCheckService.DATE.test(value) && this.exists(value)
  }

  private fits(name: string): boolean {
    return name.length > 0 && name.length <= RequestCheckService.LONGEST_NAME
  }

  private exists(date: string): boolean {
    const time = Date.parse(`${date}T00:00:00Z`)
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date)
  }
}
