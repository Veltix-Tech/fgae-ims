import { useEffect, useRef, useState, type FormEvent } from 'react'
import { assignmentService } from '@assignments-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import {
  assignmentEditBlocked,
  assignmentStates,
  validateAssignmentEdit,
  type AssignmentDetail,
  type AssignmentEditBlockCode,
  type AssignmentEditInput,
  type AssignmentRecord,
  type AssignmentState,
} from '../../services/contracts/assignments'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { OverlapWarningPanel, useUnsavedGuard } from './AssignmentShared'
import { assignmentCopy } from './copy'

type FormError = TranslationKey | 'invalidForm' | 'impactBlocked' | 'confirmRequired' | AssignmentEditBlockCode

export function AssignmentEdit({ detail, reload }: { detail: AssignmentDetail; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = assignmentCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const r = detail.record
  const imp = detail.impact

  const [facilityId, setFacilityId] = useState(r.facilityId ?? '')
  const [supervisorId, setSupervisorId] = useState(r.supervisorId ?? '')
  const [startDate, setStartDate] = useState(r.startDate)
  const [endDate, setEndDate] = useState(r.endDate)
  const [state, setState] = useState<AssignmentState>(r.state)
  const [conflictAck, setConflictAck] = useState(false)
  const [reason, setReason] = useState('')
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

  const dirty = !saved && !blocked && r.state === 'ACTIVE' && (
    facilityId !== (r.facilityId ?? '') ||
    supervisorId !== (r.supervisorId ?? '') ||
    startDate !== r.startDate ||
    endDate !== r.endDate ||
    state !== r.state ||
    conflictAck ||
    reason !== '' ||
    confirmed
  )

  useUnsavedGuard(dirty, leave)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (error) feedback.current?.focus({ preventScroll: true }) }, [error])

  if (r.state !== 'ACTIVE' && !saved) {
    return (
      <section className="application-card">
        <div className="feedback error" role="alert"><p>{c.alreadyEndedError}</p></div>
        <div className="access-actions">
          <a className="primary action-link" href={`/assignments/${encodeURIComponent(r.id)}`}>{c.backAssignment}</a>
          <a className="secondary action-link" href="/assignments">{c.back}</a>
        </div>
      </section>
    )
  }

  const branchFacilities = detail.facilities.filter(f => f.state === 'ACTIVE' || f.id === r.facilityId)
  const selectedOverlaps = state === 'ACTIVE'
    ? imp.activeConflicts.filter(a => a.startDate <= endDate && startDate <= a.endDate)
    : []

  const editInput = (key: string): AssignmentEditInput => ({
    id: r.id,
    version: r.version,
    facilityId: facilityId || null,
    supervisorId: supervisorId || null,
    startDate,
    endDate,
    state,
    conflictAcknowledged: selectedOverlaps.length > 0 ? conflictAck : false,
    reason,
    idempotencyKey: key,
  })

  const blockReason = assignmentEditBlocked(r, editInput('preview'), {
    identity: detail.identity,
    conflictPolicy: detail.conflictPolicy,
    impact: imp,
    supervisors: detail.supervisors,
    facilities: detail.facilities,
  })

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    if (blockReason === 'forbidden') {
      setError('mgrDeniedNote')
      return
    }
    if (blockReason) {
      setError(blockReason)
      return
    }

    let validated: AssignmentEditInput
    try {
      validated = validateAssignmentEdit(editInput('validation'), {
        identity: detail.identity,
        conflictPolicy: detail.conflictPolicy,
        old: r,
        impact: imp,
        supervisors: detail.supervisors,
        facilities: detail.facilities,
      })
    } catch (failure) {
      const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
      setError(code === 'IMPACT_BLOCKED' ? 'impactBlocked' : 'invalidForm')
      return
    }

    if (state !== 'ACTIVE' && !confirmed) {
      setError('confirmRequired')
      return
    }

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
      const result = await assignmentService.update({ ...validated, idempotencyKey: operation.current.key }, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(result.detail.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const msg = organizationError(failure)
        setError(msg === 'orgImpactBlocked' ? 'impactBlocked' : msg)
        if (msg === 'homeSignInNote' || msg === 'mgrDeniedNote') setBlocked(true)
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const errorText = error === 'alreadyEnded' ? c.alreadyEndedError
    : error === 'noChange' ? c.noChangeError
      : error === 'invalidDates' || error === 'dateBounds' ? c.dateBoundsError
        : error === 'invalidSupervisor' ? c.invalidSupervisorBlocked
          : error === 'invalidFacility' ? c.invalidFacilityBlocked
            : error === 'completePending' ? c.completePendingError
              : error === 'conflictBlocked' ? c.conflictPolicyBlocked
                : error === 'conflictAck' ? c.conflictAckRequired
                  : error === 'confirmRequired' ? c.confirmEditLabel
                    : error === 'impactBlocked' || error === 'invalidForm' ? c.editReasonError
                      : error ? t(error as TranslationKey) : null

  return <>
    {error === 'homeSignInNote' ? <SessionNotice ref={feedback} /> : errorText && (
      <div id="assignment-edit-error" className="feedback error" role="alert" ref={feedback} tabIndex={-1}>
        <p>{errorText}</p>
        {!blocked && (
          <Button className="secondary" disabled={busy} onClick={() => { if (!dirty || window.confirm(t('orgUnsaved'))) void reload() }}>{t('orgReload')}</Button>
        )}
      </div>
    )}

    {saved ? (
      <section className="application-card">
        <h2 tabIndex={-1} ref={heading}>{c.editedHeading}</h2>
        <dl className="review-facts">
          <div><dt>{c.volunteerCol}</dt><dd>{saved.volunteerName}</dd></div>
          <div><dt>{c.activityLabel}</dt><dd>{saved.activityTitle} ({saved.activityCode})</dd></div>
          <div><dt>{c.statusCol}</dt><dd>{c[saved.state]}</dd></div>
          <div><dt>{c.facilityLabel}</dt><dd>{saved.facilityName ?? c.branchLocationDefault}</dd></div>
          <div><dt>{c.supervisorLabel}</dt><dd>{saved.supervisorName ?? c.noSupervisor}</dd></div>
          <div><dt>{c.datesCol}</dt><dd>{projectDate(saved.startDate, locale)} – {projectDate(saved.endDate, locale)}</dd></div>
        </dl>
        <div className="access-actions">
          <a className="primary action-link project-open" href={`/assignments/${encodeURIComponent(saved.id)}`}>{c.openAssignment}</a>
          <a className="secondary action-link" href="/assignments">{c.back}</a>
          <a className="secondary action-link" href={`/attendance?assignment=${encodeURIComponent(saved.id)}`}>{c.viewAttendanceLink}</a>
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy} aria-labelledby="assignment-edit-form-title">
        <section className="application-card">
          <h2 id="assignment-edit-form-title" tabIndex={-1} ref={heading}>{r.volunteerName} · {r.activityTitle}</h2>
          <p className="field-hint">{c.lockedVolunteerNote}</p>

          <dl className="review-facts">
            <div><dt>{c.volunteerCol}</dt><dd>{r.volunteerName}</dd></div>
            <div><dt>{c.activityLabel}</dt><dd>{r.activityTitle} ({r.activityCode})</dd></div>
            <div><dt>{c.branchLabel}</dt><dd>{r.areaName} · {r.branchName}</dd></div>
            <div><dt>{c.parentWindowLabel}</dt><dd>{projectDate(imp.activityStartDate, locale)} – {projectDate(imp.branchDueDate, locale)}</dd></div>
          </dl>

              <div className="access-form-grid">
                <AccordionSelect
                  id="assignment-edit-facility"
                  label={c.facilityLabel}
                  value={facilityId}
                  disabled={busy}
                  options={[
                    { value: '', label: `${c.branchLocationDefault} (${r.branchName})` },
                    ...branchFacilities.map(f => ({ value: f.id, label: f.name })),
                  ]}
                  onChange={v => { setFacilityId(v); setError(null); setConfirmed(false) }}
                />

                <AccordionSelect
                  id="assignment-edit-supervisor"
                  label={c.supervisorLabel}
                  value={supervisorId}
                  disabled={busy}
                  options={[
                    { value: '', label: c.chooseSupervisorLater },
                    ...detail.supervisors.map(s => ({ value: s.id, label: s.name })),
                  ]}
                  onChange={v => { setSupervisorId(v); setError(null); setConfirmed(false) }}
                />
              </div>

              {r.supervisorId && supervisorId !== r.supervisorId && (
                <p className="field-hint">{c.supervisorChangeNote}</p>
              )}

              <div className="access-form-grid">
                <div className="field">
                  <label htmlFor="assignment-edit-start">{c.startDateLabel}</label>
                  <input
                    id="assignment-edit-start"
                    type="date"
                    min={imp.activityStartDate}
                    max={imp.branchDueDate}
                    required
                    disabled={busy}
                    value={startDate}
                    onChange={e => { setStartDate(e.target.value); setConflictAck(false); setError(null); setConfirmed(false) }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="assignment-edit-end">{c.endDateLabel}</label>
                  <input
                    id="assignment-edit-end"
                    type="date"
                    min={imp.activityStartDate}
                    max={imp.branchDueDate}
                    required
                    disabled={busy}
                    value={endDate}
                    onChange={e => { setEndDate(e.target.value); setConflictAck(false); setError(null); setConfirmed(false) }}
                  />
                </div>
              </div>

              <fieldset className="assignment-state-group">
                <legend>{c.editFieldsetLegend}</legend>
                {assignmentStates.map(value => (
                  <label key={value} className="assignment-radio-option" htmlFor={`assignment-state-${value}`}>
                    <input
                      id={`assignment-state-${value}`}
                      name="assignmentState"
                      type="radio"
                      value={value}
                      checked={state === value}
                      disabled={busy}
                      onChange={() => { setState(value); setConflictAck(false); setError(null); setConfirmed(false) }}
                    />
                    <span>
                      <strong>{c[value]}</strong>
                      <span className="field-hint">
                        {value === 'ACTIVE' ? c.statusActiveHelp : value === 'COMPLETED' ? c.statusCompleteHelp : c.statusTerminateHelp}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>

              {state === 'COMPLETED' && imp.pendingAttendance > 0 && (
                <div className="feedback error" role="status">
                  <p>{c.completePendingError} ({number(imp.pendingAttendance)})</p>
                </div>
              )}

              {state === 'TERMINATED' && (
                <div className="activity-cancel-warning" role="region" aria-label={c.terminateWarningTitle}>
                  <h3>{c.terminateWarningTitle}</h3>
                  <p>{c.terminateWarningBody}</p>
                </div>
              )}

              <OverlapWarningPanel
                idPrefix="assignment-edit"
                overlaps={selectedOverlaps}
                conflictPolicy={detail.conflictPolicy}
                conflictAck={conflictAck}
                disabled={busy}
                onChangeAck={next => { setConflictAck(next); setError(null) }}
              />

            <div className="field">
              <label htmlFor="assignment-edit-reason">{c.reasonLabel}</label>
              <textarea
                id="assignment-edit-reason"
                rows={3}
                maxLength={500}
                required
                disabled={busy}
                value={reason}
                onChange={e => { setReason(e.target.value); setError(null); setConfirmed(false) }}
              />
            </div>

            {state !== 'ACTIVE' && !(state === 'COMPLETED' && imp.pendingAttendance > 0) && (
              <div className="area-confirm">
                <input
                  id="assignment-edit-confirm"
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy}
                  onChange={e => { setConfirmed(e.target.checked); setError(null) }}
                />
                <label htmlFor="assignment-edit-confirm">{c.confirmEditLabel}</label>
              </div>
            )}

            <div className="review-actions">
              <a className="secondary action-link" href={`/assignments/${encodeURIComponent(r.id)}`}>{c.backAssignment}</a>
              <Button type="submit" className="primary" disabled={busy}>
                {busy ? <><span className="spinner" aria-hidden="true" />{c.savingEdit}</> : c.saveEditButton}
              </Button>
            </div>
          </section>
      </form>
    )}
  </>
}
