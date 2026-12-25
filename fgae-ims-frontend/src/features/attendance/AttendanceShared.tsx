import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { attendanceService } from '@attendance-adapter'
import { Button } from '../../components/Button'
import { DatePicker } from '../../components/DatePicker'
import { FileUploadButton } from '../../components/FileUploadButton'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { canCreateArea } from '../../services/contracts/areas'
import {
  attendanceStatuses,
  attendanceVerifyBlocked,
  verifyReasonRequired,
  type AttendanceHistoryEntry,
  type AttendanceLocationState,
  type AttendanceRecord,
  type AttendanceSnapshot,
  type AttendanceStatus,
} from '../../services/contracts/attendance'
import type { Identity } from '../../services/contracts/auth'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { attendanceCopy } from './copy'

export const attendanceAuditLabel = {
  SUBMIT: 'auditSUBMIT',
  VERIFY: 'auditVERIFY',
  REJECT: 'auditREJECT',
  RESUBMIT: 'auditRESUBMIT',
  CORRECT: 'auditCORRECT',
} as const

export interface AttendanceFormValues {
  date: string
  attendance: AttendanceStatus
  checkInTime: string
  checkOutTime: string
  evidence: boolean
  evidenceLabel: string
  locationState: AttendanceLocationState
  locationNote: string
  notes: string
}

const allowedEvidenceTypes = new Set(['application/pdf', 'image/png', 'image/jpeg'])
const allowedEvidenceExtensions = /\.(pdf|png|jpe?g)$/i
const maxEvidenceBytes = 5 * 1024 * 1024

export function AttendanceHistoryList({ history }: { history: AttendanceHistoryEntry[] }) {
  const { locale } = useLocale()
  const c = attendanceCopy[locale]
  if (!history.length) return <p className="field-hint">{c.noHistory}</p>

  return (
    <ul className="project-history-list">
      {[...history].reverse().map(entry => (
        <li key={entry.id}>
          <div className="project-history-head">
            <div>
              <strong>{c[attendanceAuditLabel[entry.action]]}</strong>
              {' · '}
              <span>{entry.actor}{entry.override ? ` (${c.adminOverrideTag})` : ''}</span>
            </div>
            <time dateTime={entry.at}>{projectDate(entry.at, locale)}</time>
          </div>
          {entry.reason && <p>{entry.reason}</p>}
        </li>
      ))}
    </ul>
  )
}

export type ReviewFormError = {
  key: TranslationKey | 'reason' | 'overrideReason' | 'stale' | 'notPending'
  staleConflict: boolean
} | null

export function useAttendanceReview({
  record: r,
  identity,
  onVerified,
}: {
  record: AttendanceRecord
  identity: Identity
  onVerified: (result: { record: AttendanceRecord; snapshot: AttendanceSnapshot }) => void
}) {
  const [actionMode, setActionMode] = useState<'VERIFIED' | 'REJECTED' | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [err, setErr] = useState<ReviewFormError>(null)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const needsOverrideReason = canCreateArea(identity) && r.assignmentSupervisorId !== identity.id
  const focusById = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }))

  async function executeDecision(decision: 'VERIFIED' | 'REJECTED', inputReason: string, savedLabel: string) {
    if (flight.current) return

    const blocked = attendanceVerifyBlocked({ decision, reason: inputReason }, r, identity)
    if (blocked === 'forbidden') {
      setErr({ key: 'mgrDeniedNote', staleConflict: false })
      focusById(`att-err-${r.id}`)
      return
    }
    if (blocked === 'notPending') {
      setActionMode(decision)
      setErr({ key: 'notPending', staleConflict: true })
      focusById(`att-err-${r.id}`)
      return
    }
    if (blocked === 'reasonRequired' || blocked === 'overrideReasonRequired') {
      setActionMode(decision)
      setErr({ key: blocked === 'overrideReasonRequired' ? 'overrideReason' : 'reason', staleConflict: false })
      focusById(`att-reason-${r.id}`)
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
      onVerified({ record: result.record, snapshot: result.snapshot })
      setActionMode(null)
      setReason('')
      setNotice(savedLabel)
    } catch (failure) {
      const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
      if (code === 'CONFLICT') setErr({ key: 'stale', staleConflict: true })
      else setErr({ key: organizationError(failure), staleConflict: false })
      focusById(`att-err-${r.id}`)
    } finally {
      flight.current = false
      setSaving(false)
    }
  }

  function reviewErrorMessage(locale: 'en' | 'am', t: (k: TranslationKey) => string) {
    if (!err) return null
    const c = attendanceCopy[locale]
    if (err.key === 'reason') return c.reasonRequiredError
    if (err.key === 'overrideReason') return c.overrideReasonError
    if (err.key === 'stale' || err.key === 'notPending') return c.staleConflictError
    return t(err.key)
  }

  return {
    actionMode,
    reason,
    setReason,
    saving,
    notice,
    err,
    setErr,
    needsOverrideReason,
    reviewErrorMessage,
    handleDirectApprove(savedLabel: string) {
      if (verifyReasonRequired('VERIFIED', r, identity)) {
        setActionMode('VERIFIED')
        setErr(null)
        setNotice(null)
        focusById(`att-reason-${r.id}`)
        return
      }
      void executeDecision('VERIFIED', reason, savedLabel)
    },
    handleOpenReject() {
      setActionMode('REJECTED')
      setErr(null)
      setNotice(null)
      focusById(`att-reason-${r.id}`)
    },
    cancelReview() {
      setActionMode(null)
      setErr(null)
      setReason('')
    },
    submitInlineForm(e: FormEvent, savedLabel: string) {
      e.preventDefault()
      if (!actionMode) return
      void executeDecision(actionMode, reason, savedLabel)
    },
  }
}

