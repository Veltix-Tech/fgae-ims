import { useCallback, useEffect, useRef, useState } from 'react'
import { activityService } from '@activities-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  ClipboardTextIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { DirectoryToolbar } from '../../components/DirectoryToolbar'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { AreaError, canReadAreas } from '../../services/contracts/areas'
import { canReadProjectRecord } from '../../services/contracts/projects'
import {
  activityStates,
  canAllocateActivity,
  canAllocateAreaId,
  canCreateActivity,
  canEditActivity,
  canReadActivities,
  type ActivityDetail,
  type ActivityRecord,
  type ActivitySnapshot,
  type AllocationState,
} from '../../services/contracts/activities'
import { ActivityAllocator } from './ActivityAllocator'
import { ActivityEditor } from './ActivityEditor'
import { activityCopy } from './copy'

const allocationBadgeKey: Record<AllocationState, 'ASSIGNED' | 'ALLOC_IN_PROGRESS' | 'ALLOC_COMPLETED'> = {
  ASSIGNED: 'ASSIGNED',
  IN_PROGRESS: 'ALLOC_IN_PROGRESS',
  COMPLETED: 'ALLOC_COMPLETED',
}

const auditLabel = {
  CREATE: 'auditCREATE',
  UPDATE: 'auditUPDATE',
  PUBLISH: 'auditPUBLISH',
  START: 'auditSTART',
  COMPLETE: 'auditCOMPLETE',
  CANCEL: 'auditCANCEL',
  REOPEN: 'auditREOPEN',
  ALLOCATE: 'auditALLOCATE',
} as const

