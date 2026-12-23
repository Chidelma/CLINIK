import type { VisitSpan } from '/models/VisitSpan.ts'

export interface NamedSpan extends VisitSpan {
  patient: string
}
