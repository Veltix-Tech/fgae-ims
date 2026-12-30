import {mapBulkContext,mapBulkResult,validateBulkIds,prepareBulk} from '../contracts/bulk-access'
import { authService, client } from './live-auth'
import { AccessError, canAdminUsers, mapAccessContext, mapAccessResult, type AccessService } from '../contracts/user-access'
async function guard(signal?: AbortSignal) { const identity = await authService.restore(signal); if (!identity) throw new AccessError('SESSION_EXPIRED'); if (!canAdminUsers(identity)) throw new AccessError('FORBIDDEN'); return identity }
export const accessService: AccessService = {
 async bulkLoad(ids,signal){validateBulkIds(ids);const identity=await guard(signal);const query=new URLSearchParams();ids.forEach(id=>query.append('id',id));return {identity,context:mapBulkContext(await client.userAccess(`/users/bulk-context?${query}`,'GET',undefined,signal),identity,ids)}},
 async bulkSave(input,context,signal){const identity=await guard(signal);prepareBulk(input,context);return mapBulkResult(await client.userAccess('/users/bulk-access','POST',input,signal),identity,input,context)},
  async load(id, signal) { const identity = await guard(signal); return { identity, context: mapAccessContext(await client.userAccess(id ? `/users/${encodeURIComponent(id)}` : '/users/create-context', 'GET', undefined, signal), identity, id) } },
  async save(input, signal) { const identity = await guard(signal); return mapAccessResult(await client.userAccess(input.id ? `/users/${encodeURIComponent(input.id)}/access` : '/users', input.id ? 'PUT' : 'POST', input, signal), identity, input) },
  async resetStaffPassword(targetUserId, signal) {
    await guard(signal)
    const data = await client.adminResetPassword(targetUserId, signal)
    const temp = data.temporaryPassword ?? data.temporary_password
    return { temporaryPassword: typeof temp === 'string' && temp ? temp : null }
  },
  async assignStaffRole(input, signal) {
    await guard(signal)
    await client.assignStaffRole(input, signal)
  },
}
