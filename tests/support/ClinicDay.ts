export default class ClinicDay {
  private static readonly DAY = 86400000

  static ahead(days: number): string {
    return new Date(Date.now() + days * ClinicDay.DAY).toISOString().slice(0, 10)
  }
}
