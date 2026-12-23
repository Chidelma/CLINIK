@Test(ClinicTestSetup, {"partition":"tests"})
export default class VisitServiceTest {
  @Fake
  visitStoreService!: VisitStoreService

  async testKeepsTheNameOfTheBooking(): Promise<void> {
    const visit = await this.visits().book(this.request('10:00', 'standard'))
    Assert.equals(['Samuel', '10:00', '11:00'], [visit.patient, visit.start, visit.end])
  }

  async testRefusesAnOverlappingBooking(): Promise<void> {
    const visits = this.visits()
    await visits.book(this.request('10:00', 'standard'))
    const error = await visits.book(this.request('10:30', 'check-in')).catch((failure: Error) => failure)
    Assert.isTrue(error instanceof TimeTaken)
  }

  async testListsTheVisitsOfTheDay(): Promise<void> {
    const visits = this.visits()
    await visits.book(this.request('10:00', 'standard'))
    const day = await visits.visitsOfDay('2030-01-02')
    Assert.equals([{ type: 'standard', start: '10:00', end: '11:00' }], day.visits)
  }

  private request(start: string, type: string): BookingRequest {
    return { type, date: '2030-01-02', start, patient: ' Samuel ' }
  }

  private visits(): VisitService {
    const taken: StoredVisit[] = []
    this.visitStoreService = {
      ofDay: async () => taken,
      addIfFree: async (visit: StoredVisit) => {
        const free = !taken.some((other) => visit.start < other.finish && other.start < visit.finish)
        taken.push(...(free ? [visit] : []))
        return free
      },
    } as unknown as VisitStoreService
    const settings = { read: () => ({ timezone: 'America/Toronto', opens: '09:00', closes: '17:00', notice: 120 }) } as unknown as ClinicSettingsService
    const time = new ClinicTimeService()
    time.clinicSettingsService = settings
    const rules = new VisitRulesService()
    rules.clinicSettingsService = settings
    rules.clinicTimeService = time
    const visits = this.construct(VisitService)
    visits.clinicSettingsService = settings
    visits.clinicTimeService = time
    visits.requestCheckService = new RequestCheckService()
    visits.visitRulesService = rules
    return visits
  }
}
