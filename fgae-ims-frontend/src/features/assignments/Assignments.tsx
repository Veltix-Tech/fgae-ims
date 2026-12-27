import { useCallback, useEffect, useRef, useState } from 'react'
import { assignmentService } from '@assignments-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  UsersThreeIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { DirectoryToolbar } from '../../components/DirectoryToolbar'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { AreaError } from '../../services/contracts/areas'
import { canReadActivities } from '../../services/contracts/activities'
import { canReadProjectRecord } from '../../services/contracts/projects'
import {
  assignmentStates,
  canManageAssignment,
  canReadAssignments,
  canScheduleAssignments,
  type AssignmentDetail,
  type AssignmentRecord,
  type AssignmentSnapshot,
} from '../../services/contracts/assignments'
import { canReadAttendance } from '../../services/contracts/attendance'
import { AssignmentDetails } from './AssignmentDetails'
import { AssignmentEdit } from './AssignmentEdit'
import { AssignmentEditor } from './AssignmentEditor'
import { AssignmentHistoryList } from './AssignmentShared'
import { assignmentCopy } from './copy'

export function Assignments({ id, mode = 'list' }: { id?: string; mode?: 'list' | 'create' | 'detail' | 'edit' }) {
  const { locale, t } = useLocale()
  const c = assignmentCopy[locale]
  const create = mode === 'create'
  const editing = mode === 'edit'
  const viewingDetail = mode === 'detail'
  const loader = useCallback(async (signal: AbortSignal): Promise<AssignmentSnapshot | AssignmentDetail> => {
    if (create) {
      const s = await assignmentService.load(signal)
      if (!canScheduleAssignments(s.identity)) throw new AreaError('FORBIDDEN')
      return s
    }
    if (id && editing) {
      const detail = await assignmentService.detail(id, signal)
      if (!canManageAssignment(detail.identity, detail.record.branchId)) throw new AreaError('FORBIDDEN')
      const impact = await assignmentService.impact(id, signal)
      if (impact.version !== detail.record.version) throw new AreaError('CONFLICT')
      return { ...detail, impact }
    }
    if (id && viewingDetail) {
      return assignmentService.detail(id, signal)
    }
    return assignmentService.load(signal)
  }, [id, create, editing, viewingDetail])
  const { data, busy, error, load } = useOrganizationSession<AssignmentSnapshot | AssignmentDetail>(loader, canReadAssignments)

  const backHref = editing && id ? `/assignments/${encodeURIComponent(id)}` : '/assignments'
  const backText = editing && id ? c.backAssignment : c.back
  const headingText = create
    ? c.createHeading
    : editing
      ? c.editHeading
      : viewingDetail
        ? c.detailHeading
        : c.title

  const subtitle = (() => {
    if (create) return c.createIntro
    if (editing) return c.editIntro
    if (viewingDetail) return c.detailIntro
    if (!data || !('variant' in data)) return c.introBranch
    switch (data.variant) {
      case 'global': return c.introGlobal
      case 'branch': return c.introBranch
      case 'area': return c.introArea
      case 'volunteer_manager': return c.introVolunteerManager
      case 'project': return c.introProject
      case 'supervisor': return c.introSupervisor
      case 'volunteer': return c.introVolunteer
    }
  })()

  return (
    <section className="workspace-page areas-page review-page projects-page activities-page assignments-page motion-enter" aria-labelledby="assignments-heading">
      {mode !== 'list' && <a className="text-link" href={backHref}>{backText}</a>}
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.title}</p>
          <h1 id="assignments-heading">{headingText}</h1>
          <p className="form-subtitle">{subtitle}</p>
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
        create ? <AssignmentEditor snapshot={data as AssignmentSnapshot} reload={load} />
          : editing ? <AssignmentEdit key={`${(data as AssignmentDetail).record.id}:${(data as AssignmentDetail).record.version}`} detail={data as AssignmentDetail} reload={load} />
            : viewingDetail ? <AssignmentDetails detail={data as AssignmentDetail} />
              : <Directory data={data as AssignmentSnapshot} reload={load} />
      )}
    </section>
  )
}

