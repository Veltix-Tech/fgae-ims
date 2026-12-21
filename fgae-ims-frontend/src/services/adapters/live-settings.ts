import { authService, client } from './live-auth'
import { AreaError } from '../contracts/areas'
import {
  canManageSettings,
  mapSettings,
  mapSettingsSaved,
  validateSettingsUpdate,
  type SettingsService,
} from '../contracts/settings'

async function guard(signal?: AbortSignal) {
  const identity = await authService.restore(signal)
  if (!identity) throw new AreaError('SESSION_EXPIRED')
  if (!canManageSettings(identity)) throw new AreaError('FORBIDDEN')
  return identity
}

export const settingsService: SettingsService = {
  async load(signal) {
    const identity = await guard(signal)
    return mapSettings(await client.organization('/settings', 'GET', undefined, signal), identity)
  },
  async update(input, signal) {
    const identity = await guard(signal)
    const next = validateSettingsUpdate(input)
    return mapSettingsSaved(
      await client.organization('/settings', 'PUT', next, signal),
      identity,
    )
  },
}
