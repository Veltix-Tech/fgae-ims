import { useCallback, useState } from 'react'
import { attendanceService } from '@attendance-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  ClipboardTextIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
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
import { canReadActivities } from '../../services/contracts/activities'
import { canReadAssignments } from '../../services/contracts/assignments'
import {
  attendanceStatuses,
  canEditAttendanceRecord,
  canReadAttendance,
  canSubmitAttendance,
  verificationStatuses,
  type AttendanceDetail,
  type AttendanceRecord,
  type AttendanceSnapshot,
  type AttendanceSubmissionContext,
} from '../../services/contracts/attendance'
import { AttendanceCreate } from './AttendanceCreate'
import { AttendanceDetails } from './AttendanceDetails'
import { AttendanceEdit } from './AttendanceEdit'
import { AttendanceHistoryList, AttendanceInlineReviewForm, useAttendanceReview } from './AttendanceShared'
import { attendanceCopy } from './copy'
import { useEffect, useRef } from 'react'

export function Attendance({ id, mode = 'list' }: { id?: string; mode?: 'list' | 'create' | 'detail' | 'edit' }) {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const create = mode === 'create'
  const editing = mode === 'edit' && !!id
  const viewingDetail = mode === 'detail' && !!id

  const loader = useCallback((signal: AbortSignal) => {
    if (create) return attendanceService.submissionContext(signal)
    if (id && (editing || viewingDetail)) return attendanceService.detail(id, signal)
    return attendanceService.load(signal)
  }, [create, editing, id, viewingDetail])

  const gate = create ? canSubmitAttendance : canReadAttendance
  const { data, busy, error, load } = useOrganizationSession<AttendanceSnapshot | AttendanceSubmissionContext | AttendanceDetail>(loader, gate)
  const [overrideSnapshot, setOverrideSnapshot] = useState<AttendanceSnapshot | null>(null)
  const [overrideDetail, setOverrideDetail] = useState<AttendanceDetail | null>(null)

  const snapshot = data && 'records' in data
    ? (overrideSnapshot && overrideSnapshot.ownerId === data.ownerId && overrideSnapshot.generatedAt >= data.generatedAt ? overrideSnapshot : data)
    : null
  const detail = data && 'record' in data
    ? (overrideDetail && overrideDetail.record.id === data.record.id && overrideDetail.record.version >= data.record.version ? overrideDetail : data)
    : null

  const reload = useCallback(async () => {
    setOverrideSnapshot(null)
    setOverrideDetail(null)
    await load()
  }, [load])

  const backHref = editing && id ? `/attendance/${encodeURIComponent(id)}` : '/attendance'
  const backText = editing && id ? c.backRecord : c.backAttendance
  const headingText = create
    ? c.createHeading
    : editing
      ? (detail?.record.verification === 'REJECTED' ? c.resubmitHeading : c.editHeading)
      : viewingDetail
        ? c.detailHeading
        : c.title

  const subtitle = (() => {
    if (create) return c.createIntro
    if (editing) return c.editIntro
    if (viewingDetail) return c.detailIntro
    if (!snapshot) return c.introSupervisor
    switch (snapshot.variant) {
      case 'global': return c.introGlobal
      case 'supervisor': return c.introSupervisor
      case 'volunteer': return c.introVolunteer
      case 'branch': return c.introBranch
      case 'area': return c.introArea
      case 'volunteer_manager': return c.introVolunteerManager
      case 'project': return c.introProject
    }
  })()

  return (
    <section className="workspace-page areas-page review-page projects-page activities-page assignments-page attendance-page motion-enter" aria-labelledby="attendance-heading">
      {mode !== 'list' && <a className="text-link" href={backHref}>{backText}</a>}
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.title}</p>
          <h1 id="attendance-heading">{headingText}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>
      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? <SessionNotice /> : error && (
        <div className="feedback error" role="alert">
          <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
          <Button className="secondary" onClick={() => void reload()}>{t('appRetry')}</Button>
        </div>
      )}
      {!error && data && (
        create ? <AttendanceCreate context={data as AttendanceSubmissionContext} reload={reload} />
          : editing && detail ? <AttendanceEdit key={`${detail.record.id}:${detail.record.version}`} detail={detail} reload={reload} />
            : viewingDetail && detail ? <AttendanceDetails detail={detail} onUpdated={setOverrideDetail} reload={reload} />
              : snapshot ? <Directory data={snapshot} setData={setOverrideSnapshot} reload={reload} /> : null
      )}
    </section>
  )
}

