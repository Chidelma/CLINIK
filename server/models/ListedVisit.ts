import type { VisitTime } from '/models/VisitTime.ts'

export interface ListedVisit extends VisitTime {
  patient: string
}
