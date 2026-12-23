@Test(ClinicTestSetup, {"partition":"tests"})
export default class ClinicTimeServiceTest {
  @Fake
  clinicSettingsService!: ClinicSettingsService

  @CsvSource([["2030-01-02T03:30:00Z", "2030-01-02", 30], ["2030-07-02T03:30:00Z", "2030-07-02", 90]])
  async testReadsTheClockOfTheClinicZone(instant: string, date: string, minute: number): Promise<void> {
    this.clinicSettingsService = {
      read: () => ({ timezone: 'America/Toronto', opens: '09:00', closes: '17:00', notice: 120 }),
    } as unknown as ClinicSettingsService
    Assert.equals({ date, minute }, this.construct(ClinicTimeService).earliestStart(new Date(instant)))
  }
}
