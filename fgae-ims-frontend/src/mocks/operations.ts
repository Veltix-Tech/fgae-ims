import { baseLocations, organizationActivities } from './organization-store'
import type { WorkLocation, WorkRow, VolunteerRow } from '../services/contracts/manager-overview'
import { accounts } from './identities'
import { readRegisteredIdentities, readVolunteerMaintenance } from './credentials'
import { readApplication } from './application'
// Related fictional activity, allocation, assignment and attendance records, not UI counters.
export { readWorkLocations } from './organization-store'
export const workLocations: WorkLocation[] = baseLocations
export const allocations = [
  { id: 'synthetic-work-outreach', title: 'Community outreach', projectId: 'fictional-project-a', areaId: 'fictional-area-a', branchId: 'fictional-branch-a', state: 'ACTIVE' as const, dueAt: '2026-11-25T14:00:00Z', target: 3 },
  { id: 'synthetic-work-education', title: 'Youth education session', projectId: 'fictional-project-a', areaId: 'fictional-area-a', branchId: 'fictional-branch-a', state: 'PLANNED' as const, dueAt: '2026-11-28T14:00:00Z', target: 2 },
  { id: 'synthetic-work-incoming', title: 'Community information session', projectId: 'fictional-project-a', areaId: 'fictional-area-a', branchId: null, state: 'PLANNED' as const, dueAt: '2026-12-02T14:00:00Z', target: 2 },
  { id: 'synthetic-work-completed', title: 'Volunteer orientation', projectId: 'fictional-project-a', areaId: 'fictional-area-a', branchId: 'fictional-branch-a', state: 'COMPLETED' as const, dueAt: '2026-11-12T14:00:00Z', target: 1 },
  { id: 'synthetic-work-outside', title: 'Branch B outreach', projectId: 'fictional-project-b', areaId: 'fictional-area-b', branchId: 'fictional-branch-b', state: 'ACTIVE' as const, dueAt: '2026-11-26T14:00:00Z', target: 1 },
]
const seedIds = new Set(allocations.map(a => a.id))
export function readAllocations() {
  const extra = organizationActivities()
    .filter(a => !seedIds.has(a.id) && a.state !== 'DRAFT')
    .flatMap(a => a.allocations.map(row => ({
      id: row.id,
      title: a.title,
      projectId: a.projectId ?? '',
      areaId: row.areaId,
      branchId: row.branchId,
      state: (a.state === 'IN_PROGRESS' ? 'ACTIVE' : a.state === 'COMPLETED' ? 'COMPLETED' : a.state === 'CANCELLED' ? 'CANCELLED' : 'PLANNED') as 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED',
      dueAt: `${row.dueDate}T12:00:00+03:00`,
      target: row.target,
    })))
  return [...allocations, ...extra]
}
export const assignments = [
  { id: 'assignment-1', facilityId: 'synthetic-facility-a1', workId: 'synthetic-work-outreach', volunteerId: 'fictional-person-7', supervisorId: null },
  { id: 'assignment-2', facilityId: 'synthetic-facility-a3', workId: 'synthetic-work-completed', volunteerId: 'fictional-person-7', supervisorId: 'fictional-person-5' },
]
export const attendance = [{ id: 'attendance-1', assignmentId: 'assignment-1', state: 'PENDING' }, { id: 'attendance-2', assignmentId: 'assignment-2', state: 'APPROVED' }]
export function readWorkRows(level: 'area' | 'branch'): WorkRow[] {
  return readAllocations().filter(row => level === 'area' || row.branchId).map(row => {
    const assigned = assignments.filter(item => item.workId === row.id)
    return {
      id: row.id, title: row.title, locationId: level === 'area' ? row.areaId : row.branchId!, state: row.state, dueAt: row.dueAt, target: row.target, assigned: assigned.length,
      attendancePending: attendance.filter(item => item.state === 'PENDING' && assigned.some(assignment => assignment.id === item.assignmentId)).length,
      needsAllocation: !row.branchId && !['COMPLETED', 'CANCELLED'].includes(row.state), needsSupervisor: !['COMPLETED', 'CANCELLED'].includes(row.state) && assigned.some(item => !item.supervisorId),
    }
  })
}
export function readApplicationSummaries() {
  const identities = new Map([...accounts, ...readRegisteredIdentities()].map(identity => [identity.id, identity]))
  return [...identities.values()].flatMap(identity => { const row = readApplication(identity); return row ? [{ id: row.id, ownerId: row.ownerId, name: row.fields.fullName, locationId: row.fields.branchId, state: row.status, updatedAt: row.updatedAt }] : [] })
}
export function readVolunteerSummaries(): VolunteerRow[] {
  // Approved applications identify volunteers; maintained status and placement take precedence.
  return readApplicationSummaries().filter(row => row.state === 'APPROVED').map(row => { const profile = readVolunteerMaintenance(row.ownerId); return { id: row.ownerId, name: profile?.name ?? row.name, locationId: profile?.branchId ?? row.locationId, state: profile?.state ?? 'ACTIVE', updatedAt: profile?.updatedAt ?? row.updatedAt } })
}
