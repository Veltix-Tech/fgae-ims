import { authService } from './auth'
import { organizationActivities, organizationProjects, readOrganization, writeOrganization, lockedOrganization } from './organization-store'
import { projectSummaries, directoryUsers } from './portfolio'
import { readAssignments } from './operations'
import { allowanceRecords, budgetRecords, participantAttendance, paymentRecords } from './participant-records'
import { AreaError } from '../services/contracts/areas'
import {
  canCreateProject,
  canEditProject,
  canReadProjectRecord,
  canReadProjects,
  canReviewProjectApproval,
  canSubmitProject,
  mapProjectCreated,
  mapProjectDetail,
  mapProjectImpact,
  mapProjects,
  mapProjectUpdated,
  projectEditBlocked,
  projectValues,
  validateProject,
  validateProjectEdit,
  type ProjectHistoryEntry,
  type ProjectImpact,
  type ProjectMetadata,
  type ProjectRecord,
  type ProjectService,
} from '../services/contracts/projects'
import type { Identity } from '../services/contracts/auth'

async function guard(signal?: AbortSignal) {
  signal?.throwIfAborted()
  const i = await authService.restore(signal)
  if (!i) throw new AreaError('SESSION_EXPIRED')
  if (!canReadProjects(i)) throw new AreaError('FORBIDDEN')
  signal?.throwIfAborted()
  return i
}

function snapshot(identity: Identity, id?: string) {
  const summaries = projectSummaries()
  return mapProjects({
    ownerId: identity.id,
    complete: true,
    generatedAt: new Date().toISOString(),
    records: organizationProjects()
      .filter(p => (!id || p.id === id) && canReadProjectRecord(identity, p.id))
      .map(p => ({ ...p, summary: summaries.find(s => s.id === p.id)! })),
  }, identity)
}

function recordSnapshot(identity: Identity, record: ProjectMetadata) {
  const summary = projectSummaries().find(s => s.id === record.id)!
  const startAt = `${record.startDate}T00:00:00+03:00`
  const endAt = `${record.endDate}T23:59:59+03:00`
  const row: ProjectRecord = {
    ...record,
    summary: {
      ...summary,
      id: record.id,
      name: record.name,
      state: record.state,
      startAt,
      endAt,
      work: summary.work.filter(w => Date.parse(w.dueAt) >= Date.parse(startAt) && Date.parse(w.dueAt) <= Date.parse(endAt)),
    },
  }
  return mapProjects({ ownerId: identity.id, complete: true, generatedAt: new Date().toISOString(), records: [row] }, identity)
}

function impactFor(id: string, ownerId: string): ProjectImpact {
  const project = organizationProjects().find(p => p.id === id)
  if (!project) throw new AreaError('NOT_FOUND')
  const activities = organizationActivities().filter(a => a.projectId === id)
  const activeActivities = activities.filter(a => !['COMPLETED', 'CANCELLED'].includes(a.state))
  const openAllocations = activeActivities.flatMap(a => a.allocations).filter(a => !(a.branchAllocations?.length || a.branchId)).length
  const unsettledAllowances = allowanceRecords.filter(a => a.projectId === id && !['PAID', 'CANCELLED'].includes(a.state)).length
  const pendingPayments = paymentRecords.filter(p => p.projectId === id && p.state === 'PENDING').length
  const availableMinor = budgetRecords.filter(b => b.projectId === id).reduce((sum, b) => sum + b.availableMinor, 0)
  const assignedAccounts = directoryUsers().filter(u => u.state === 'ACTIVE' && u.grants.some(g => g.scope.kind === 'project' && g.scope.id === id)).length
  const starts = activities.map(a => a.startDate).sort()
  const ends = activities.map(a => a.endDate).sort()
  return {
    ownerId,
    projectId: id,
    version: project.version,
    activities: activities.length,
    activeActivities: activeActivities.length,
    openAllocations,
    unsettledAllowances,
    pendingPayments,
    availableMinor,
    assignedAccounts,
    minActivityStart: starts[0] ?? null,
    maxActivityEnd: ends.at(-1) ?? null,
  }
}

