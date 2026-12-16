import { useEffect, useRef, useState, type FormEvent } from 'react'
import { assignmentService } from '@assignments-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { canReadActivities } from '../../services/contracts/activities'
import {
  assignmentScheduleBlocked,
  detectAssignmentConflicts,
  validateAssignmentInput,
  type AssignmentBlockCode,
  type AssignmentInput,
  type AssignmentRecord,
  type AssignmentSnapshot,
} from '../../services/contracts/assignments'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { assignmentCopy } from './copy'

type FormError = TranslationKey | 'invalidForm' | 'impactBlocked' | 'duplicateBlocked' | AssignmentBlockCode

export function AssignmentEditor({ snapshot, reload }: { snapshot: AssignmentSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = assignmentCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const [allocationId, setAllocationId] = useState('')
  const currentWork = snapshot.workOptions.find(w => w.allocationId === allocationId)

  const branchVolunteers = currentWork
    ? snapshot.volunteers.filter(v => v.branchId === currentWork.branchId && v.state === 'ACTIVE')
    : []
  const branchSupervisors = currentWork
    ? snapshot.supervisors.filter(s => s.branchIds.includes(currentWork.branchId))
    : []
  const branchFacilities = currentWork
    ? snapshot.facilities.filter(f => f.branchId === currentWork.branchId && f.state === 'ACTIVE')
    : []

  const [volunteerId, setVolunteerId] = useState('')
  const [supervisorId, setSupervisorId] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [conflictAck, setConflictAck] = useState(false)
  const [reason, setReason] = useState('')
  const [review, setReview] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError>(null)
  const [saved, setSaved] = useState<AssignmentRecord | null>(null)
  const [blocked, setBlocked] = useState(false)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const leave = useRef(false)

  const dirty = !saved && !blocked && (
    allocationId !== '' ||
    volunteerId !== '' ||
    supervisorId !== '' ||
    facilityId !== '' ||
    startDate !== '' ||
    endDate !== '' ||
    conflictAck ||
    reason !== '' ||
    review
  )

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (error) feedback.current?.focus({ preventScroll: true }) }, [error])
  useEffect(() => {
    if (!dirty) return
    const before = (e: BeforeUnloadEvent) => { if (!leave.current) { e.preventDefault(); e.returnValue = '' } }
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
      if (!a || (a.hash && a.pathname === location.pathname)) return
      if (window.confirm(t('orgUnsaved'))) leave.current = true
      else e.preventDefault()
    }
    window.addEventListener('beforeunload', before)
    document.addEventListener('click', click)
    return () => { window.removeEventListener('beforeunload', before); document.removeEventListener('click', click) }
  }, [dirty, t])

  const selectWork = (nextAllocId: string) => {
    setAllocationId(nextAllocId)
    const nextWork = snapshot.workOptions.find(w => w.allocationId === nextAllocId)
    const nextVols = nextWork ? snapshot.volunteers.filter(v => v.branchId === nextWork.branchId && v.state === 'ACTIVE') : []
    const nextFacs = nextWork ? snapshot.facilities.filter(f => f.branchId === nextWork.branchId && f.state === 'ACTIVE') : []
    const nextSups = nextWork ? snapshot.supervisors.filter(s => s.branchIds.includes(nextWork.branchId)) : []
    setVolunteerId(curr => nextVols.some(v => v.id === curr) ? curr : '')
    setSupervisorId(curr => nextSups.some(s => s.id === curr) ? curr : '')
    setFacilityId(curr => nextFacs.some(f => f.id === curr) ? curr : '')
    if (!nextWork || (startDate && (startDate < nextWork.activityStartDate || startDate > nextWork.dueDate))) setStartDate('')
    if (!nextWork || (endDate && (endDate < nextWork.activityStartDate || endDate > nextWork.dueDate))) setEndDate('')
    setConflictAck(false)
    setConfirmed(false)
    setError(null)
  }

  const selectedVol = branchVolunteers.find(v => v.id === volunteerId)
  const conflictCheck = detectAssignmentConflicts(selectedVol, allocationId, startDate, endDate)

  const formInput = (key: string): AssignmentInput => ({
    allocationId,
    volunteerId,
    supervisorId: supervisorId || null,
    facilityId: facilityId || null,
    startDate,
    endDate,
    conflictAcknowledged: conflictCheck.overlaps.length > 0 ? conflictAck : false,
    reason,
    idempotencyKey: key,
  })

  const candidateBlocked: AssignmentBlockCode = !allocationId.trim()
    ? null
    : currentWork
      ? assignmentScheduleBlocked(formInput('preview'), {
          identity: snapshot.identity,
          conflictPolicy: snapshot.conflictPolicy,
          workOptions: snapshot.workOptions,
          volunteers: snapshot.volunteers,
          supervisors: snapshot.supervisors,
          facilities: snapshot.facilities,
        })
      : 'inactiveActivity'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    if (candidateBlocked === 'forbidden') {
      setError('mgrDeniedNote')
      return
    }
    if (candidateBlocked && candidateBlocked !== 'conflictAck') {
      setError(candidateBlocked)
      return
    }
    if (candidateBlocked === 'conflictAck') {
      setError('conflictAck')
      return
    }

    let validated: AssignmentInput
    try {
      validated = validateAssignmentInput(formInput('validation'), {
        identity: snapshot.identity,
        conflictPolicy: snapshot.conflictPolicy,
        workOptions: snapshot.workOptions,
        volunteers: snapshot.volunteers,
        supervisors: snapshot.supervisors,
        facilities: snapshot.facilities,
      })
    } catch (failure) {
      const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
      setError(code === 'DUPLICATE' ? 'duplicateBlocked' : code === 'IMPACT_BLOCKED' ? 'impactBlocked' : 'invalidForm')
      return
    }

    if (!review) {
      setError(null)
      setReview(true)
      setConfirmed(false)
      requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      return
    }
    if (!confirmed) return

    const { idempotencyKey: _, ...body } = validated
    void _
    const payload = JSON.stringify(body)
    if (operation.current?.payload !== payload) operation.current = { payload, key: crypto.randomUUID() }
    flight.current = true
    setBusy(true)
    setError(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const result = await assignmentService.create({ ...validated, idempotencyKey: operation.current.key }, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(result.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const msg = organizationError(failure)
        setError(msg === 'orgDuplicate' ? 'duplicateBlocked' : msg === 'orgImpactBlocked' ? 'impactBlocked' : msg)
        if (msg === 'homeSignInNote' || msg === 'mgrDeniedNote') setBlocked(true)
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const errorText = error === 'invalidForm' ? c.invalidForm
    : error === 'inactiveActivity' ? c.inactiveWorkBlocked
      : error === 'capacityFull' ? c.capacityBlocked
        : error === 'inactiveVolunteer' || error === 'wrongBranch' ? c.inactiveVolunteerBlocked
          : error === 'invalidSupervisor' ? c.invalidSupervisorBlocked
            : error === 'invalidFacility' ? c.invalidFacilityBlocked
              : error === 'duplicateAssignment' || error === 'duplicateBlocked' ? c.duplicateBlocked
                : error === 'conflictBlocked' ? c.conflictPolicyBlocked
                  : error === 'conflictAck' ? c.conflictAckRequired
                    : error === 'impactBlocked' ? c.inactiveWorkBlocked
                      : error ? t(error as TranslationKey) : null

  if (!snapshot.workOptions.length && !saved && !blocked) {
    return (
      <section className="application-card">
        <div className="feedback error" role="alert"><p>{c.noWorkOptions}</p></div>
        <div className="access-actions">
          <a className="secondary action-link" href="/assignments">{c.back}</a>
        </div>
      </section>
    )
  }

  return <>
    {error === 'homeSignInNote' ? <SessionNotice ref={feedback} /> : errorText && (
      <div className="feedback error" role="alert" ref={feedback} tabIndex={-1}>
        <p>{errorText}</p>
        {!blocked && (
          <Button className="secondary" disabled={busy} onClick={() => { if (!dirty || window.confirm(t('orgUnsaved'))) void reload() }}>{t('orgReload')}</Button>
        )}
      </div>
    )}

    {saved ? (
      <section className="application-card">
        <h2 tabIndex={-1} ref={heading}>{c.savedHeading}</h2>
        <dl className="review-facts">
          <div><dt>{c.volunteerCol}</dt><dd>{saved.volunteerName}</dd></div>
          <div><dt>{c.activityLabel}</dt><dd>{saved.activityTitle} ({saved.activityCode})</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{saved.branchName}</dd></div>
          <div><dt>{c.facilityLabel}</dt><dd>{saved.facilityName ?? c.branchLocationDefault}</dd></div>
          <div><dt>{c.supervisorLabel}</dt><dd>{saved.supervisorName ?? c.noSupervisor}</dd></div>
          <div><dt>{c.datesCol}</dt><dd>{projectDate(saved.startDate, locale)} – {projectDate(saved.endDate, locale)}</dd></div>
        </dl>
        <div className="access-actions">
          <a className="primary action-link project-open" href="/assignments">{c.back}</a>
          {canReadActivities(snapshot.identity) && (
            <a className="secondary action-link" href={`/activities/${encodeURIComponent(saved.activityId)}`}>{c.openActivity}</a>
          )}
          <a className="secondary action-link" href="/assignments/new">{c.scheduleAnother}</a>
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy}>
        <AnimatedResults changeKey={String(review)}>
          <section className="application-card">
            <h2 tabIndex={-1} ref={heading}>{review ? c.reviewHeading : c.createHeading}</h2>

            {snapshot.conflictPolicy === 'BLOCK' && (
              <p className="field-hint">{c.strictPolicyNote}</p>
            )}

            {review ? <>
              <dl className="review-facts">
                <div><dt>{c.workOptionLabel}</dt><dd>{currentWork?.activityTitle} ({currentWork?.activityCode}) — {currentWork?.branchName}</dd></div>
                <div><dt>{c.volunteerLabel}</dt><dd>{selectedVol?.name ?? volunteerId}</dd></div>
                <div><dt>{c.supervisorLabel}</dt><dd>{branchSupervisors.find(s => s.id === supervisorId)?.name ?? c.noSupervisor}</dd></div>
                <div><dt>{c.facilityLabel}</dt><dd>{branchFacilities.find(f => f.id === facilityId)?.name ?? c.branchLocationDefault}</dd></div>
                <div><dt>{c.datesCol}</dt><dd>{projectDate(startDate, locale)} – {projectDate(endDate, locale)}</dd></div>
                <div><dt>{c.conflictDecisionLabel}</dt><dd>{conflictCheck.overlaps.length ? `${c.conflictRecorded} (${number(conflictCheck.overlaps.length)})` : c.noOverlapRecorded}</dd></div>
              </dl>
              <h3>{c.reasonLabel}</h3>
              <p className="project-description">{reason.trim()}</p>
              <div className="area-confirm">
                <input id="assignment-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
                <label htmlFor="assignment-confirm">{c.confirmScheduleLabel}</label>
              </div>
            </> : <>
              <div className="field">
                <AccordionSelect
                  id="assignment-work"
                  label={c.workOptionLabel}
                  value={allocationId}
                  disabled={busy}
                  options={[
                    { value: '', label: c.chooseWorkOption },
                    ...snapshot.workOptions.map(w => ({
                      value: w.allocationId,
                      label: `${w.activityTitle} (${w.activityCode}) · ${w.branchName} · ${number(w.remaining)} / ${number(w.target)} ${c.remainingPlaces}`,
                    })),
                  ]}
                  onChange={selectWork}
                />
                {currentWork && (
                  <p className="field-hint">
                    {c.workLimitsHint}: {number(currentWork.remaining)} / {number(currentWork.target)} {c.remainingPlaces} · {projectDate(currentWork.activityStartDate, locale)} – {projectDate(currentWork.dueDate, locale)}
                  </p>
                )}
              </div>

              {currentWork && currentWork.remaining < 1 && (
                <div className="feedback error" role="alert"><p>{c.capacityFullWarning}</p></div>
              )}

              <div className="access-form-grid">
                <AccordionSelect
                  id="assignment-volunteer"
                  label={c.volunteerLabel}
                  value={volunteerId}
                  disabled={busy || !currentWork || !branchVolunteers.length}
                  options={[
                    { value: '', label: c.chooseVolunteer },
                    ...branchVolunteers.map(v => ({ value: v.id, label: v.name })),
                  ]}
                  onChange={v => { setVolunteerId(v); setConflictAck(false); setError(null); setConfirmed(false) }}
                />

                <AccordionSelect
                  id="assignment-supervisor"
                  label={c.supervisorLabel}
                  value={supervisorId}
                  disabled={busy || !currentWork}
                  options={[
                    { value: '', label: c.chooseSupervisorLater },
                    ...branchSupervisors.map(s => ({ value: s.id, label: s.name })),
                  ]}
                  onChange={v => { setSupervisorId(v); setError(null); setConfirmed(false) }}
                />
              </div>

              {currentWork && !branchVolunteers.length && (
                <div className="feedback error" role="status"><p>{c.noVolunteers}</p></div>
              )}

              <div className="field">
                <AccordionSelect
                  id="assignment-facility"
                  label={c.facilityLabel}
                  value={facilityId}
                  disabled={busy || !currentWork}
                  options={[
                    { value: '', label: `${c.branchLocationDefault}${currentWork ? ` (${currentWork.branchName})` : ''}` },
                    ...branchFacilities.map(f => ({ value: f.id, label: f.name })),
                  ]}
                  onChange={v => { setFacilityId(v); setError(null); setConfirmed(false) }}
                />
              </div>

              <div className="access-form-grid">
                <div className="field">
                  <label htmlFor="assignment-start">{c.startDateLabel}</label>
                  <input
                    id="assignment-start"
                    type="date"
                    min={currentWork?.activityStartDate}
                    max={currentWork?.dueDate}
                    required
                    disabled={busy}
                    value={startDate}
                    onChange={e => { setStartDate(e.target.value); setConflictAck(false); setError(null); setConfirmed(false) }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="assignment-end">{c.endDateLabel}</label>
                  <input
                    id="assignment-end"
                    type="date"
                    min={currentWork?.activityStartDate}
                    max={currentWork?.dueDate}
                    required
                    disabled={busy}
                    value={endDate}
                    onChange={e => { setEndDate(e.target.value); setConflictAck(false); setError(null); setConfirmed(false) }}
                  />
                </div>
              </div>

              {conflictCheck.duplicate && (
                <div className="feedback error" role="alert"><p>{c.duplicateWarning}</p></div>
              )}

              {!conflictCheck.duplicate && conflictCheck.overlaps.length > 0 && (
                <div className="activity-cancel-warning" role="region" aria-label={c.conflictTitle}>
                  <h3>{c.conflictTitle}</h3>
                  <p>{c.conflictIntro}</p>
                  <ul className="assignment-conflict-list">
                    {conflictCheck.overlaps.map(item => (
                      <li key={item.id}>
                        <strong>{item.activityTitle}</strong> · {item.branchName} ({projectDate(item.startDate, locale)} – {projectDate(item.endDate, locale)})
                      </li>
                    ))}
                  </ul>
                  {snapshot.conflictPolicy === 'BLOCK' ? (
                    <p className="feedback error" role="status">{c.conflictBlockRule}</p>
                  ) : (
                    <div className="area-confirm">
                      <input
                        id="assignment-conflict-ack"
                        type="checkbox"
                        checked={conflictAck}
                        disabled={busy}
                        onChange={e => { setConflictAck(e.target.checked); setError(null) }}
                      />
                      <label htmlFor="assignment-conflict-ack">{c.conflictAckLabel}</label>
                    </div>
                  )}
                </div>
              )}

              <div className="field">
                <label htmlFor="assignment-reason">{c.reasonLabel}</label>
                <textarea
                  id="assignment-reason"
                  rows={3}
                  maxLength={500}
                  required
                  disabled={busy}
                  value={reason}
                  onChange={e => { setReason(e.target.value); setError(null); setConfirmed(false) }}
                />
              </div>
            </>}

            <div className="review-actions">
              {review && (
                <Button className="secondary" disabled={busy} onClick={() => { setReview(false); setConfirmed(false); setError(null); requestAnimationFrame(() => heading.current?.focus({ preventScroll: true })) }}>
                  {c.backToForm}
                </Button>
              )}
              <Button
                type="submit"
                className="primary"
                disabled={
                  busy ||
                  !snapshot.workOptions.length ||
                  (!!currentWork && currentWork.remaining < 1) ||
                  (!!currentWork && !branchVolunteers.length) ||
                  conflictCheck.duplicate ||
                  (conflictCheck.overlaps.length > 0 && snapshot.conflictPolicy === 'BLOCK') ||
                  (review && !confirmed)
                }
              >
                {busy ? <><span className="spinner" aria-hidden="true" />{c.saving}</> : review ? c.scheduleButton : c.reviewButton}
              </Button>
            </div>
          </section>
        </AnimatedResults>
      </form>
    )}
  </>
}
