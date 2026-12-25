import {mapBulkContext,mapBulkResult,validateBulkIds} from '../services/contracts/bulk-access'
import { organizationProjects, organizationAreas, organizationBranches, lockedOrganization } from './organization-store'
import { authService } from './auth'
import { directoryUsers } from './portfolio'
import { accessRecord, mutateAccess, mutateBulkAccess } from './credentials'
import { AccessError, canAdminUsers, mapAccessContext, mapAccessResult, type AccessScope, type AccessService } from '../services/contracts/user-access'
async function guard(signal?: AbortSignal) { const identity = await authService.restore(signal); if (!identity) throw new AccessError('SESSION_EXPIRED'); if (!canAdminUsers(identity)) throw new AccessError('FORBIDDEN'); return identity }
export function accessScopes(id = '@self'): AccessScope[] {
  return [{ kind: 'global', id: '*', name: 'Organization-wide', roles: ['SUPER_ADMIN','HR','FINANCE_OFFICER'] },
    ...organizationAreas().filter(a=>a.state==='ACTIVE').map(a=>({kind:'area' as const,id:a.id,name:a.name,roles:['AREA_MANAGER','HR','VOLUNTEER_MANAGER','FINANCE_OFFICER'] as AccessScope['roles']})),
    ...organizationBranches().filter(b=>b.state==='ACTIVE'&&organizationAreas().some(a=>a.id===b.areaId&&a.state==='ACTIVE')).map(b=>({kind:'branch' as const,id:b.id,name:b.name,roles:['BRANCH_MANAGER','HR','VOLUNTEER_MANAGER','FINANCE_OFFICER'] as AccessScope['roles']})),
    ...organizationProjects().filter(p=>p.state!=='CANCELLED').map(p=>({kind:'project' as const,id:p.id,name:p.name,roles:['PROJECT_MANAGER','FINANCE_OFFICER'] as AccessScope['roles']})),
    { kind: 'self', id, name: 'Own records', roles: ['VOLUNTEER','MEMBER'] }, { kind: 'supervision', id, name: 'Own supervision', roles: ['FIELD_SUPERVISOR'] }]
}
function bulkContext(identity:import('../services/contracts/auth').Identity,ids:string[]){const all=directoryUsers();return mapBulkContext({ownerId:identity.id,records:ids.map(id=>{const user=all.find(u=>u.id===id);if(!user)throw new AccessError('NOT_FOUND');return {record:{...(accessRecord(id)??{version:1,history:[]}),user},scopes:accessScopes(id)}})},identity,ids)}
export const accessService: AccessService = {
 async bulkLoad(ids,signal){validateBulkIds(ids);const identity=await guard(signal);return {identity,context:bulkContext(identity,ids)}},
 async bulkSave(input,context,signal){return lockedOrganization(async()=>{const identity=await guard(signal);const result=await mutateBulkAccess(input,()=>bulkContext(identity,input.targets.map(t=>t.id)),directoryUsers,()=>guard(signal),signal);return mapBulkResult(result,identity,input,context)})},
  async load(id, signal) {
    const identity = await guard(signal); const user = id ? directoryUsers().find(row => row.id === id) : null
    if (id && !user) throw new AccessError('NOT_FOUND')
    const stored = id ? accessRecord(id) : null
    const record = user ? { ...(stored ?? { version: 1, history: [] }), user } : null
    return { identity, context: mapAccessContext({ ownerId: identity.id, record, scopes: accessScopes(id) }, identity, id) }
  },
  async save(input, signal) { return lockedOrganization(async () => { const identity = await guard(signal); return mapAccessResult(await mutateAccess(input, accessScopes(input.id), directoryUsers, () => guard(signal), signal), identity, input) }) },
}
