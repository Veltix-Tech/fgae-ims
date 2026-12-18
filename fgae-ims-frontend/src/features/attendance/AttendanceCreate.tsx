import { useEffect, useRef, useState, type FormEvent } from 'react'
import { attendanceService } from '@attendance-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import { todayDate } from '../../services/contracts/registration'
import { canCreateArea } from '../../services/contracts/areas'
import {
  attendanceSubmitBlocked,
  validateSubmitAttendance,
  type AttendanceAssignmentOption,
  type AttendanceRecord,
  type AttendanceSubmissionContext,
  type SubmitBlockCode,
} from '../../services/contracts/attendance'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { AttendanceFormFields, attendanceErrorText, type AttendanceFormValues } from './AttendanceShared'
import { attendanceCopy } from './copy'

type FormError = TranslationKey | SubmitBlockCode | 'fileError' | 'invalidForm'

const blankValues = (selected?: AttendanceAssignmentOption): AttendanceFormValues => {
  const today = todayDate()
  const inWindow = !!selected && selected.startDate <= today && today <= selected.endDate
  return {
    date: inWindow && !selected.existingDates.includes(today) ? today : '',
    attendance: 'PRESENT',
    checkInTime: '08:30',
    checkOutTime: '12:30',
    evidence: false,
    evidenceLabel: '',
    locationState: 'NOT_REQUESTED',
    locationNote: '',
    notes: '',
  }
}

