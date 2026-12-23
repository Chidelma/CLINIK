import type { ClinicSettings } from '/models/ClinicSettings.ts'

@Service
export default class ClinicSettingsService {
  read(): ClinicSettings {
    const settings = JSON.parse(String(process.env.KYCKR_APPLICATION_JSON))
    return settings.yon.clinic
  }
}