export function Activities({ id, mode = 'list' }: { id?: string; mode?: 'list' | 'create' | 'detail' | 'edit' | 'allocate' }) {
  const { locale, t } = useLocale()
  const c = activityCopy[locale]
  const create = mode === 'create'
  const editing = mode === 'edit'
  const allocating = mode === 'allocate'
  const viewingDetail = mode === 'detail'

  const loader = useCallback(async (signal: AbortSignal): Promise<ActivitySnapshot | ActivityDetail> => {
    if (create) {
      const s = await activityService.load(signal)
      if (!canCreateActivity(s.identity)) throw new AreaError('FORBIDDEN')
      return s
    }
    if (id && editing) {
      const detail = await activityService.detail(id, signal)
      if (!canEditActivity(detail.identity)) throw new AreaError('FORBIDDEN')
      const impact = await activityService.impact(id, signal)
      if (impact.version !== detail.record.version) throw new AreaError('CONFLICT')
      return { ...detail, impact }
    }
    if (id && allocating) {
      const detail = await activityService.detail(id, signal)
      const hasArea = detail.record.allocations.some(a => canAllocateAreaId(detail.identity, a.areaId))
      if (!hasArea || (!canEditActivity(detail.identity) && !detail.identity.grants.some(g => g.role === 'AREA_MANAGER' && g.scope.kind === 'area' && !!g.scope.id))) {
        throw new AreaError('FORBIDDEN')
      }
      if (!['DRAFT', 'COMPLETED', 'CANCELLED'].includes(detail.record.state)) {
        const impact = await activityService.impact(id, signal)
        if (impact.version !== detail.record.version) throw new AreaError('CONFLICT')
        return { ...detail, impact }
      }
      return detail
    }
    if (id && viewingDetail) {
      return activityService.detail(id, signal)
    }
    return activityService.load(signal)
  }, [id, create, editing, allocating, viewingDetail])

  const { data, busy, error, load } = useOrganizationSession(loader, canReadActivities)

  const backHref = (editing || allocating) && id ? `/activities/${encodeURIComponent(id)}` : '/activities'
  const backText = (editing || allocating) && id ? c.backActivity : c.back
  const headingText = create
    ? c.create
    : editing
      ? c.editActivity
      : allocating
        ? c.allocateWork
        : viewingDetail
          ? c.details
          : c.title
  const introText = create
    ? c.createIntro
    : editing
      ? c.editIntro
      : allocating
        ? c.allocateIntro
        : viewingDetail
          ? c.readOnlyDetailNote
          : c.intro

  return <section className="workspace-page areas-page review-page projects-page activities-page motion-enter" aria-labelledby="activities-heading">
    {mode !== 'list' && <a className="text-link" href={backHref}>{backText}</a>}
    <div className="application-heading">
      <div>
        <p className="eyebrow">{c.title}</p>
        <h1 id="activities-heading">{headingText}</h1>
        <p className="form-subtitle">{introText}</p>
      </div>
    </div>
    {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
    {error === 'homeSignInNote' ? <SessionNotice /> : error && (
      <div className="feedback error" role="alert">
        <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
        <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
      </div>
    )}
    {data && (
      create ? <ActivityEditor data={data as ActivitySnapshot} reload={load} />
        : editing ? <ActivityEditor key={(data as ActivityDetail).record.id} old={data as ActivityDetail} reload={load} />
          : allocating ? <ActivityAllocator key={(data as ActivityDetail).record.id} detail={data as ActivityDetail} reload={load} />
            : viewingDetail ? <Details data={data as ActivityDetail} />
              : <Directory data={data as ActivitySnapshot} reload={load} />
    )}
  </section>
}

function ActivityRow({ record: r, identity }: { record: ActivityRecord; identity: ActivitySnapshot['identity'] }) {
  const { locale } = useLocale()
  const c = activityCopy[locale]
  const [open, setOpen] = useState(false)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const allocated = r.allocations.reduce((sum, a) => sum + a.target, 0)
  const needsBranch = r.allocations.some(a => a.needsBranchAllocation)
  const panelId = `activity-detail-${r.id}-panel`

  return (
    <li>
      <div className="activity-row-summary">
        <div className="area-identity">
          <span className="area-symbol"><ClipboardTextIcon size={21} aria-hidden="true" /></span>
          <div>
            <h3><a className="activity-title-link" href={`/activities/${encodeURIComponent(r.id)}`}>{r.title}</a></h3>
            <span className="facility-code">{r.code}</span>
          </div>
        </div>
        <p className="activity-project-cell">
          <span className="area-mobile-label">{c.project}: </span>
          {r.projectId ? (
            canReadProjectRecord(identity, r.projectId)
              ? <a className="text-link" href={`/projects/${encodeURIComponent(r.projectId)}`}>{r.projectName}</a>
              : r.projectName
          ) : c.standalone}
        </p>
        <p className="activity-dates-cell"><span className="area-mobile-label">{c.dates}: </span>{projectDate(r.startDate, locale)} – {projectDate(r.endDate, locale)}</p>
        <div className="activity-badges">
          <span className="facility-status" data-state={r.state}><span aria-hidden="true" />{c[r.state]}</span>
          {needsBranch && <span className="activity-followup-pill">{c.needsBranchBadge}</span>}
        </div>
        <p className="activity-places-cell"><span className="area-mobile-label">{c.allocatedSummary}: </span>{number(allocated)} / {number(r.expectedParticipants)}</p>
        <div className="activity-toggle-cell">
          <Button
            className="secondary activity-detail-toggle"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${c.detailsAccordion} (${number(r.allocations.length)}): ${r.title}`}
            onClick={() => setOpen(o => !o)}
          >
            <span>{c.detailsToggle} ({number(r.allocations.length)})</span>
            <CaretDownIcon size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div id={panelId} className="accordion-panel" data-open={open} aria-hidden={!open} inert={!open}>
        <div className="accordion-content">
          <div className="activity-detail-drawer">
            <dl className="review-facts">
              <div className="project-description"><dt>{c.purpose}</dt><dd>{r.purpose}</dd></div>
              <div><dt>{c.locationRequirement}</dt><dd>{r.locationRequirement}</dd></div>
              <div><dt>{c.skills}</dt><dd>{r.skills || c.noSkills}</dd></div>
            </dl>
            <h4 className="activity-allocations-heading">{c.allocations}</h4>
            <ul className="activity-allocations-list">
              {r.allocations.map(a => (
                <li key={a.id}>
                  <div>
                    <strong>
                      {canReadAreas(identity)
                        ? <a className="text-link" href={`/areas/${encodeURIComponent(a.areaId)}`}>{a.areaName}</a>
                        : a.areaName}
                    </strong>
                    <p className="field-hint">{c.branch}: {a.branchName ?? c.unassignedBranch}</p>
                  </div>
                  <span className="facility-status" data-state={a.state}><span aria-hidden="true" />{c[allocationBadgeKey[a.state]]}</span>
                  <p>{c.assignedOfTarget}: <strong>{number(a.assigned)} / {number(a.target)}</strong></p>
                  <p>{c.dueDate}: {projectDate(a.dueDate, locale)}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </li>
  )
}

function Directory({ data, reload }: { data: ActivitySnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = activityCopy[locale]
  const params = new URLSearchParams(location.search)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [status, setStatus] = useState(() => activityStates.some(s => s === params.get('status')) ? params.get('status')! : '')
  const [area, setArea] = useState(() => params.get('area') ?? '')
  const [allocation, setAllocation] = useState(() => params.get('allocation') === 'needs-branch' ? 'needs-branch' : '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!status) + Number(!!area) + Number(!!allocation)
  const clear = () => { setQ(''); setStatus(''); setArea(''); setAllocation(''); setPage(1) }

  const filtered = data.records
    .filter(r => {
      if (status && r.state !== status) return false
      if (area && !r.allocations.some(a => a.areaId === area)) return false
      if (allocation === 'needs-branch' && !r.allocations.some(a => a.needsBranchAllocation)) return false
      const term = q.trim().toLocaleLowerCase()
      if (!term) return true
      const haystack = `${r.title} ${r.code} ${r.projectName ?? ''} ${r.allocations.map(a => `${a.areaName} ${a.branchName ?? ''}`).join(' ')}`.toLocaleLowerCase()
      return haystack.includes(term)
    })
    .sort((a, b) => Number(['COMPLETED', 'CANCELLED'].includes(a.state)) - Number(['COMPLETED', 'CANCELLED'].includes(b.state)) || a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title, locale))

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const key of ['q', 'status', 'area', 'allocation', 'page']) url.searchParams.delete(key)
    for (const [key, value] of [
      ['q', q],
      ['status', status],
      ['area', area],
      ['allocation', allocation],
      ['page', current > 1 ? String(current) : ''],
    ]) if (value) url.searchParams.set(key!, value)
    history.replaceState(null, '', url)
  }, [q, status, area, allocation, current])

  return <section className="application-card area-directory">
    <DirectoryToolbar href={canCreateActivity(data.identity) ? '/activities/new' : undefined} label={c.create}><h2>{c.title}</h2></DirectoryToolbar>
    <div className="facility-tools">
      <div className="facility-search">
        <MagnifyingGlassIcon size={20} aria-hidden="true" />
        <label className="sr-only" htmlFor="activity-search">{c.search}</label>
        <input id="activity-search" type="search" maxLength={120} placeholder={c.search} value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
      </div>
      <Button id="activity-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="activity-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
        <SlidersHorizontalIcon size={18} aria-hidden="true" />
        {c.filters}
        {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
        <CaretDownIcon size={16} aria-hidden="true" />
      </Button>
      <Button id="activity-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}><ArrowClockwiseIcon size={19} aria-hidden="true" /></Button>
    </div>

    <div id="activity-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
      <div className="accordion-content">
        <div className="facility-filter-fields">
          <AccordionSelect
            id="activity-status"
            label={c.status}
            value={status}
            options={[{ value: '', label: c.allStatuses }, ...activityStates.map(value => ({ value, label: c[value] }))]}
            onChange={v => { setStatus(v); setPage(1) }}
          />
          <AccordionSelect
            id="activity-area"
            label={c.area}
            value={area}
            options={[{ value: '', label: c.allAreas }, ...data.areas.map(a => ({ value: a.id, label: a.name }))]}
            onChange={v => { setArea(v); setPage(1) }}
          />
          <AccordionSelect
            id="activity-allocation"
            label={c.allocationFilter}
            value={allocation}
            options={[{ value: '', label: c.allAllocations }, { value: 'needs-branch', label: c.needsBranchFilter }]}
            onChange={v => { setAllocation(v); setPage(1) }}
          />
        </div>
      </div>
    </div>

    {filterCount > 0 && (
      <div className="facility-filter-chips">
        {status && (
          <Button className="facility-filter-chip" onClick={() => { setStatus(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.status}`}>
            <span>{c[status as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
          </Button>
        )}
        {area && (
          <Button className="facility-filter-chip" onClick={() => { setArea(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.area}`}>
            <span>{data.areas.find(a => a.id === area)?.name ?? area}</span><XIcon size={14} aria-hidden="true" />
          </Button>
        )}
        {allocation && (
          <Button className="facility-filter-chip" onClick={() => { setAllocation(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.allocationFilter}`}>
            <span>{c.needsBranchFilter}</span><XIcon size={14} aria-hidden="true" />
          </Button>
        )}
      </div>
    )}

    <div className="area-result-heading facility-result-heading">
      <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
      <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
      {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
    </div>

    <div className="area-columns facility-columns activity-columns" aria-hidden="true">
      <span>{c.titleField}</span><span>{c.project}</span><span>{c.dates}</span><span>{c.status}</span><span>{c.allocatedSummary}</span><span></span>
    </div>

    <AnimatedResults changeKey={JSON.stringify([q, status, area, allocation, current])}>
      <ul className="area-list activity-list">
        {filtered.slice((current - 1) * 8, current * 8).map(r => (
          <ActivityRow key={r.id} record={r} identity={data.identity} />
        ))}
      </ul>
      {!filtered.length && <p className="workspace-empty">{data.records.length ? c.empty : c.noRecords}</p>}
    </AnimatedResults>

    <nav className="directory-pages" aria-label={t('portPage')}>
      <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
      <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
      <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
    </nav>
    <p className="workspace-footnote">{c.readOnlyNote}</p>
  </section>
}

function Details({ data }: { data: ActivityDetail }) {
  const { locale } = useLocale()
  const c = activityCopy[locale]
  const r = data.record
  const canEdit = canEditActivity(data.identity)
  const canAllocate = canAllocateActivity(data.identity, r)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const areaTargetSum = r.allocations.reduce((sum, a) => sum + a.target, 0)
  const branchTargetSum = r.allocations.reduce((sum, a) => sum + (a.branchAllocations ?? []).reduce((s, b) => s + b.target, 0), 0)

  const branchName = (branchId: string) => data.branches.find(b => b.id === branchId)?.name ?? branchId
  const areaName = (areaId: string) => data.areas.find(a => a.id === areaId)?.name ?? areaId

  return <>
    <section className="application-card">
      <div className="directory-toolbar activity-detail-toolbar">
        <div className="directory-toolbar-heading">
          <div className="project-heading">
            <h2>{r.title}</h2>
            <span className="facility-status" data-state={r.state}><span aria-hidden="true" />{c[r.state]}</span>
          </div>
          <p className="field-hint">{r.code}</p>
        </div>
        {(canEdit || canAllocate) && (
          <div className="activity-detail-actions">
            {canAllocate && (
              <a className={canEdit ? 'secondary action-link' : 'primary action-link directory-create'} href={`/activities/${encodeURIComponent(r.id)}/allocate`}>
                {c.allocateWork}
              </a>
            )}
            {canEdit && (
              <a className="primary action-link directory-create" href={`/activities/${encodeURIComponent(r.id)}/edit`}>
                {c.editActivity}
              </a>
            )}
          </div>
        )}
      </div>

      <dl className="review-facts">
        <div>
          <dt>{c.project}</dt>
          <dd>
            {r.projectId ? (
              canReadProjectRecord(data.identity, r.projectId)
                ? <a className="text-link" href={`/projects/${encodeURIComponent(r.projectId)}`}>{r.projectName}</a>
                : r.projectName
            ) : c.standalone}
          </dd>
        </div>
        <div><dt>{c.dates}</dt><dd>{projectDate(r.startDate, locale)} – {projectDate(r.endDate, locale)}</dd></div>
        <div><dt>{c.locationRequirement}</dt><dd>{r.locationRequirement}</dd></div>
        <div><dt>{c.skills}</dt><dd>{r.skills || c.noSkills}</dd></div>
        <div className="project-description"><dt>{c.purpose}</dt><dd>{r.purpose}</dd></div>
      </dl>

      <div className="project-metrics activity-metrics">
        <div><span>{c.allocatedSummary}</span><strong>{number(areaTargetSum)} / {number(r.expectedParticipants)}</strong></div>
        <div><span>{c.branchAllocatedSummary}</span><strong>{number(branchTargetSum)}</strong></div>
        <div><span>{c.activeAssignmentsCount}</span><strong>{number(data.impact.activeAssignments)}</strong></div>
        <div><span>{c.verifiedCount} / {c.submittedCount}</span><strong>{number(data.impact.verifiedAttendance)} / {number(data.impact.submittedAttendance)}</strong></div>
      </div>
    </section>

    <section className="application-card project-sections">
      <Accordion id="activity-allocations" label={c.allocations} initialOpen scrollable>
        <ul className="project-records">
          {r.allocations.map(a => (
            <li key={a.id}>
              <div className="activity-alloc-detail-head">
                <div>
                  <h3>
                    {canReadAreas(data.identity)
                      ? <a className="text-link" href={`/areas/${encodeURIComponent(a.areaId)}`}>{a.areaName}</a>
                      : a.areaName}
                  </h3>
                  <p>{c.dueDate}: {projectDate(a.dueDate, locale)} · {c.assignedOfTarget}: {number(a.assigned)} / {number(a.target)}</p>
                </div>
                <div className="activity-badges">
                  <span className="facility-status" data-state={a.state}><span aria-hidden="true" />{c[allocationBadgeKey[a.state]]}</span>
                  {a.needsBranchAllocation && <span className="activity-followup-pill">{c.needsBranchBadge}</span>}
                </div>
              </div>
              {a.branchAllocations && a.branchAllocations.length > 0 ? (
                <ul className="activity-allocations-list">
                  {a.branchAllocations.map(b => (
                    <li key={b.id}>
                      <div>
                        <strong>{b.branchName}</strong>
                        <p className="field-hint">{c.branchDueDate}: {projectDate(b.dueDate, locale)}</p>
                      </div>
                      <span className="facility-status" data-state={b.state}><span aria-hidden="true" />{c[allocationBadgeKey[b.state]]}</span>
                      <p>{c.assignedOfTarget}: <strong>{number(b.assigned)} / {number(b.target)}</strong></p>
                      <p>{c.submittedCount}: {number(b.attendanceCount)}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="field-hint">{c.unassignedBranch}</p>
              )}
            </li>
          ))}
        </ul>
      </Accordion>

      <Accordion id="activity-people" label={c.peopleSection} scrollable>
        <ul className="project-records">
          {data.people.map(p => (
            <li key={`${p.id}-${p.allocationId}`}>
              <h3>{p.name}</h3>
              <span className="workspace-badge">{c[p.state]}</span>
              <p>{p.branchName ?? '—'}</p>
              <p>{c.supervisor}: {p.supervisorName ?? c.noSupervisor}</p>
            </li>
          ))}
        </ul>
        {!data.people.length && <p>{c.noPeople}</p>}
      </Accordion>

      <Accordion id="activity-attendance" label={c.attendanceSection} scrollable>
        <p className="field-hint">{c.attendanceNote}</p>
        <dl className="review-facts">
          <div><dt>{c.submittedCount}</dt><dd>{number(data.impact.submittedAttendance)}</dd></div>
          <div><dt>{c.verifiedCount}</dt><dd>{number(data.impact.verifiedAttendance)}</dd></div>
          <div><dt>{c.pendingCount}</dt><dd>{number(data.impact.pendingAttendance)}</dd></div>
          <div><dt>{c.rejectedCount}</dt><dd>{number(data.impact.rejectedAttendance)}</dd></div>
        </dl>
        <ul className="project-records">
          {data.attendance.map(item => (
            <li key={item.id}>
              <h3>{item.volunteerName}</h3>
              <p>{projectDate(item.date, locale)}</p>
              <p>{c[item.attendance]} · {c[item.verification]}</p>
              <p>{item.evidence ? c.evidenceYes : c.evidenceNo}</p>
            </li>
          ))}
        </ul>
        {!data.attendance.length && <p>{c.noAttendance}</p>}
      </Accordion>

      <Accordion id="activity-history" label={c.historySection} scrollable>
        <ol className="review-history">
          {[...r.history].reverse().map(h => (
            <li key={h.id}>
              <h3>{c[auditLabel[h.action]]}</h3>
              <p>{h.actor} · <time dateTime={h.at}>{projectDate(h.at, locale)}</time></p>
              <p>{h.reason}</p>
              {h.before && h.after && (
                <Accordion id={`activity-audit-${h.id}`} label={c.changes}>
                  <h4>{c.before}</h4>
                  <p><strong>{c.status}:</strong> {c[h.before.state]}</p>
                  <p>{h.before.title} ({h.before.code}) · {projectDate(h.before.startDate, locale)} – {projectDate(h.before.endDate, locale)}</p>
                  <p>{c.allocations}: {h.before.allocations.map(a => `${areaName(a.areaId)} (${number(a.target)})`).join(' · ')}</p>
                  <h4>{c.after}</h4>
                  <p><strong>{c.status}:</strong> {c[h.after.state]}</p>
                  <p>{h.after.title} ({h.after.code}) · {projectDate(h.after.startDate, locale)} – {projectDate(h.after.endDate, locale)}</p>
                  <p>{c.allocations}: {h.after.allocations.map(a => `${areaName(a.areaId)} (${number(a.target)})`).join(' · ')}</p>
                </Accordion>
              )}
              {h.action === 'ALLOCATE' && h.branchBefore && h.branchAfter && (
                <Accordion id={`activity-alloc-audit-${h.id}`} label={c.changes}>
                  <h4>{c.beforeAllocation}</h4>
                  <p>{h.branchBefore.length ? h.branchBefore.map(b => `${branchName(b.branchId)} (${number(b.target)}, ${projectDate(b.dueDate, locale)})`).join(' · ') : c.unassignedBranch}</p>
                  <h4>{c.afterAllocation}</h4>
                  <p>{h.branchAfter.length ? h.branchAfter.map(b => `${branchName(b.branchId)} (${number(b.target)}, ${projectDate(b.dueDate, locale)})`).join(' · ') : c.unassignedBranch}</p>
                </Accordion>
              )}
            </li>
          ))}
        </ol>
        {!r.history.length && <p>{c.noHistory}</p>}
      </Accordion>
    </section>
  </>
}