function AttendanceRow({
  record: r,
  identity,
  onUpdated,
  reload,
}: {
  record: AttendanceRecord
  identity: AttendanceSnapshot['identity']
  onUpdated: (snapshot: AttendanceSnapshot) => void
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const [detailsOpen, setDetailsOpen] = useState(false)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const detailsPanelId = `attendance-detail-${r.id}-panel`
  const canEdit = canEditAttendanceRecord(identity, r)

  const review = useAttendanceReview({
    record: r,
    identity,
    onVerified: ({ snapshot }) => onUpdated(snapshot),
  })
  const errorMessage = review.reviewErrorMessage(locale, t)

  return (
    <li>
      <div className="activity-row-summary attendance-row-summary">
        <div className="area-identity">
          <span className="area-symbol"><ClipboardTextIcon size={21} aria-hidden="true" /></span>
          <div>
            <h3>{r.volunteerName}</h3>
            <span className="facility-code">{r.activityCode}</span>
          </div>
        </div>
        <div className="assignment-work-cell">
          <p className="assignment-activity-name">
            {canReadActivities(identity) ? (
              <a className="activity-title-link" href={`/activities/${encodeURIComponent(r.activityId)}`} aria-label={`${r.activityTitle} — ${r.volunteerName} (${projectDate(r.date, locale)})`}>
                {r.activityTitle}
              </a>
            ) : r.activityTitle}
          </p>
          <p className="field-hint">
            {r.branchName}{r.facilityName ? ` · ${r.facilityName}` : ''}
            {canReadAssignments(identity) && (
              <>
                {' · '}
                <a className="text-link" href={`/assignments/${encodeURIComponent(r.assignmentId)}`} aria-label={`${c.openAssignment}: ${r.volunteerName} · ${r.activityTitle} (${projectDate(r.date, locale)})`}>
                  {c.openAssignment}
                </a>
              </>
            )}
          </p>
        </div>
        <p className="activity-dates-cell">
          <span className="area-mobile-label">{c.dateCol}: </span>
          <a
            className="text-link"
            href={`/attendance/${encodeURIComponent(r.id)}`}
            aria-label={`${c.openRecord}: ${r.volunteerName} · ${r.activityTitle} (${projectDate(r.date, locale)})`}
          >
            {projectDate(r.date, locale)}
          </a>
          <span className="field-hint attendance-hours-line">
            {r.checkInTime && r.checkOutTime ? `${r.checkInTime} – ${r.checkOutTime}` : c.noTimes}
          </span>
        </p>
        <div className="attendance-record-cell">
          <p className="attendance-record-primary">
            <span className="area-mobile-label">{c.attendanceCol}: </span>
            {c[r.attendance]}
          </p>
          <p className="field-hint attendance-meta-line">
            {r.evidence ? c.evidenceBadge : c.noEvidenceBadge}
          </p>
        </div>
        <div className="attendance-status-cell">
          <span className="facility-status" data-state={r.verification}><span aria-hidden="true" />{c[r.verification]}</span>
        </div>
        <div className="attendance-actions-cell">
          {r.canReview && (
            <>
              <Button
                className="primary attendance-row-btn"
                disabled={review.saving}
                aria-label={`${c.approveAction}: ${r.volunteerName} · ${projectDate(r.date, locale)}`}
                onClick={() => review.handleDirectApprove(c.decisionSaved)}
              >
                {review.saving && !review.actionMode ? c.savingDecision : c.approveAction}
              </Button>
              <Button
                className="secondary attendance-row-btn"
                disabled={review.saving}
                aria-label={`${c.rejectAction}: ${r.volunteerName} · ${projectDate(r.date, locale)}`}
                aria-expanded={review.actionMode === 'REJECTED'}
                onClick={review.handleOpenReject}
              >
                {c.rejectAction}
              </Button>
            </>
          )}
          <Button
            className="secondary activity-detail-toggle"
            aria-expanded={detailsOpen}
            aria-controls={detailsPanelId}
            aria-label={`${c.detailsToggle}: ${r.volunteerName} · ${r.activityTitle} (${projectDate(r.date, locale)})`}
            onClick={() => setDetailsOpen(o => !o)}
          >
            <span>{c.detailsToggle} ({number(r.history.length)})</span>
            <CaretDownIcon size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>

      {review.notice && !review.actionMode && (
        <div className="feedback attendance-inline-feedback" role="status"><p>{review.notice}</p></div>
      )}

      {!review.actionMode && errorMessage && (
        <div id={`att-err-${r.id}`} className="feedback error attendance-inline-feedback" role="alert" tabIndex={-1}>
          <p>{errorMessage}</p>
          {review.err?.staleConflict && (
            <Button className="secondary" disabled={review.saving} onClick={() => void reload()}>
              {c.refresh}
            </Button>
          )}
        </div>
      )}

      <AttendanceInlineReviewForm record={r} identity={identity} review={review} reload={reload} />

      <div id={detailsPanelId} className="accordion-panel" data-open={detailsOpen} aria-hidden={!detailsOpen} inert={!detailsOpen}>
        <div className="accordion-content">
          <div className="activity-detail-drawer" role="region" aria-label={c.detailsRegion}>
            <div className="activity-detail-actions">
              <a
                className="secondary action-link"
                href={`/attendance/${encodeURIComponent(r.id)}`}
                aria-label={`${c.detailHeading}: ${r.volunteerName} · ${projectDate(r.date, locale)}`}
              >
                {c.openRecord}
              </a>
              {canEdit && (
                <a
                  className={r.verification === 'REJECTED' ? 'primary action-link' : 'secondary action-link'}
                  href={`/attendance/${encodeURIComponent(r.id)}/edit`}
                  aria-label={`${r.verification === 'REJECTED' ? c.resubmitAction : c.editRecordAction}: ${r.volunteerName} · ${projectDate(r.date, locale)}`}
                >
                  {r.verification === 'REJECTED' ? c.resubmitAction : r.verification === 'VERIFIED' ? c.correctApprovedAction : c.editRecordAction}
                </a>
              )}
            </div>

            <dl className="review-facts">
              <div><dt>{c.workDateLabel}</dt><dd>{projectDate(r.date, locale)}</dd></div>
              <div><dt>{c.timesLabel}</dt><dd>{r.checkInTime && r.checkOutTime ? `${r.checkInTime} – ${r.checkOutTime}` : c.noTimes}</dd></div>
              <div><dt>{c.attendanceFilter}</dt><dd>{c[r.attendance]}</dd></div>
              <div><dt>{c.verificationFilter}</dt><dd>{c[r.verification]}</dd></div>
              <div><dt>{c.branchLabel}</dt><dd>{r.branchName} · {r.facilityName ?? c.branchDefault}</dd></div>
              <div><dt>{c.supervisorLabel}</dt><dd>{r.assignmentSupervisorName ?? c.noSupervisor}</dd></div>
              {r.locationState !== 'NOT_REQUESTED' && (
                <div>
                  <dt>{c.locationLabel}</dt>
                  <dd>{r.locationNote ? r.locationNote : c[`loc${r.locationState}` as const]}</dd>
                </div>
              )}
              <div><dt>{c.evidenceLabel}</dt><dd>{r.evidence ? `${c.evidenceYes}${r.evidenceLabel ? `: ${r.evidenceLabel}` : ''}` : c.evidenceNo}</dd></div>
              <div>
                <dt>{c.reviewerLabel}</dt>
                <dd>
                  {r.reviewedByName ? `${r.reviewedByName}${r.reviewedAt ? ` · ${projectDate(r.reviewedAt, locale)}` : ''}${r.overrideByAdmin ? ` (${c.adminOverrideTag})` : ''}` : c.pendingReviewer}
                </dd>
              </div>
              {r.decisionReason && <div><dt>{c.decisionReasonLabel}</dt><dd>{r.decisionReason}</dd></div>}
              {r.notes && <div className="project-description"><dt>{c.notesLabel}</dt><dd>{r.notes}</dd></div>}
            </dl>

            <h4 className="activity-allocations-heading">{c.historyHeading}</h4>
            <AttendanceHistoryList history={r.history} />
          </div>
        </div>
      </div>
    </li>
  )
}

function Directory({
  data,
  setData,
  reload,
}: {
  data: AttendanceSnapshot
  setData: (next: AttendanceSnapshot) => void
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const params = new URLSearchParams(location.search)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [attState, setAttState] = useState(() => attendanceStatuses.some(s => s === params.get('attendance')) ? params.get('attendance')! : '')
  const [verState, setVerState] = useState(() => verificationStatuses.some(s => s === params.get('verification')) ? params.get('verification')! : '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [assignmentId, setAssignmentId] = useState(() => params.get('assignment') ?? '')
  const [flag, setFlag] = useState(() =>
    ['reviewable', 'location-issue', 'historical'].includes(params.get('flag') ?? '') ? params.get('flag')! : '',
  )
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!attState) + Number(!!verState) + Number(!!branch) + Number(!!flag) + Number(!!assignmentId)
  const clear = () => {
    setQ('')
    setAttState('')
    setVerState('')
    setBranch('')
    setAssignmentId('')
    setFlag('')
    setPage(1)
  }

  const filtered = data.records.filter(r => {
    if (attState && r.attendance !== attState) return false
    if (verState && r.verification !== verState) return false
    if (branch && r.branchId !== branch) return false
    if (assignmentId && r.assignmentId !== assignmentId) return false
    if (flag === 'reviewable' && !r.canReview) return false
    if (flag === 'location-issue' && (r.locationState === 'CAPTURED' || r.locationState === 'NOT_REQUESTED')) return false
    if (flag === 'historical' && !r.historicalSupervisorIds.includes(data.identity.id) && r.reviewedById !== data.identity.id) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    const haystack = `${r.volunteerName} ${r.activityTitle} ${r.activityCode} ${r.branchName} ${r.facilityName ?? ''} ${r.assignmentSupervisorName ?? ''} ${r.reviewedByName ?? ''} ${r.assignmentId}`.toLocaleLowerCase()
    return haystack.includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const key of ['q', 'attendance', 'verification', 'branch', 'assignment', 'flag', 'page']) url.searchParams.delete(key)
    for (const [key, value] of [
      ['q', q],
      ['attendance', attState],
      ['verification', verState],
      ['branch', branch],
      ['assignment', assignmentId],
      ['flag', flag],
      ['page', current > 1 ? String(current) : ''],
    ]) if (value) url.searchParams.set(key!, value)
    history.replaceState(null, '', url)
  }, [q, attState, verState, branch, assignmentId, flag, current])

  const submittedTotal = data.records.length
  const verifiedTotal = data.records.filter(r => r.verification === 'VERIFIED').length
  const pendingTotal = data.records.filter(r => r.verification === 'PENDING').length
  const rejectedTotal = data.records.filter(r => r.verification === 'REJECTED').length
  const approvalRate = submittedTotal > 0 ? Math.round((verifiedTotal / submittedTotal) * 100) : 0

  return (
    <section className="application-card area-directory">
      <DirectoryToolbar>
        <h2>{c.title}</h2>
        {canSubmitAttendance(data.identity) && (
          <a className="primary action-link directory-create" href="/attendance/new">{c.createAction}</a>
        )}
      </DirectoryToolbar>

      <dl className="review-facts activity-metrics">
        <div><dt>{c.submittedMetric}</dt><dd>{number(submittedTotal)}</dd></div>
        <div><dt>{c.verifiedMetric}</dt><dd>{number(verifiedTotal)} ({number(approvalRate)}%)</dd></div>
        <div><dt>{c.pendingMetric}</dt><dd>{number(pendingTotal)}</dd></div>
        <div><dt>{c.rejectedMetric}</dt><dd>{number(rejectedTotal)}</dd></div>
      </dl>

      <search className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="attendance-search">{c.search}</label>
          <input
            id="attendance-search"
            type="search"
            maxLength={120}
            placeholder={c.search}
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
          />
        </div>
        <Button id="attendance-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="attendance-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="attendance-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
          <ArrowClockwiseIcon size={19} aria-hidden="true" />
        </Button>
      </search>

      <div id="attendance-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="attendance-status-filter"
              label={c.attendanceFilter}
              value={attState}
              options={[{ value: '', label: c.allAttendance }, ...attendanceStatuses.map(v => ({ value: v, label: c[v] }))]}
              onChange={v => { setAttState(v); setPage(1) }}
            />
            <AccordionSelect
              id="attendance-verification-filter"
              label={c.verificationFilter}
              value={verState}
              options={[{ value: '', label: c.allVerification }, ...verificationStatuses.map(v => ({ value: v, label: c[v] }))]}
              onChange={v => { setVerState(v); setPage(1) }}
            />
            {data.branches.length > 1 && (
              <AccordionSelect
                id="attendance-branch-filter"
                label={c.branchFilter}
                value={branch}
                options={[{ value: '', label: c.allBranches }, ...data.branches.map(b => ({ value: b.id, label: b.name }))]}
                onChange={v => { setBranch(v); setPage(1) }}
              />
            )}
            <AccordionSelect
              id="attendance-flag-filter"
              label={c.flagFilter}
              value={flag}
              options={[
                { value: '', label: c.allFlags },
                { value: 'reviewable', label: c.flagReviewable },
                { value: 'location-issue', label: c.flagLocationIssue },
                { value: 'historical', label: c.flagHistorical },
              ]}
              onChange={v => { setFlag(v); setPage(1) }}
            />
          </div>
        </div>
      </div>

      {filterCount > 0 && (
        <div className="facility-filter-chips">
          {attState && (
            <Button className="facility-filter-chip" onClick={() => { setAttState(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.attendanceFilter}`}>
              <span>{c[attState as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {verState && (
            <Button className="facility-filter-chip" onClick={() => { setVerState(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.verificationFilter}`}>
              <span>{c[verState as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {branch && (
            <Button className="facility-filter-chip" onClick={() => { setBranch(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.branchFilter}`}>
              <span>{data.branches.find(b => b.id === branch)?.name ?? branch}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {flag && (
            <Button className="facility-filter-chip" onClick={() => { setFlag(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.flagFilter}`}>
              <span>{flag === 'reviewable' ? c.flagReviewable : flag === 'location-issue' ? c.flagLocationIssue : c.flagHistorical}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {assignmentId && (
            <Button className="facility-filter-chip" onClick={() => { setAssignmentId(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.assignmentFilterLabel}`}>
              <span>{c.assignmentFilterLabel}: {assignmentId}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="area-result-heading facility-result-heading">
        <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
        <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
        {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
      </div>

      <div className="area-columns facility-columns activity-columns attendance-columns" aria-hidden="true">
        <span>{c.volunteerCol}</span><span>{c.workCol}</span><span>{c.dateCol}</span><span>{c.attendanceCol}</span><span>{c.statusCol}</span><span>{c.actionsCol}</span>
      </div>

      <AnimatedResults changeKey={JSON.stringify([q, attState, verState, branch, assignmentId, flag, current])}>
        <ul className="area-list activity-list">
          {filtered.slice((current - 1) * 8, current * 8).map(r => (
            <AttendanceRow key={r.id} record={r} identity={data.identity} onUpdated={setData} reload={reload} />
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
