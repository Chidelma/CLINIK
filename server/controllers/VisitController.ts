import type { BookingRequest } from '/models/BookingRequest.ts'
import type { DayVisits } from '/models/DayVisits.ts'
import type { FreeTimes } from '/models/FreeTimes.ts'
import type { Today } from '/models/Today.ts'
import type { Visit } from '/models/Visit.ts'

@RequestRoute("")
@Public
export default class VisitController {
  @Needs
  visitService!: VisitService

  @GetRoute("/today")
  getToday(): Today {
    return this.visitService.today()
  }

  @GetRoute("/visits")
  getVisits(@FromQuery date: string): Promise<DayVisits> {
    return this.visitService.visitsOfDay(date)
  }

  @GetRoute("/free-times")
  getFreeTimes(@FromQuery type: string, @FromQuery date: string): Promise<FreeTimes> {
    return this.visitService.freeTimes(type, date)
  }

  @PostRoute("/visits")
  @ResponseStatus(201)
  postVisit(@FromBody request: BookingRequest): Promise<Visit> {
    return this.visitService.book(request)
  }
}