export const projectService: ProjectService = {
  async load(signal) { return snapshot(await guard(signal)) },
  async detail(id, signal) {
    const identity = await guard(signal)
    if (!canReadProjectRecord(identity, id)) throw new AreaError('FORBIDDEN')
    const s = snapshot(identity, id)
    const record = s.records[0]
    if (!record) throw new AreaError('NOT_FOUND')
    const ids = new Set(record.summary.work.flatMap(w => w.volunteerIds))
    const users = directoryUsers()
    const people = [...ids].map(pid => ({
      id: pid,
      name: users.find(u => u.id === pid)?.name ?? pid,
      workIds: record.summary.work.filter(w => w.volunteerIds.includes(pid)).map(w => w.id),
    }))
    const allAssignments = readAssignments()
    const evidence = participantAttendance().flatMap(e => {
      const a = allAssignments.find(a => a.id === e.assignmentId)
      return a && record.summary.work.some(w => w.id === a.workId)
        ? [{ id: e.id, workId: a.workId, volunteerId: a.volunteerId, date: e.date, attendance: e.attendance, verification: e.verification, available: e.evidence }]
        : []
    })
    return mapProjectDetail({
      ...s,
      record,
      people,
      evidence,
      budgets: budgetRecords.filter(b => b.projectId === id).map(b => ({ id: b.id, title: b.title, availableMinor: b.availableMinor })),
    }, identity, id)
  },
  async impact(id, signal) {
    const identity = await guard(signal)
    if (!canEditProject(identity, id)) throw new AreaError('FORBIDDEN')
    return mapProjectImpact(impactFor(id, identity.id), identity, id)
  },
  async create(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canCreateProject(identity)) throw new AreaError('FORBIDDEN')
      const next = validateProject(input)
      const { idempotencyKey, ...values } = next
      const payload = JSON.stringify(values)
      const store = readOrganization()
      const old = store.projectReceipts?.[idempotencyKey]
      if (old) {
        if (old.actor !== identity.id || old.payload !== payload) throw new AreaError('CONFLICT')
        return mapProjectCreated({ snapshot: recordSnapshot(identity, old.record), replayed: true }, identity, next)
      }
      if (organizationProjects(store).some(p => p.code === next.code)) throw new AreaError('DUPLICATE')
      const at = new Date().toISOString()
      const record: ProjectMetadata = {
        id: crypto.randomUUID(),
        code: next.code,
        name: next.name,
        description: next.description,
        startDate: next.startDate,
        endDate: next.endDate,
        ...(next.branchId ? { branchId: next.branchId } : {}),
        state: 'PLANNED',
        version: 1,
        createdAt: at,
        history: [{ id: crypto.randomUUID(), actorId: identity.id, actor: identity.name, at, reason: next.reason, action: 'CREATE' }],
      }
      const current = await guard(signal)
      if (!canCreateProject(current) || current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()
      writeOrganization({
        ...store,
        projects: [...(store.projects ?? []), record],
        projectReceipts: { ...store.projectReceipts, [idempotencyKey]: { actor: identity.id, payload, record } },
      })
      return mapProjectCreated({ snapshot: snapshot(identity, record.id), replayed: false }, identity, next)
    })
  },
  async update(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      const next = validateProjectEdit(input)
      if (!canEditProject(identity, next.id)) throw new AreaError('FORBIDDEN')
      const { idempotencyKey, ...rest } = next
      const payload = JSON.stringify({ kind: 'update', ...rest })
      const store = readOrganization()
      const oldReceipt = store.projectReceipts?.[idempotencyKey]
      if (oldReceipt) {
        if (oldReceipt.actor !== identity.id || oldReceipt.payload !== payload) throw new AreaError('CONFLICT')
        return mapProjectUpdated({ snapshot: recordSnapshot(identity, oldReceipt.record), replayed: true }, identity, next)
      }
      const all = organizationProjects(store)
      const old = all.find(p => p.id === next.id)
      if (!old) throw new AreaError('NOT_FOUND')
      if (old.version !== next.version) throw new AreaError('CONFLICT')
      if (!canCreateProject(identity) && next.code !== old.code) throw new AreaError('FORBIDDEN')
      if (all.some(p => p.id !== old.id && (p.code === next.code || p.name.toLocaleLowerCase() === next.name.toLocaleLowerCase()))) throw new AreaError('DUPLICATE')
      const before = projectValues(old)
      const after = projectValues(next)
      if (JSON.stringify(before) === JSON.stringify(after)) throw new AreaError('VALIDATION')
      const impact = impactFor(old.id, identity.id)
      const blocked = projectEditBlocked(before, after, impact, identity)
      if (blocked === 'restore' || blocked === 'code') throw new AreaError('FORBIDDEN')
      if (blocked) throw new AreaError('IMPACT_BLOCKED')
      const action: ProjectHistoryEntry['action'] =
        old.state === next.state ? 'UPDATE' :
        next.state === 'CANCELLED' ? 'CANCEL' :
        next.state === 'COMPLETED' ? 'COMPLETE' :
        old.state === 'CANCELLED' ? 'RESTORE' :
        next.state === 'ACTIVE' ? 'ACTIVATE' : 'UPDATE'
      const updated: ProjectMetadata = {
        ...old,
        ...after,
        version: old.version + 1,
        history: [...old.history, { id: crypto.randomUUID(), actorId: identity.id, actor: identity.name, at: new Date().toISOString(), reason: next.reason, action, before, after }],
      }
      const current = await guard(signal)
      if (!canEditProject(current, next.id) || current.id !== identity.id) throw new AreaError('FORBIDDEN')
      signal?.throwIfAborted()
      writeOrganization({
        ...store,
        projects: [...(store.projects ?? []).filter(p => p.id !== old.id), updated],
        projectReceipts: { ...store.projectReceipts, [idempotencyKey]: { actor: identity.id, payload, record: updated } },
      })
      return mapProjectUpdated({ snapshot: snapshot(identity, updated.id), replayed: false }, identity, next)
    })
  },
  async submit(id, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canSubmitProject(identity, id)) throw new AreaError('FORBIDDEN')
      const store = readOrganization()
      const old = organizationProjects(store).find(p => p.id === id)
      if (!old) throw new AreaError('NOT_FOUND')
      if (old.state !== 'DRAFT' && old.state !== 'PLANNED' && old.state !== 'REJECTED') throw new AreaError('CONFLICT')
      const before = projectValues(old)
      const after = { ...before, state: 'SUBMITTED' as const }
      const updated: ProjectMetadata = {
        ...old,
        state: 'SUBMITTED',
        rejectionReason: null,
        version: old.version + 1,
        history: [...old.history, { id: crypto.randomUUID(), actorId: identity.id, actor: identity.name, at: new Date().toISOString(), reason: 'Submitted for approval', action: 'SUBMIT', before, after }],
      }
      writeOrganization({ ...store, projects: [...(store.projects ?? []).filter(p => p.id !== old.id), updated] })
      return { identity, record: snapshot(identity, updated.id).records[0]! }
    })
  },
  async approve(id, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canReviewProjectApproval(identity)) throw new AreaError('FORBIDDEN')
      const store = readOrganization()
      const old = organizationProjects(store).find(p => p.id === id)
      if (!old) throw new AreaError('NOT_FOUND')
      if (old.state !== 'SUBMITTED') throw new AreaError('CONFLICT')
      const before = projectValues(old)
      const after = { ...before, state: 'APPROVED' as const }
      const updated: ProjectMetadata = {
        ...old,
        state: 'APPROVED',
        rejectionReason: null,
        version: old.version + 1,
        history: [...old.history, { id: crypto.randomUUID(), actorId: identity.id, actor: identity.name, at: new Date().toISOString(), reason: 'Approved project', action: 'APPROVE', before, after }],
      }
      writeOrganization({ ...store, projects: [...(store.projects ?? []).filter(p => p.id !== old.id), updated] })
      return { identity, record: snapshot(identity, updated.id).records[0]! }
    })
  },
  async reject(input, signal) {
    return lockedOrganization(async () => {
      const identity = await guard(signal)
      if (!canReviewProjectApproval(identity)) throw new AreaError('FORBIDDEN')
      const reason = input.rejectionReason.trim()
      if (reason.length < 5 || reason.length > 1000) throw new AreaError('VALIDATION')
      const store = readOrganization()
      const old = organizationProjects(store).find(p => p.id === input.id)
      if (!old) throw new AreaError('NOT_FOUND')
      if (old.state !== 'SUBMITTED') throw new AreaError('CONFLICT')
      const before = projectValues(old)
      const after = { ...before, state: 'REJECTED' as const }
      const updated: ProjectMetadata = {
        ...old,
        state: 'REJECTED',
        rejectionReason: reason,
        version: old.version + 1,
        history: [...old.history, { id: crypto.randomUUID(), actorId: identity.id, actor: identity.name, at: new Date().toISOString(), reason, action: 'REJECT', before, after }],
      }
      writeOrganization({ ...store, projects: [...(store.projects ?? []).filter(p => p.id !== old.id), updated] })
      return { identity, record: snapshot(identity, updated.id).records[0]! }
    })
  },
}