function AssignmentRow({ record: r, identity }: { record: AssignmentRecord; identity: AssignmentSnapshot['identity'] }) {
  const { locale } = useLocale()
  const c = assignmentCopy[locale]
  const [open, setOpen] = useState(false)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const panelId = `assignment-detail-${r.id}-panel`

  const canManage = canManageAssignment(identity, r.branchId) && r.state === 'ACTIVE'
  const canAtt = canReadAttendance(identity)

  return (
    <li>
      <div className="activity-row-summary assignment-row-summary">
        <div className="area-identity">
          <span className="area-symbol"><UsersThreeIcon size={21} aria-hidden="true" /></span>
          <div>
            <h3>
              <a
                className="activity-title-link"
                href={`/assignments/${encodeURIComponent(r.id)}`}
                aria-label={`${r.volunteerName} — ${r.activityTitle}`}
              >
                {r.volunteerName}
              </a>
            </h3>
            <span className="facility-code">{r.activityCode}</span>
          </div>
        </div>
        <div className="assignment-work-cell">
          <p className="assignment-activity-name">
            {canReadActivities(identity) ? (
              <a className="activity-title-link" href={`/activities/${encodeURIComponent(r.activityId)}`}>{r.activityTitle}</a>
            ) : r.activityTitle}
          </p>
          <p className="field-hint">{r.branchName}{r.facilityName ? ` · ${r.facilityName}` : ''}</p>
        </div>
        <p className="activity-dates-cell">
          <span className="area-mobile-label">{c.datesCol}: </span>
          {projectDate(r.startDate, locale)} – {projectDate(r.endDate, locale)}
        </p>
        <div className="activity-badges">
          <span className="facility-status" data-state={r.state}><span aria-hidden="true" />{c[r.state]}</span>
          {r.needsSupervisor && <span className="activity-followup-pill">{c.needsSupervisorBadge}</span>}
        </div>
        <p className="activity-places-cell">
          <span className="area-mobile-label">{c.attendanceCol}: </span>
          {number(r.verifiedAttendance)} / {number(r.submittedAttendance)}
        </p>
        <div className="activity-toggle-cell">
          <Button
            className="secondary activity-detail-toggle"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${c.detailsToggle}: ${r.volunteerName} · ${r.activityTitle}`}
            onClick={() => setOpen(o => !o)}
          >
            <span>{c.detailsToggle} ({number(r.history.length)})</span>
            <CaretDownIcon size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div id={panelId} className="accordion-panel" data-open={open} aria-hidden={!open} inert={!open}>
        <div className="accordion-content">
          <div className="activity-detail-drawer" role="region" aria-label={c.detailsRegion}>
            <div className="activity-detail-actions">
              <a
                className="secondary action-link"
                href={`/assignments/${encodeURIComponent(r.id)}`}
                aria-label={`${c.viewDetailsLink}: ${r.volunteerName} · ${r.activityTitle}`}
              >
                {c.viewDetailsLink}
              </a>
              {canAtt && (
                <a
                  className="secondary action-link"
                  href={`/attendance?assignment=${encodeURIComponent(r.id)}`}
                  aria-label={`${c.viewAttendanceLink}: ${r.volunteerName} · ${r.activityTitle}`}
                >
                  {c.viewAttendanceLink}
                </a>
              )}
              {canManage && (
                <a
                  className="primary action-link"
                  href={`/assignments/${encodeURIComponent(r.id)}/edit`}
                  aria-label={`${c.editAction}: ${r.volunteerName} · ${r.activityTitle}`}
                >
                  {c.editAction}
                </a>
              )}
            </div>
            <dl className="review-facts">
              <div><dt>{c.supervisorLabel}</dt><dd>{r.supervisorName ?? c.noSupervisor}</dd></div>
              <div><dt>{c.branchLabel}</dt><dd>{r.branchName}</dd></div>
              <div><dt>{c.facilityLabel}</dt><dd>{r.facilityName ?? c.branchLocationDefault}</dd></div>
              <div>
                <dt>{c.projectLabel}</dt>
                <dd>
                  {r.projectId ? (
                    canReadProjectRecord(identity, r.projectId)
                      ? <a className="text-link" href={`/projects/${encodeURIComponent(r.projectId)}`}>{r.projectName}</a>
                      : r.projectName
                  ) : c.standaloneProject}
                </dd>
              </div>
              <div><dt>{c.submittedAttendanceLabel}</dt><dd>{number(r.submittedAttendance)}</dd></div>
              <div><dt>{c.verifiedAttendanceLabel}</dt><dd>{number(r.verifiedAttendance)}</dd></div>
              <div><dt>{c.pendingAttendanceLabel}</dt><dd>{number(r.pendingAttendance)}</dd></div>
              <div><dt>{c.rejectedAttendanceLabel}</dt><dd>{number(r.rejectedAttendance)}</dd></div>
              <div><dt>{c.conflictDecisionLabel}</dt><dd>{r.conflictAcknowledged ? c.conflictRecorded : c.noOverlapRecorded}</dd></div>
            </dl>

            <h4 className="activity-allocations-heading">{c.historyHeading}</h4>
            <AssignmentHistoryList history={r.history} showDiffs={false} />
          </div>
        </div>
      </div>
    </li>
  )
}

function Directory({ data, reload }: { data: AssignmentSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = assignmentCopy[locale]
  const params = new URLSearchParams(location.search)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [state, setState] = useState(() => assignmentStates.some(s => s === params.get('state')) ? params.get('state')! : '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [supervision, setSupervision] = useState(() => params.get('supervision') === 'needs-supervisor' ? 'needs-supervisor' : '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!state) + Number(!!branch) + Number(!!supervision)
  const clear = () => { setQ(''); setState(''); setBranch(''); setSupervision(''); setPage(1) }

  const filtered = data.records.filter(r => {
    if (state && r.state !== state) return false
    if (branch && r.branchId !== branch) return false
    if (supervision === 'needs-supervisor' && !r.needsSupervisor) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    const haystack = `${r.volunteerName} ${r.activityTitle} ${r.activityCode} ${r.branchName} ${r.facilityName ?? ''} ${r.supervisorName ?? ''} ${r.projectName ?? ''}`.toLocaleLowerCase()
    return haystack.includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const key of ['q', 'state', 'branch', 'supervision', 'page']) url.searchParams.delete(key)
    for (const [key, value] of [
      ['q', q],
      ['state', state],
      ['branch', branch],
      ['supervision', supervision],
      ['page', current > 1 ? String(current) : ''],
    ]) if (value) url.searchParams.set(key!, value)
    history.replaceState(null, '', url)
  }, [q, state, branch, supervision, current])

  const activeCount = data.records.filter(r => r.state === 'ACTIVE').length
  const needsSupervisorCount = data.records.filter(r => r.needsSupervisor).length
  const verifiedSum = data.records.reduce((s, r) => s + r.verifiedAttendance, 0)
  const submittedSum = data.records.reduce((s, r) => s + r.submittedAttendance, 0)
  const endedSum = data.records.filter(r => r.state === 'COMPLETED' || r.state === 'TERMINATED').length

  return (
    <section className="application-card area-directory">
      <DirectoryToolbar href={canScheduleAssignments(data.identity) ? '/assignments/new' : undefined} label={c.create}>
        <h2>{c.title}</h2>
      </DirectoryToolbar>

      <dl className="review-facts activity-metrics">
        <div><dt>{c.ACTIVE}</dt><dd>{number(activeCount)}</dd></div>
        <div><dt>{c.needsSupervisorOnly}</dt><dd>{number(needsSupervisorCount)}</dd></div>
        <div><dt>{c.attendanceCol}</dt><dd>{number(verifiedSum)} / {number(submittedSum)}</dd></div>
        <div><dt>{c.COMPLETED} · {c.TERMINATED}</dt><dd>{number(endedSum)}</dd></div>
      </dl>

      <div className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="assignment-search">{c.search}</label>
          <input id="assignment-search" type="search" maxLength={120} placeholder={c.search} value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
        </div>
        <Button id="assignment-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="assignment-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="assignment-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}><ArrowClockwiseIcon size={19} aria-hidden="true" /></Button>
      </div>

      <div id="assignment-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="assignment-state"
              label={c.stateFilter}
              value={state}
              options={[{ value: '', label: c.allStates }, ...assignmentStates.map(value => ({ value, label: c[value] }))]}
              onChange={v => { setState(v); setPage(1) }}
            />
            {data.branches.length > 1 && (
              <AccordionSelect
                id="assignment-branch"
                label={c.branchFilter}
                value={branch}
                options={[{ value: '', label: c.allBranches }, ...data.branches.map(b => ({ value: b.id, label: b.name }))]}
                onChange={v => { setBranch(v); setPage(1) }}
              />
            )}
            <AccordionSelect
              id="assignment-supervision"
              label={c.supervisorGapFilter}
              value={supervision}
              options={[{ value: '', label: c.allSupervision }, { value: 'needs-supervisor', label: c.needsSupervisorOnly }]}
              onChange={v => { setSupervision(v); setPage(1) }}
            />
          </div>
        </div>
      </div>

      {filterCount > 0 && (
        <div className="facility-filter-chips">
          {state && (
            <Button className="facility-filter-chip" onClick={() => { setState(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.stateFilter}`}>
              <span>{c[state as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {branch && (
            <Button className="facility-filter-chip" onClick={() => { setBranch(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.branchFilter}`}>
              <span>{data.branches.find(b => b.id === branch)?.name ?? branch}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {supervision && (
            <Button className="facility-filter-chip" onClick={() => { setSupervision(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.supervisorGapFilter}`}>
              <span>{c.needsSupervisorOnly}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="area-result-heading facility-result-heading">
        <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
        <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
        {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
      </div>

      <div className="area-columns facility-columns activity-columns assignment-columns" aria-hidden="true">
        <span>{c.volunteerCol}</span><span>{c.workCol}</span><span>{c.datesCol}</span><span>{c.statusCol}</span><span>{c.attendanceCol}</span><span></span>
      </div>

      <AnimatedResults changeKey={JSON.stringify([q, state, branch, supervision, current])}>
        <ul className="area-list activity-list">
          {filtered.slice((current - 1) * 8, current * 8).map(r => (
            <AssignmentRow key={r.id} record={r} identity={data.identity} />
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
  )
}
