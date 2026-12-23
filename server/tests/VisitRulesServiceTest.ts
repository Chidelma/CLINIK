@Test(ClinicTestSetup, {"partition":"tests"})
export default class VisitRulesServiceTest {
  private static readonly EARLIEST = { date: '2030-01-01', minute: 0 }
  private static readonly TAKEN = [{ type: 'standard', start: 600, finish: 660 }]

  @Fake
  clinicSettingsService!: ClinicSettingsService

  @Fake
  clinicTimeService!: ClinicTimeService

  async testATimeInsideClinicHoursIsAccepted(): Promise<void> {
    Assert.isTrue(this.rules().isWithinHours(600))
  }

  async testATimeOutsideClinicHoursIsRefused(): Promise<void> {
    const rules = this.rules()
    Assert.isTrue(!rules.isWithinHours(480))
    Assert.isTrue(!rules.isWithinHours(1080))
  }

  async testABookingThreeHoursAheadIsAllowed(): Promise<void> {
    Assert.isTrue(this.rules().isBookingAllowed({ date: '2030-01-02', minute: 780 }, this.earliest()))
  }

  async testABookingOneHourAheadIsRefused(): Promise<void> {
    Assert.isTrue(!this.rules().isBookingAllowed({ date: '2030-01-02', minute: 660 }, this.earliest()))
  }

  async testADayHasFreeTimes(): Promise<void> {
    const starts = this.rules().freeStarts('standard', '2030-01-02', [], VisitRulesServiceTest.EARLIEST)
    Assert.equals(15, starts.length)
  }

  async testAVisitMustNotEndAfterClosing(): Promise<void> {
    const rules = this.rules()
    Assert.isTrue(!rules.endsBeforeClosing(1050))
    const starts = rules.freeStarts('standard', '2030-01-02', [], VisitRulesServiceTest.EARLIEST)
    Assert.equals(960, starts[starts.length - 1])
  }

  async testFreeTimesDoNotOverlapAVisit(): Promise<void> {
    const starts = this.rules().freeStarts('standard', '2030-01-02', VisitRulesServiceTest.TAKEN, VisitRulesServiceTest.EARLIEST)
    Assert.equals([540, 660], starts.slice(0, 2))
  }

  async testEachTypeHasItsLength(): Promise<void> {
    const rules = this.rules()
    Assert.equals(90, rules.minutesOf('initial-consultation'))
    Assert.equals(60, rules.minutesOf('standard'))
    Assert.equals(30, rules.minutesOf('check-in'))
  }

  async testAVisitStartsOnTheHourOrHalfHour(): Promise<void> {
    const rules = this.rules()
    Assert.isTrue(rules.isOnHalfHour(630))
    Assert.isTrue(!rules.isOnHalfHour(615))
  }

  async testRefusesAnUnknownType(): Promise<void> {
    const rules = this.rules()
    Assert.isTrue(Assert.throws(() => rules.minutesOf('toString')) instanceof BookingRejected)
  }

  private earliest(): { date: string, minute: number } {
    return { date: '2030-01-02', minute: 720 }
  }

  private rules(): VisitRulesService {
    this.clinicSettingsService = {
      read: () => ({ timezone: 'America/Toronto', opens: '09:00', closes: '17:00', notice: 120 }),
    } as unknown as ClinicSettingsService
    const time = new ClinicTimeService()
    time.clinicSettingsService = this.clinicSettingsService
    this.clinicTimeService = time
    return this.construct(VisitRulesService)
  }
}
