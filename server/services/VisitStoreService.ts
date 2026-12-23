import type { StoredVisit } from '/models/StoredVisit.ts'
import type { NamedSpan } from '/models/NamedSpan.ts'

@Service
export default class VisitStoreService {
  private static readonly TABLE = 'CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, type TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, finish INTEGER NOT NULL, patient TEXT NOT NULL)'
  private static readonly OF_DAY = 'SELECT type, start, finish, patient FROM visits WHERE date = ? ORDER BY start'
  private static readonly ADD = 'INSERT INTO visits (id, type, date, start, finish, patient) SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM visits WHERE date = ? AND start < ? AND finish > ?) RETURNING id'

  @Needs
  dataSource!: DataSource

  async ofDay(date: string): Promise<NamedSpan[]> {
    await this.prepare()
    return await this.dataSource.query(VisitStoreService.OF_DAY, [date]) as NamedSpan[]
  }

  async addIfFree(visit: StoredVisit): Promise<boolean> {
    await this.prepare()
    const rows = await this.dataSource.query(VisitStoreService.ADD, this.values(visit)) as unknown[]
    return rows.length === 1
  }

  private async prepare(): Promise<void> {
    await this.dataSource.execute(VisitStoreService.TABLE)
  }

  private values(visit: StoredVisit): (string | number)[] {
    const { id, type, date, start, finish, patient } = visit
    return [id, type, date, start, finish, patient, date, finish, start]
  }
}
