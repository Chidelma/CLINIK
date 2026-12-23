import type { ListedVisit } from '/models/ListedVisit.ts'

export interface DayVisits {
  date: string
  timezone: string
  visits: ListedVisit[]
}
