import type { TaskScheduler } from '/models/TaskScheduler.ts'

@Test(BookingTestSetup, {"partition":"tests"})
export default class BookingServiceTest {
  @Fake
  visitClient!: VisitClient

  @Fake
  taskScheduler!: TaskScheduler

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
    Assert.equals([['11:00'], 'This time is already taken.', 'Not booked'], [booking.times, booking.problem, booking.problemTitle])
  }

  async testForgetsTheEarlierDayWhenTheNextDayCannotBeLoaded(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    this.failFreeTimes()
    await booking.chooseDay({ detail: { value: '2030-01-03' } })
    Assert.equals(
      [[], [], 'Choose a day to see the free times.', 'Choose a day to see its visits.'],
      [booking.times, booking.visits, booking.timesNote, booking.visitsNote],
    )
  }

  async testForgetsTheEarlierTypeWhenTheNextTypeCannotBeLoaded(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    this.failFreeTimes()
    await booking.chooseType({ target: { value: 'check-in' } })
    Assert.equals([[], [], 'Not loaded'], [booking.times, booking.visits, booking.problemTitle])
  }

  async testKeepsTheTimesOfTheChosenDayWhenAnEarlierAnswerIsSlow(): Promise<void> {
    const booking = this.booking()
    const answerEarlierDay = this.slowFreeTimes('2030-01-02')
    const earlier = booking.chooseDay({ detail: { value: '2030-01-02' } })
    await booking.chooseDay({ detail: { value: '2030-01-03' } })
    answerEarlierDay()
    await earlier
    Assert.equals(['12:00'], booking.times)
  }

  async testKeepsTheVisitsOfTheChosenDayWhenAnEarlierAnswerIsSlow(): Promise<void> {
    const booking = this.booking()
    const answerEarlierDay = this.slowVisits('2030-01-02')
    const earlier = booking.chooseDay({ detail: { value: '2030-01-02' } })
    await this.pendingCalls()
    await booking.chooseDay({ detail: { value: '2030-01-03' } })
    answerEarlierDay()
    await earlier
    Assert.equals(['12:00'], booking.visits.map((visit) => visit.start))
  }

  async testSendsOneBookingWhenTheButtonIsPressedTwice(): Promise<void> {
    const booking = this.booking()
    const sent = this.recordBookings()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    await Promise.all([booking.book(), booking.book()])
    Assert.equals([1, ''], [sent.length, booking.problem])
    booking.chooseTime({ target: { value: '10:00' } })
    await booking.book()
    Assert.equals(2, sent.length)
  }

  async testSaysBookedWhenTheReloadAfterTheBookingFails(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    this.failFreeTimes()
    await booking.book()
    Assert.equals('2030-01-02 from 10:00 to 11:00, for Alex.', booking.confirmation)
  }

  async testTitlesALoadFailureAsNotLoaded(): Promise<void> {
    const booking = this.booking()
    this.failFreeTimes()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    Assert.equals(['Not loaded', 'Failed to fetch'], [booking.problemTitle, booking.problem])
  }

  async testKeepsTheRefusalWhenTheReloadAfterItFails(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    this.refuseNextBooking()
    this.failFreeTimes()
    await booking.book()
    Assert.equals(['Not booked', 'This time is already taken.'], [booking.problemTitle, booking.problem])
  }

  async testAsksTheClinicForTheFirstDayThatCanBeBooked(): Promise<void> {
    const booking = this.booking()
    await booking.loadFirstDay()
    Assert.equals('2030-01-01', booking.firstDay)
  }

  async testSaysWhatToDoWhenTheClinicCannotBeReached(): Promise<void> {
    const booking = this.booking()
    this.visitClient.freeTimes = async () => {
      throw Object.assign(new Error('Behavior adapter operation failed.'), { name: 'BehaviorError' })
    }
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    Assert.equals('The clinic could not be reached. Check your connection and try again.', booking.problem)
  }

  async testTellsAScreenReaderOnlyHowManyTimesAreFree(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    const one = booking.timesStatus
    this.refuseNextBooking()
    this.visitClient.freeTimes = async (type: string, date: string) => ({ type, date, minutes: 60, times: ['10:00', '11:00'], timezone: 'America/Toronto' })
    await booking.chooseDay({ detail: { value: '2030-01-03' } })
    const two = booking.timesStatus
    this.visitClient.freeTimes = async (type: string, date: string) => ({ type, date, minutes: 60, times: [], timezone: 'America/Toronto' })
    await booking.chooseDay({ detail: { value: '2030-01-04' } })
    Assert.equals(['1 free time.', '2 free times.', 'There is no free time on this day.'], [one, two, booking.timesNote])
  }

  async testHasItsOwnTextForAServerError(): Promise<void> {
    const booking = this.booking()
    this.visitClient.freeTimes = async () => {
      throw Object.assign(new Error('HTTP 500'), { name: 'BehaviorError', code: 'HTTP_STATUS', status: 500 })
    }
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    Assert.equals('The clinic had a problem. Try again in a few minutes.', booking.problem)
  }

  async testOffersToTryAgainWhenTodayCannotBeLoaded(): Promise<void> {
    const booking = this.booking()
    const answer = this.visitClient.today
    this.visitClient.today = async () => {
      throw new Error('Failed to fetch')
    }
    await booking.loadFirstDay()
    const failed = booking.firstDayFailed
    this.visitClient.today = answer
    await booking.loadFirstDay()
    Assert.equals([true, false, '2030-01-01', ''], [failed, booking.firstDayFailed, booking.firstDay, booking.problem])
  }

  async testLeavesNoDayChosenWhenItsTimesCannotBeLoaded(): Promise<void> {
    const booking = this.booking()
    this.failFreeTimes()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    Assert.equals(['', 'Choose a day to see the free times.'], [booking.date, booking.timesNote])
  }

  async testKeepsTheLaterDayWhenAnEarlierDayFailsSlowly(): Promise<void> {
    const booking = this.booking()
    const failEarlierDay = this.slowFailingFreeTimes('2030-01-02')
    const earlier = booking.chooseDay({ detail: { value: '2030-01-02' } })
    await booking.chooseDay({ detail: { value: '2030-01-03' } })
    failEarlierDay()
    await earlier
    Assert.equals(['2030-01-03', ['12:00']], [booking.date, booking.times])
  }

  async testShowsTheWaitAgainWhileItTriesAgain(): Promise<void> {
    const booking = this.booking()
    this.failToday()
    await booking.loadFirstDay()
    const answer = Promise.withResolvers<{ date: string }>()
    this.visitClient.today = async () => answer.promise
    const retry = booking.loadFirstDay()
    await this.pendingCalls()
    const failedWhileWaiting = booking.firstDayFailed
    answer.resolve({ date: '2030-01-01' })
    await retry
    Assert.equals([false, '2030-01-01'], [failedWhileWaiting, booking.firstDay])
  }

  async testLeavesNoDayChosenWhenTheReloadAfterTheBookingFails(): Promise<void> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    this.failFreeTimes()
    await booking.book()
    Assert.equals(['', [], [], '2030-01-02 from 10:00 to 11:00, for Alex.'], [booking.date, booking.times, booking.visits, booking.confirmation])
  }

  async testSaysTheVisitMayBeBookedWhenTheConnectionIsLost(): Promise<void> {
    const booking = await this.filledBooking()
    this.failNextBooking({ name: 'BehaviorError', code: 'HTTP_NETWORK' })
    await booking.book()
    Assert.equals(
      ['Not confirmed', 'The clinic could not be reached. Check your connection and try again. Your visit may already be booked.', true],
      [booking.problemTitle, booking.problem, booking.unanswered],
    )
  }

  async testSaysTheVisitMayBeBookedWhenTheClinicHasAFault(): Promise<void> {
    const booking = await this.filledBooking()
    this.failNextBooking({ name: 'BehaviorError', code: 'HTTP_STATUS', status: 500 })
    await booking.book()
    Assert.equals(
      ['Not confirmed', 'The clinic had a problem. Try again in a few minutes. Your visit may already be booked.', true],
      [booking.problemTitle, booking.problem, booking.unanswered],
    )
  }

  async testShowsTheSavedVisitAfterAnUnknownAnswer(): Promise<void> {
    const booking = await this.filledBooking()
    this.visitClient.visits = async (date: string) => ({ date, timezone: 'America/Toronto', visits: [{ type: 'standard', start: '14:00', end: '15:00' }] })
    this.failNextBooking({ name: 'BehaviorError', code: 'HTTP_STATUS', status: 500 })
    await booking.book()
    Assert.equals([['14:00'], 'Not confirmed', true], [booking.visits.map((visit) => visit.start), booking.problemTitle, booking.unanswered])
  }

  async testShowsNoOldVisitListWhenItCannotBeReadAfterAnUnknownAnswer(): Promise<void> {
    const booking = await this.filledBooking()
    this.visitClient.visits = async () => {
      throw new Error('Failed to fetch')
    }
    this.failNextBooking({ name: 'BehaviorError', code: 'HTTP_NETWORK' })
    await booking.book()
    Assert.equals(
      [[], 'Not loaded', 'Not confirmed', '10:00', true],
      [booking.visits, booking.visitsNote, booking.problemTitle, booking.start, booking.unanswered],
    )
  }

  async testRemembersAnUnansweredBookingWhenThePageStartsAgain(): Promise<void> {
    const booking = await this.filledBooking()
    this.failNextBooking({ name: 'BehaviorError', code: 'HTTP_NETWORK' })
    await booking.book()
    await booking.chooseDay({ detail: { value: '2030-01-03' } })
    await booking.loadFirstDay()
    const restored = [booking.date, booking.problemTitle, booking.problem]
    booking.chooseTime({ target: { value: '10:00' } })
    this.failNextBooking({ status: 409 })
    await booking.book()
    Assert.equals(
      [['2030-01-02', 'Not confirmed', 'Your visit may already be booked.'], 'Behavior adapter operation failed. Your visit may already be booked.'],
      [restored, booking.problem],
    )
  }

  async testAsksForNoDayWhileTheVisitsOfTheChosenDayLoad(): Promise<void> {
    const booking = this.booking()
    const answer = this.slowVisits('2030-01-02')
    const choice = booking.chooseDay({ detail: { value: '2030-01-02' } })
    await this.pendingCalls()
    const whileLoading = booking.visitsNote
    answer()
    await choice
    Assert.equals('', whileLoading)
  }

  async testSaysTheVisitsOfTheChosenDayAreNotLoaded(): Promise<void> {
    const booking = this.booking()
    this.failVisits()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    Assert.equals(['2030-01-02', [], 'Not loaded'], [booking.date, booking.visits, booking.visitsNote])
  }

  async testDoesNotCallTheDayEmptyWhenItCannotBeReadAfterTheBooking(): Promise<void> {
    const booking = this.booking()
    this.visitClient.visits = async (date: string) => ({ date, timezone: 'America/Toronto', visits: [] })
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    this.failVisits()
    await booking.book()
    Assert.equals([[], 'Not loaded'], [booking.visits, booking.visitsNote])
  }

  async testStopsWaitingForTheVisitsSoonAfterABookingThatGotNoAnswer(): Promise<void> {
    const booking = await this.filledBooking()
    this.visitClient.visits = () => Promise.withResolvers<never>().promise
    this.failNextBooking({ name: 'BehaviorError', code: 'HTTP_NETWORK' })
    const started = performance.now()
    await booking.book()
    Assert.equals(['Not loaded', 'Not confirmed', true], [booking.visitsNote, booking.problemTitle, performance.now() - started < 6000])
  }

  async testShowsNoOldVisitListWhenTheDayCannotBeReadAfterABooking(): Promise<void> {
    const booking = await this.filledBooking()
    this.failVisits()
    await booking.book()
    Assert.equals([[], 'Not loaded', 'Not loaded'], [booking.visits, booking.visitsNote, booking.problemTitle])
  }

  async testAsksForNoDayWhileTheFreeTimesOfTheChosenDayLoad(): Promise<void> {
    const booking = this.booking()
    const answer = this.slowFreeTimes('2030-01-02')
    const choice = booking.chooseDay({ detail: { value: '2030-01-02' } })
    const whileLoading = booking.timesNote
    answer()
    await choice
    Assert.equals('', whileLoading)
  }

  private failVisits(): void {
    this.visitClient.visits = async () => {
      throw new Error('Failed to fetch')
    }
  }

  private async filledBooking(): Promise<BookingService> {
    const booking = this.booking()
    await booking.chooseDay({ detail: { value: '2030-01-02' } })
    booking.chooseTime({ target: { value: '10:00' } })
    booking.enterName({ target: { value: 'Alex' } })
    return booking
  }

  private failNextBooking(failure: Record<string, unknown>): void {
    this.visitClient.book = async () => {
      throw Object.assign(new Error('Behavior adapter operation failed.'), failure)
    }
  }

  private failToday(): void {
    this.visitClient.today = async () => {
      throw new Error('Failed to fetch')
    }
  }

  private refuseNextBooking(): void {
    this.visitClient.freeTimes = async (type: string, date: string) => ({ type, date, minutes: 60, times: ['11:00'], timezone: 'America/Toronto' })
    this.visitClient.book = async () => {
      throw Object.assign(new Error('This time is already taken.'), { status: 409 })
    }
  }

  private pendingCalls(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve))
  }

  private failFreeTimes(): void {
    this.visitClient.freeTimes = async () => {
      throw new Error('Failed to fetch')
    }
  }

  private slowFailingFreeTimes(slowDay: string): () => void {
    const gate = Promise.withResolvers<void>()
    this.visitClient.freeTimes = async (type: string, date: string) => {
      await (date === slowDay ? gate.promise : undefined)
      return { type, date, minutes: 60, times: ['12:00'], timezone: 'America/Toronto' }
    }
    return () => gate.reject(new Error('Failed to fetch'))
  }

  private slowFreeTimes(slowDay: string): () => void {
    const gate = Promise.withResolvers<void>()
    this.visitClient.freeTimes = async (type: string, date: string) => {
      await (date === slowDay ? gate.promise : undefined)
      return { type, date, minutes: 60, times: [date === slowDay ? '09:00' : '12:00'], timezone: 'America/Toronto' }
    }
    return () => gate.resolve()
  }

  private slowVisits(slowDay: string): () => void {
    const gate = Promise.withResolvers<void>()
    this.visitClient.visits = async (date: string) => {
      await (date === slowDay ? gate.promise : undefined)
      const start = date === slowDay ? '09:00' : '12:00'
      return { date, timezone: 'America/Toronto', visits: [{ type: 'standard', start, end: '13:00' }] }
    }
    return () => gate.resolve()
  }

  private recordBookings(): unknown[] {
    const sent: unknown[] = []
    const book = this.visitClient.book.bind(this.visitClient)
    this.visitClient.book = async (request) => {
      sent.push(request)
      return book(request)
    }
    return sent
  }

  private booking(): BookingService {
    this.visitClient = {
      today: async () => ({ date: '2030-01-01' }),
      freeTimes: async (type: string, date: string) => ({ type, date, times: ['10:00'], timezone: 'America/Toronto' }),
      visits: async (date: string) => ({ date, visits: [{ type: 'standard', start: '10:00', end: '11:00' }] }),
      book: async () => ({ date: '2030-01-02', start: '10:00', end: '11:00', patient: 'Alex' }),
    } as unknown as VisitClient
    this.taskScheduler = { render: async () => undefined }
    return this.construct(BookingService)
  }
}
