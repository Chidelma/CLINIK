import type { Problem } from '/models/Problem.ts'

@ErrorHandler
export default class ProblemErrorHandler {
  @HandlesError
  @ResponseStatus(422)
  refuseBooking(error: BookingRejected): Problem {
    return { code: 'booking-rejected', message: error.message }
  }

  @HandlesError
  @ResponseStatus(409)
  reportTaken(error: TimeTaken): Problem {
    return { code: 'time-taken', message: error.message }
  }
}
