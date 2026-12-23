import type { VisitTime } from '/models/VisitTime.ts'

export interface DayVisits {
  date: string
  timezone: string
  visits: VisitTime[]
}
