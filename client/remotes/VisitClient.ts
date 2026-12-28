import type { BookingRequest } from '/models/BookingRequest.ts'
import type { DayVisits } from '/models/DayVisits.ts'
import type { FreeTimes } from '/models/FreeTimes.ts'
import type { Today } from '/models/Today.ts'
import type { Visit } from '/models/Visit.ts'

@HTTPClient
export default class VisitClient {
  @GetRequest("/today")
  async today(): Promise<Today | void> {}

  @GetRequest("/visits")
  async visits(@RequestParam("date") date: string): Promise<DayVisits | void> {}

  @GetRequest("/free-times")
  async freeTimes(@RequestParam("type") type: string, @RequestParam("date") date: string): Promise<FreeTimes | void> {}

  @PostRequest("/visits")
  async book(@RequestBody request: BookingRequest): Promise<Visit | void> {}
}
