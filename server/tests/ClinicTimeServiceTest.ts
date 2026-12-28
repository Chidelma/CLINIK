@Test(ClinicTestSetup, {"partition":"tests"})
export default class ClinicTimeServiceTest {
  @Fake
  clinicSettingsService!: ClinicSettingsService

  async testReadsTheClockOfTheClinicZoneInWinterAndSummer(): Promise<void> {
    this.clinicSettingsService = {
      read: () => ({ timezone: 'America/Toronto', opens: '09:00', closes: '17:00', notice: 120 }),
    } as unknown as ClinicSettingsService
    const time = this.construct(ClinicTimeService)
    Assert.equals({ date: '2030-01-02', minute: 30 }, time.earliestStart(new Date('2030-01-02T03:30:00Z')))
    Assert.equals({ date: '2030-07-02', minute: 90 }, time.earliestStart(new Date('2030-07-02T03:30:00Z')))
    Assert.equals('2030-01-01', time.dayOf(new Date('2030-01-02T03:30:00Z')))
  }
}
