@Test(ClinicTestSetup, {"partition":"tests"})
export default class VisitServiceTest {
  @Fake
  clinicSettingsService!: ClinicSettingsService

  @Fake
  clinicTimeService!: ClinicTimeService

  @Fake
  requestCheckService!: RequestCheckService

  @Fake
  visitRulesService!: VisitRulesService

  @Fake
  visitStoreService!: VisitStoreService

  async testKeepsTheNameOfTheBooking(): Promise<void> {
    const visit = await this.visits().book(this.request('10:00', 'standard'))
    Assert.equals(['Alex', '10:00', '11:00'], [visit.patient, visit.start, visit.end])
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
    Assert.equals([{ type: 'standard', start: '10:00', end: '11:00', patient: 'Alex' }], day.visits)
  }

  private request(start: string, type: string): BookingRequest {
    return { type, date: '2030-01-02', start, patient: ' Alex ' }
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
    this.clinicSettingsService = {
      read: () => ({ timezone: 'America/Toronto', opens: '09:00', closes: '17:00', notice: 120 }),
    } as unknown as ClinicSettingsService
    const time = new ClinicTimeService()
    time.clinicSettingsService = this.clinicSettingsService
    this.clinicTimeService = time
    this.requestCheckService = new RequestCheckService()
    const rules = new VisitRulesService()
    rules.clinicSettingsService = this.clinicSettingsService
    rules.clinicTimeService = time
    this.visitRulesService = rules
    return this.construct(VisitService)
  }
}
