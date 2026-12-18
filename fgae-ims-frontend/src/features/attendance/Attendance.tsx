import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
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
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { canReadActivities } from '../../services/contracts/activities'
import { canCreateArea } from '../../services/contracts/areas'
import { canReadAssignments } from '../../services/contracts/assignments'
import {
  attendanceStatuses,
  attendanceVerifyBlocked,
  canReadAttendance,
  verificationStatuses,
  verifyReasonRequired,
  type AttendanceRecord,
  type AttendanceSnapshot,
} from '../../services/contracts/attendance'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { attendanceCopy } from './copy'

const auditLabel = {
  SUBMIT: 'auditSUBMIT',
  VERIFY: 'auditVERIFY',
  REJECT: 'auditREJECT',
  RESUBMIT: 'auditRESUBMIT',
  CORRECT: 'auditCORRECT',
} as const

export function Attendance() {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const loader = useCallback((signal: AbortSignal) => attendanceService.load(signal), [])
  const { data, busy, error, load } = useOrganizationSession<AttendanceSnapshot>(loader, canReadAttendance)
  const [override, setOverride] = useState<AttendanceSnapshot | null>(null)
  const snapshot = data && override && override.ownerId === data.ownerId && override.generatedAt >= data.generatedAt ? override : data
  const reload = useCallback(async () => {
    setOverride(null)
    await load()
  }, [load])

  const subtitle = (() => {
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
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.title}</p>
          <h1 id="attendance-heading">{c.title}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>
      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? <SessionNotice /> : error && (
        <div className="feedback error" role="alert">
          <p>{t(error)}</p>
          <Button className="secondary" onClick={() => void reload()}>{t('appRetry')}</Button>
        </div>
      )}
      {!error && snapshot && <Directory data={snapshot} setData={setOverride} reload={reload} />}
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
  const [actionMode, setActionMode] = useState<'VERIFIED' | 'REJECTED' | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [err, setErr] = useState<{ key: TranslationKey | 'reason' | 'overrideReason' | 'stale' | 'notPending'; staleConflict: boolean } | null>(null)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const errRef = useRef<HTMLDivElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const detailsPanelId = `attendance-detail-${r.id}-panel`

  const needsOverrideReason = canCreateArea(identity) && r.assignmentSupervisorId !== identity.id

  async function executeDecision(decision: 'VERIFIED' | 'REJECTED', inputReason: string) {
    if (flight.current) return

    const blocked = attendanceVerifyBlocked({ decision, reason: inputReason }, r, identity)
    if (blocked === 'forbidden') {
      setErr({ key: 'mgrDeniedNote', staleConflict: false })
      requestAnimationFrame(() => errRef.current?.focus({ preventScroll: true }))
      return
    }
    if (blocked === 'notPending') {
      setActionMode(decision)
      setErr({ key: 'notPending', staleConflict: true })
      requestAnimationFrame(() => errRef.current?.focus({ preventScroll: true }))
      return
    }
    if (blocked === 'reasonRequired' || blocked === 'overrideReasonRequired') {
      setActionMode(decision)
      setErr({ key: blocked === 'overrideReasonRequired' ? 'overrideReason' : 'reason', staleConflict: false })
      requestAnimationFrame(() => reasonRef.current?.focus({ preventScroll: true }))
      return
    }

    const body = { id: r.id, version: r.version, decision, reason: inputReason.trim() }
    const payload = JSON.stringify(body)
    if (operation.current?.payload !== payload) operation.current = { payload, key: crypto.randomUUID() }

    flight.current = true
    setSaving(true)
    setErr(null)
    setNotice(null)
    try {
      const result = await attendanceService.verify({ ...body, idempotencyKey: operation.current.key })
      onUpdated(result.snapshot)
      setActionMode(null)
      setReason('')
      setNotice(c.decisionSaved)
    } catch (failure) {
      const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
      if (code === 'CONFLICT') {
        setErr({ key: 'stale', staleConflict: true })
      } else {
        setErr({ key: organizationError(failure), staleConflict: false })
      }
      requestAnimationFrame(() => errRef.current?.focus({ preventScroll: true }))
    } finally {
      flight.current = false
      setSaving(false)
    }
  }

  function handleDirectApprove() {
    if (verifyReasonRequired('VERIFIED', r, identity)) {
      setActionMode('VERIFIED')
      setErr(null)
      setNotice(null)
      requestAnimationFrame(() => reasonRef.current?.focus({ preventScroll: true }))
      return
    }
    void executeDecision('VERIFIED', reason)
  }

  function handleOpenReject() {
    setActionMode('REJECTED')
    setErr(null)
    setNotice(null)
    requestAnimationFrame(() => reasonRef.current?.focus({ preventScroll: true }))
  }

  function submitInlineForm(e: FormEvent) {
    e.preventDefault()
    if (!actionMode) return
    void executeDecision(actionMode, reason)
  }

  const errorMessage = err
    ? err.key === 'reason' ? c.reasonRequiredError
      : err.key === 'overrideReason' ? c.overrideReasonError
        : err.key === 'stale' || err.key === 'notPending' ? c.staleConflictError
          : t(err.key)
    : null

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
          {projectDate(r.date, locale)}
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
                disabled={saving}
                aria-label={`${c.approveAction}: ${r.volunteerName} · ${projectDate(r.date, locale)}`}
                onClick={handleDirectApprove}
              >
                {saving && !actionMode ? c.savingDecision : c.approveAction}
              </Button>
              <Button
                className="secondary attendance-row-btn"
                disabled={saving}
                aria-label={`${c.rejectAction}: ${r.volunteerName} · ${projectDate(r.date, locale)}`}
                aria-expanded={actionMode === 'REJECTED'}
                onClick={handleOpenReject}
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

      {notice && !actionMode && (
        <div className="feedback attendance-inline-feedback" role="status"><p>{notice}</p></div>
      )}

      {!actionMode && errorMessage && (
        <div id={`att-err-${r.id}`} ref={errRef} className="feedback error attendance-inline-feedback" role="alert" tabIndex={-1}>
          <p>{errorMessage}</p>
          {err?.staleConflict && (
            <Button className="secondary" disabled={saving} onClick={() => void reload()}>
              {c.refresh}
            </Button>
          )}
        </div>
      )}

      {actionMode && r.canReview && (
        <form className="attendance-quick-review" onSubmit={submitInlineForm} noValidate aria-busy={saving}>
          <div className="attendance-quick-head">
            <h3>{actionMode === 'REJECTED' ? c.rejectHeading : c.approveHeading} — {r.volunteerName}</h3>
            {actionMode === 'VERIFIED' && needsOverrideReason && (
              <p id={`att-override-${r.id}`} className="field-hint">{c.overrideWarning}</p>
            )}
          </div>

          {errorMessage && (
            <div id={`att-err-${r.id}`} ref={errRef} className="feedback error" role="alert" tabIndex={-1}>
              <p>{errorMessage}</p>
              {err?.staleConflict && (
                <Button className="secondary" disabled={saving} onClick={() => void reload()}>
                  {c.refresh}
                </Button>
              )}
            </div>
          )}

          <div className="field">
            <label htmlFor={`att-reason-${r.id}`}>{c.reviewReasonLabel}</label>
            <p id={`att-reason-hint-${r.id}`} className="field-hint">
              {verifyReasonRequired(actionMode, r, identity) ? c.reviewReasonRequiredHint : c.reviewReasonOptionalHint}
            </p>
            <textarea
              id={`att-reason-${r.id}`}
              ref={reasonRef}
              rows={2}
              maxLength={500}
              required={verifyReasonRequired(actionMode, r, identity)}
              aria-invalid={err?.key === 'reason' || err?.key === 'overrideReason' ? true : undefined}
              aria-describedby={needsOverrideReason && actionMode === 'VERIFIED' ? `att-override-${r.id} att-reason-hint-${r.id}` : `att-reason-hint-${r.id}`}
              disabled={saving}
              value={reason}
              onChange={e => { setReason(e.target.value); setErr(null) }}
            />
          </div>

          <div className="review-actions">
            <Button
              className="secondary"
              disabled={saving}
              onClick={() => { setActionMode(null); setErr(null); setReason('') }}
            >
              {c.cancelAction}
            </Button>
            <Button type="submit" className="primary" disabled={saving}>
              {saving ? <><span className="spinner" aria-hidden="true" />{c.savingDecision}</> : actionMode === 'REJECTED' ? c.submitReject : c.submitApprove}
            </Button>
          </div>
        </form>
      )}

      <div id={detailsPanelId} className="accordion-panel" data-open={detailsOpen} aria-hidden={!detailsOpen} inert={!detailsOpen}>
        <div className="accordion-content">
          <div className="activity-detail-drawer" role="region" aria-label={c.detailsRegion}>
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
            {r.history.length ? (
              <ul className="project-history-list">
                {[...r.history].reverse().map(entry => (
                  <li key={entry.id}>
                    <div className="project-history-head">
                      <div>
                        <strong>{c[auditLabel[entry.action]]}</strong>
                        {' · '}
                        <span>{entry.actor}{entry.override ? ` (${c.adminOverrideTag})` : ''}</span>
                      </div>
                      <time dateTime={entry.at}>{projectDate(entry.at, locale)}</time>
                    </div>
                    {entry.reason && <p>{entry.reason}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="field-hint">{c.noHistory}</p>}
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