export function AttendanceCreate({ context, reload }: { context: AttendanceSubmissionContext; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const options = context.assignments

  const initialAssignmentId = (() => {
    const requested = new URLSearchParams(location.search).get('assignment') ?? ''
    if (requested && options.some(o => o.id === requested)) return requested
    if (options.length === 1) return options[0]!.id
    return ''
  })()

  const initialSelected = options.find(o => o.id === initialAssignmentId)
  const [assignmentId, setAssignmentId] = useState(initialAssignmentId)
  const [values, setValues] = useState<AttendanceFormValues>(() => blankValues(initialSelected))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError>(null)
  const [saved, setSaved] = useState<AttendanceRecord | null>(null)
  const [blocked, setBlocked] = useState(false)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const leave = useRef(false)

  const selected = options.find(o => o.id === assignmentId)
  const [baseline, setBaseline] = useState(() => JSON.stringify({ assignmentId: initialAssignmentId, ...blankValues(initialSelected) }))
  const dirty = !saved && !blocked && options.length > 0 && JSON.stringify({ assignmentId, ...values }) !== baseline

  useUnsavedGuard(dirty, leave)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (error) feedback.current?.focus({ preventScroll: true }) }, [error])

  if (!options.length && !saved) {
    return (
      <section className="application-card">
        <p className="workspace-empty">{c.noEligibleAssignments}</p>
        <div className="access-actions">
          <a className="secondary action-link" href="/attendance">{c.backAttendance}</a>
        </div>
      </section>
    )
  }

  function handleSelectAssignment(nextId: string) {
    const nextOpt = options.find(o => o.id === nextId)
    setAssignmentId(nextId)
    setError(null)
    if (nextOpt) {
      const today = todayDate()
      if (!values.date && nextOpt.startDate <= today && today <= nextOpt.endDate && !nextOpt.existingDates.includes(today)) {
        setValues(v => ({ ...v, date: today }))
      }
    }
  }

  function updateValues(patch: Partial<AttendanceFormValues>) {
    setValues(prev => ({ ...prev, ...patch }))
    setError(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    const candidate = {
      assignmentId,
      date: values.date,
      attendance: values.attendance,
      checkInTime: values.checkInTime || null,
      checkOutTime: values.checkOutTime || null,
      evidence: values.evidence,
      evidenceLabel: values.evidenceLabel || null,
      locationState: values.locationState,
      locationNote: values.locationNote || null,
      notes: values.notes,
    }
    const blockCode = attendanceSubmitBlocked(candidate, selected, context.identity)
    if (blockCode === 'forbidden') {
      setError('mgrDeniedNote')
      return
    }
    if (blockCode) {
      setError(blockCode)
      return
    }

    let validated
    try {
      validated = validateSubmitAttendance(
        { ...candidate, idempotencyKey: 'validation' },
        { assignment: selected, identity: context.identity },
      )
    } catch {
      setError('invalidForm')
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
      const result = await attendanceService.submit({ ...validated, idempotencyKey: operation.current.key }, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(result.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const msg = organizationError(failure)
        setError(msg)
        if (msg === 'homeSignInNote' || msg === 'mgrDeniedNote') setBlocked(true)
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function resetAnother() {
    const nextBlank = blankValues(selected)
    setBaseline(JSON.stringify({ assignmentId, ...nextBlank }))
    operation.current = null
    setValues(nextBlank)
    setSaved(null)
    setError(null)
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }

  const errorMessage = error === 'homeSignInNote'
    ? null
    : error
      ? (attendanceErrorText(error, locale) ?? t(error as TranslationKey))
      : null

  return <>
    {error === 'homeSignInNote' ? <SessionNotice ref={feedback} /> : errorMessage && (
      <div id="attendance-submit-error" className="feedback error" role="alert" ref={feedback} tabIndex={-1}>
        <p>{errorMessage}</p>
        {!blocked && (
          <Button className="secondary" disabled={busy} onClick={() => { if (!dirty || window.confirm(t('orgUnsaved'))) void reload() }}>{t('orgReload')}</Button>
        )}
      </div>
    )}

    {saved ? (
      <section className="application-card">
        <h2 tabIndex={-1} ref={heading}>{c.submittedHeading}</h2>
        <dl className="review-facts">
          <div><dt>{c.volunteerLabel}</dt><dd>{saved.volunteerName}</dd></div>
          <div><dt>{c.activityLabel}</dt><dd>{saved.activityTitle} ({saved.activityCode})</dd></div>
          <div><dt>{c.workDateLabel}</dt><dd>{projectDate(saved.date, locale)}</dd></div>
          <div><dt>{c.attendanceCol}</dt><dd>{c[saved.attendance]}</dd></div>
          <div><dt>{c.statusCol}</dt><dd>{c[saved.verification]}</dd></div>
          <div><dt>{c.timesLabel}</dt><dd>{saved.checkInTime && saved.checkOutTime ? `${saved.checkInTime} – ${saved.checkOutTime}` : c.noTimes}</dd></div>
        </dl>
        <div className="access-actions">
          <a className="primary action-link project-open" href={`/attendance/${encodeURIComponent(saved.id)}`}>{c.openRecord}</a>
          <Button className="secondary" onClick={resetAnother}>{c.submitAnother}</Button>
          <a className="secondary action-link" href="/attendance">{c.backAttendance}</a>
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy} aria-labelledby="attendance-create-form-title">
        <section className="application-card">
          <h2 id="attendance-create-form-title" tabIndex={-1} ref={heading}>{c.createHeading}</h2>

          <AccordionSelect
            id="att-assignment"
            label={c.assignmentLabel}
            value={assignmentId}
            disabled={busy}
            options={[
              { value: '', label: c.chooseAssignment },
              ...options.map(o => ({
                value: o.id,
                label: canCreateArea(context.identity)
                  ? `${o.volunteerName} — ${o.activityTitle} (${o.branchName})`
                  : `${o.activityTitle} (${o.branchName})`,
              })),
            ]}
            onChange={handleSelectAssignment}
          />

          {selected && (
            <>
              <dl className="review-facts">
                <div><dt>{c.volunteerLabel}</dt><dd>{selected.volunteerName}</dd></div>
                <div><dt>{c.branchLabel}</dt><dd>{selected.branchName}{selected.facilityName ? ` · ${selected.facilityName}` : ''}</dd></div>
                <div><dt>{c.supervisorLabel}</dt><dd>{selected.supervisorName ?? c.noSupervisor}</dd></div>
                <div><dt>{c.assignmentWindowHint}</dt><dd>{projectDate(selected.startDate, locale)} – {projectDate(selected.endDate, locale)}</dd></div>
              </dl>

              <AttendanceFormFields
                idPrefix="att"
                values={values}
                startDate={selected.startDate}
                endDate={selected.endDate}
                existingDates={selected.existingDates}
                disabled={busy}
                onChange={updateValues}
                onFileError={() => setError('fileError')}
              />
            </>
          )}

          <div className="review-actions">
            <a className="secondary action-link" href="/attendance">{c.cancelAction}</a>
            <Button type="submit" className="primary" disabled={busy || !selected}>
              {busy ? <><span className="spinner" aria-hidden="true" />{c.submittingButton}</> : c.submitButton}
            </Button>
          </div>
        </section>
      </form>
    )}
  </>
}
