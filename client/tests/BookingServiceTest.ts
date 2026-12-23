@Test(BookingTestSetup, {"partition":"tests"})
export default class BookingServiceTest {
  @Fake
  visitClient!: VisitClient

  async testBooksAFreeTime(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    await booking.book()
    Assert.equals('2030-01-02 from 10:00 to 11:00, for Alex.', booking.confirmation)
  }

  async testAsksForTheMissingParts(): Promise<void> {
    const booking = this.booking()
    await booking.book()
    Assert.equals('Choose a day and a time, and write your name.', booking.problem)
  }

  async testReloadsTheFreeTimesAfterARefusal(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    this.refuseNextBooking()
    await booking.book()
    Assert.equals([['11:00'], 'This time is already taken.'], [booking.times, booking.problem])
  }

  private refuseNextBooking(): void {
    this.visitClient.freeTimes = async () => ({ times: ['11:00'], timezone: 'America/Toronto' })
    this.visitClient.book = async () => {
      throw new Error('This time is already taken.')
    }
  }

  private booking(): BookingService {
    this.visitClient = {
      freeTimes: async () => ({ times: ['10:00'], timezone: 'America/Toronto' }),
      visits: async () => ({ visits: [{ type: 'standard', start: '10:00', end: '11:00' }] }),
      book: async () => ({ date: '2030-01-02', start: '10:00', end: '11:00', patient: 'Alex' }),
    } as unknown as VisitClient
    return this.construct(BookingService)
  }
}