export function AttendanceInlineReviewForm({
  record: r,
  identity,
  review,
  reload,
}: {
  record: AttendanceRecord
  identity: Identity
  review: ReturnType<typeof useAttendanceReview>
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const errorMessage = review.reviewErrorMessage(locale, t)
  const mode = review.actionMode

  if (!mode || !r.canReview) return null

  return (
    <form className="attendance-quick-review" onSubmit={e => review.submitInlineForm(e, c.decisionSaved)} noValidate aria-busy={review.saving}>
      <div className="attendance-quick-head">
        <h3>{mode === 'REJECTED' ? c.rejectHeading : c.approveHeading} — {r.volunteerName}</h3>
        {mode === 'VERIFIED' && review.needsOverrideReason && (
          <p id={`att-override-${r.id}`} className="field-hint">{c.overrideWarning}</p>
        )}
      </div>

      {errorMessage && (
        <div id={`att-err-${r.id}`} className="feedback error" role="alert" tabIndex={-1}>
          <p>{errorMessage}</p>
          {review.err?.staleConflict && (
            <Button className="secondary" disabled={review.saving} onClick={() => void reload()}>
              {c.refresh}
            </Button>
          )}
        </div>
      )}

      <div className="field">
        <label htmlFor={`att-reason-${r.id}`}>{c.reviewReasonLabel}</label>
        <p id={`att-reason-hint-${r.id}`} className="field-hint">
          {verifyReasonRequired(mode, r, identity) ? c.reviewReasonRequiredHint : c.reviewReasonOptionalHint}
        </p>
        <textarea
          id={`att-reason-${r.id}`}
          rows={2}
          maxLength={500}
          required={verifyReasonRequired(mode, r, identity)}
          aria-invalid={review.err?.key === 'reason' || review.err?.key === 'overrideReason' ? true : undefined}
          aria-describedby={review.needsOverrideReason && mode === 'VERIFIED' ? `att-override-${r.id} att-reason-hint-${r.id}` : `att-reason-hint-${r.id}`}
          disabled={review.saving}
          value={review.reason}
          onChange={e => { review.setReason(e.target.value); review.setErr(null) }}
        />
      </div>

      <div className="review-actions">
        <Button className="secondary" disabled={review.saving} onClick={review.cancelReview}>
          {c.cancelAction}
        </Button>
        <Button type="submit" className="primary" disabled={review.saving}>
          {review.saving ? <><span className="spinner" aria-hidden="true" />{c.savingDecision}</> : mode === 'REJECTED' ? c.submitReject : c.submitApprove}
        </Button>
      </div>
    </form>
  )
}

export function attendanceErrorText(
  code: string | null | undefined,
  locale: 'en' | 'am',
): string | null {
  if (!code) return null
  const c = attendanceCopy[locale]
  switch (code) {
    case 'missingAssignment':
    case 'dateBounds': return c.dateBoundsError
    case 'duplicateDate': return c.duplicateDateError
    case 'invalidTimes': return c.invalidTimesError
    case 'absentReasonRequired': return c.absentReasonError
    case 'locationNoteRequired': return c.locationNoteError
    case 'evidenceLabelRequired': return c.evidenceLabelError
    case 'correctionReasonRequired': return c.reasonRequiredError
    case 'verifiedConfirmRequired': return c.verifiedConfirmError
    case 'noChange': return c.noChangeError
    case 'terminatedAssignment': return c.terminatedEditBlocked
    case 'fileError': return c.evidenceFileError
    case 'staleConflict': return c.staleConflictError
    case 'invalidForm': return c.genericFormError
    default: return null
  }
}

export function AttendanceFormFields({
  idPrefix,
  values,
  startDate,
  endDate,
  existingDates,
  disabled,
  onChange,
  onFileError,
}: {
  idPrefix: string
  values: AttendanceFormValues
  startDate: string
  endDate: string
  existingDates: string[]
  disabled: boolean
  onChange: (patch: Partial<AttendanceFormValues>) => void
  onFileError: () => void
}) {
  const { locale } = useLocale()
  const c = attendanceCopy[locale]
  const [locChecking, setLocChecking] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const duplicateDate = !!values.date && existingDates.includes(values.date)
  const requiresHours = values.attendance === 'PRESENT' || values.attendance === 'LATE'
  const flaggedLocation = values.locationState !== 'NOT_REQUESTED' && values.locationState !== 'CAPTURED'

  function checkLocation() {
    if (disabled || locChecking) return
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onChange({ locationState: 'UNAVAILABLE' })
      return
    }
    setLocChecking(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocChecking(false)
        onChange({ locationState: pos.coords.accuracy > 250 ? 'LOW_ACCURACY' : 'CAPTURED' })
      },
      err => {
        setLocChecking(false)
        const next: AttendanceLocationState =
          err.code === 1 ? 'DENIED'
            : err.code === 3 ? 'TIMEOUT'
              : 'UNAVAILABLE'
        onChange({ locationState: next })
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    )
  }

  function selectFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const validType = allowedEvidenceTypes.has(file.type) || allowedEvidenceExtensions.test(file.name)
    if (!validType || file.size > maxEvidenceBytes) {
      e.target.value = ''
      onFileError()
      return
    }
    onChange({ evidence: true, evidenceLabel: file.name.slice(0, 120) })
  }

  function clearFile() {
    if (fileRef.current) fileRef.current.value = ''
    onChange({ evidence: false, evidenceLabel: '' })
  }

  const statusHelp = {
    PRESENT: c.statusPresentHelp,
    LATE: c.statusLateHelp,
    ABSENT: c.statusAbsentHelp,
    EXCUSED: c.statusExcusedHelp,
  } as const

  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-date`}>{c.dateLabel}</label>
        <DatePicker
          id={`${idPrefix}-date`}
          min={startDate}
          max={endDate}
          required
          disabled={disabled}
          value={values.date}
          onChange={v => onChange({ date: v })}
        />
        <p className="field-hint">
          {c.assignmentWindowHint}: {projectDate(startDate, locale)} – {projectDate(endDate, locale)}
        </p>
        {duplicateDate && (
          <p className="field-error" role="status">{c.duplicateDateHint}</p>
        )}
      </div>

      <fieldset className="assignment-state-group">
        <legend>{c.statusLegend}</legend>
        {attendanceStatuses.map(status => (
          <label key={status} className="assignment-radio-option" htmlFor={`${idPrefix}-status-${status}`}>
            <input
              id={`${idPrefix}-status-${status}`}
              name={`${idPrefix}-status`}
              type="radio"
              value={status}
              checked={values.attendance === status}
              disabled={disabled}
              onChange={() => onChange({
                attendance: status,
                ...(status === 'ABSENT' || status === 'EXCUSED' ? { checkInTime: '', checkOutTime: '' } : {}),
              })}
            />
            <span>
              <strong>{c[status]}</strong>
              <span className="field-hint">{statusHelp[status]}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="access-form-grid">
        <div className="field">
          <label htmlFor={`${idPrefix}-checkin`}>{c.checkInLabel}</label>
          <input
            id={`${idPrefix}-checkin`}
            type="time"
            required={requiresHours}
            disabled={disabled}
            value={values.checkInTime}
            onChange={e => onChange({ checkInTime: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-checkout`}>{c.checkOutLabel}</label>
          <input
            id={`${idPrefix}-checkout`}
            type="time"
            required={requiresHours}
            disabled={disabled}
            value={values.checkOutTime}
            onChange={e => onChange({ checkOutTime: e.target.value })}
          />
        </div>
      </div>
      <p className="field-hint attendance-hours-hint">{requiresHours ? c.hoursRequiredHint : c.hoursOptionalHint}</p>

      <div className="attendance-subpanel">
        <div className="attendance-subpanel-head">
          <div>
            <h3>{c.locationSectionTitle}</h3>
            <p className="field-hint">{c.locationSectionIntro}</p>
          </div>
          <div className="attendance-subpanel-actions">
            <Button
              id={`${idPrefix}-location-check`}
              className="secondary"
              disabled={disabled || locChecking}
              onClick={checkLocation}
            >
              {locChecking ? <><span className="spinner" aria-hidden="true" />{c.checkingLocation}</> : c.checkLocationButton}
            </Button>
            {values.locationState !== 'NOT_REQUESTED' && (
              <Button
                className="text-button"
                disabled={disabled || locChecking}
                onClick={() => onChange({ locationState: 'NOT_REQUESTED' })}
              >
                {c.skipLocationButton}
              </Button>
            )}
          </div>
        </div>
        {values.locationState !== 'NOT_REQUESTED' && (
          <p className="field-hint" role="status">
            <strong>{c[`loc${values.locationState}` as const]}:</strong>{' '}
            {values.locationState === 'CAPTURED' ? c.locationStatusCaptured : c.locationStatusFlagged}
          </p>
        )}
        <div className="field">
          <label htmlFor={`${idPrefix}-location-note`}>
            {flaggedLocation ? c.locationNoteRequiredLabel : c.locationNoteLabel}
          </label>
          <input
            id={`${idPrefix}-location-note`}
            type="text"
            maxLength={500}
            required={flaggedLocation}
            disabled={disabled}
            value={values.locationNote}
            onChange={e => onChange({ locationNote: e.target.value })}
          />
        </div>
      </div>

      <div className="attendance-subpanel">
        <h3>{c.evidenceSectionTitle}</h3>
        <div className="field">
          <span className="accordion-label">{c.uploadEvidenceLabel}</span>
          <div className="attendance-file-row">
            <FileUploadButton
              id={`${idPrefix}-evidence-file`}
              inputRef={fileRef}
              ariaLabel={c.uploadEvidenceLabel}
              hint=""
              disabled={disabled}
              onChange={selectFile}
            />
            {(values.evidence || values.evidenceLabel) && (
              <Button className="secondary" disabled={disabled} onClick={clearFile}>
                {c.clearEvidenceButton}
              </Button>
            )}
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-evidence-label`}>{c.evidenceNameLabel}</label>
          <input
            id={`${idPrefix}-evidence-label`}
            type="text"
            maxLength={120}
            disabled={disabled}
            value={values.evidenceLabel}
            onChange={e => onChange({ evidenceLabel: e.target.value, evidence: Boolean(e.target.value.trim()) })}
          />
          <p className="field-hint">{c.evidenceNameHint}</p>
        </div>
      </div>

      <div className="field">
        <label htmlFor={`${idPrefix}-notes`}>
          {requiresHours ? c.notesFieldLabel : c.notesRequiredFieldLabel}
        </label>
        <textarea
          id={`${idPrefix}-notes`}
          rows={3}
          maxLength={500}
          required={!requiresHours}
          disabled={disabled}
          value={values.notes}
          onChange={e => onChange({ notes: e.target.value })}
        />
      </div>
    </>
  )
}
