@Service
export default class RequestCheckService {
  private static readonly CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
  private static readonly DATE = /^\d{4}-\d{2}-\d{2}$/
  private static readonly LONGEST_NAME = 80

  date(value: string): string {
    if (!RequestCheckService.DATE.test(String(value)) || !this.exists(value)) {
      throw new BookingRejected('The date must be a real day, written YYYY-MM-DD.')
    }
    return value
  }

  clock(value: string): string {
    if (!RequestCheckService.CLOCK.test(value)) {
      throw new BookingRejected('The time must be written HH:MM.')
    }
    return value
  }

  name(value: string): string {
    const name = value.trim()
    if (name.length === 0 || name.length > RequestCheckService.LONGEST_NAME) {
      throw new BookingRejected('The name must have 1 to 80 characters.')
    }
    return name
  }

  private exists(date: string): boolean {
    const time = Date.parse(`${date}T00:00:00Z`)
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date)
  }
}
