import type { VisitTime } from '/models/VisitTime.ts'

export type DayVisits = {
  date: string
  timezone: string
  visits: VisitTime[]
}
