import { useEffect, useRef, useState, type FormEvent } from 'react'
import { attendanceService } from '@attendance-adapter'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  attendanceCorrectBlocked,
  validateCorrectAttendance,
  type AttendanceDetail,
  type AttendanceRecord,
  type CorrectBlockCode,
} from '../../services/contracts/attendance'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { AttendanceFormFields, attendanceErrorText, type AttendanceFormValues } from './AttendanceShared'
import { attendanceCopy } from './copy'

type FormError = TranslationKey | CorrectBlockCode | 'fileError' | 'invalidForm' | 'staleConflict'

export function AttendanceEdit({ detail, reload }: { detail: AttendanceDetail; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const r = detail.record

  const initialValues: AttendanceFormValues = {
    date: r.date,
    attendance: r.attendance,
    checkInTime: r.checkInTime ?? '',
    checkOutTime: r.checkOutTime ?? '',
    evidence: r.evidence,
    evidenceLabel: r.evidenceLabel ?? '',
    locationState: r.locationState,
    locationNote: r.locationNote ?? '',
    notes: r.notes,
  }

  const [values, setValues] = useState<AttendanceFormValues>(initialValues)
  const [correctionReason, setCorrectionReason] = useState('')
  const [verifiedConfirm, setVerifiedConfirm] = useState(false)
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

  const baseline = JSON.stringify(initialValues)
  const dirty = !saved && !blocked && detail.canEdit && (
    JSON.stringify(values) !== baseline ||
    correctionReason !== '' ||
    verifiedConfirm
  )

  useUnsavedGuard(dirty, leave)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (error) feedback.current?.focus({ preventScroll: true }) }, [error])

  if (!detail.canEdit && !saved) {
    return (
      <section className="application-card">
        <div className="feedback error" role="alert">
          <p>{r.assignmentState === 'TERMINATED' ? c.terminatedEditBlocked : t('mgrDeniedNote')}</p>
        </div>
        <div className="access-actions">
          <a className="primary action-link" href={`/attendance/${encodeURIComponent(r.id)}`}>{c.backRecord}</a>
          <a className="secondary action-link" href="/attendance">{c.backAttendance}</a>
        </div>
      </section>
    )
  }

  function updateValues(patch: Partial<AttendanceFormValues>) {
    setValues(prev => ({ ...prev, ...patch }))
    setError(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    const candidate = {
      id: r.id,
      version: r.version,
      date: values.date,
      attendance: values.attendance,
      checkInTime: values.checkInTime || null,
      checkOutTime: values.checkOutTime || null,
      evidence: values.evidence,
      evidenceLabel: values.evidenceLabel || null,
      locationState: values.locationState,
      locationNote: values.locationNote || null,
      notes: values.notes,
      correctionReason,
      verifiedCorrectionConfirmed: verifiedConfirm,
    }
    const blockCode = attendanceCorrectBlocked(candidate, r, {
      startDate: detail.startDate,
      endDate: detail.endDate,
      existingDates: detail.existingDates,
      identity: detail.identity,
    })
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
      validated = validateCorrectAttendance(
        { ...candidate, idempotencyKey: 'validation' },
        { old: r, startDate: detail.startDate, endDate: detail.endDate, existingDates: detail.existingDates, identity: detail.identity },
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
      const result = await attendanceService.update({ ...validated, idempotencyKey: operation.current.key }, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(result.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
        if (code === 'CONFLICT') {
          setError('staleConflict')
        } else {
          const msg = organizationError(failure)
          setError(msg)
          if (msg === 'homeSignInNote' || msg === 'mgrDeniedNote') setBlocked(true)
        }
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const reasonRequired = r.verification !== 'PENDING'
  const errorMessage = error === 'homeSignInNote'
    ? null
    : error
      ? (attendanceErrorText(error, locale) ?? t(error as TranslationKey))
      : null

  return <>
    {error === 'homeSignInNote' ? <SessionNotice ref={feedback} /> : errorMessage && (
      <div id="attendance-edit-error" className="feedback error" role="alert" ref={feedback} tabIndex={-1}>
        <p>{errorMessage}</p>
        {!blocked && (
          <Button className="secondary" disabled={busy} onClick={() => { if (!dirty || window.confirm(t('orgUnsaved'))) void reload() }}>{t('orgReload')}</Button>
        )}
      </div>
    )}

    {saved ? (
      <section className="application-card">
        <h2 tabIndex={-1} ref={heading}>{c.updatedHeading}</h2>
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
          <a className="secondary action-link" href="/attendance">{c.backAttendance}</a>
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy} aria-labelledby="attendance-edit-form-title">
        <section className="application-card">
          <h2 id="attendance-edit-form-title" tabIndex={-1} ref={heading}>{r.volunteerName} · {r.activityTitle}</h2>

          <dl className="review-facts">
            <div><dt>{c.volunteerLabel}</dt><dd>{r.volunteerName}</dd></div>
            <div><dt>{c.branchLabel}</dt><dd>{r.branchName}{r.facilityName ? ` · ${r.facilityName}` : ''}</dd></div>
            <div><dt>{c.supervisorLabel}</dt><dd>{r.assignmentSupervisorName ?? c.noSupervisor}</dd></div>
            <div><dt>{c.statusCol}</dt><dd>{c[r.verification]}</dd></div>
          </dl>

          {r.verification === 'REJECTED' && r.decisionReason && (
            <div className="activity-cancel-warning" role="region" aria-label={c.rejectedBannerTitle}>
              <h3>{c.rejectedBannerTitle}</h3>
              <p>{r.reviewedByName ? `${r.reviewedByName}: ` : ''}{r.decisionReason}</p>
            </div>
          )}

          {r.verification === 'VERIFIED' && (
            <div className="activity-cancel-warning" role="region" aria-label={c.verifiedCorrectionTitle}>
              <h3>{c.verifiedCorrectionTitle}</h3>
              <p>{c.verifiedCorrectionBody}</p>
            </div>
          )}

          <AttendanceFormFields
            idPrefix="att-edit"
            values={values}
            startDate={detail.startDate}
            endDate={detail.endDate}
            existingDates={detail.existingDates}
            disabled={busy}
            onChange={updateValues}
            onFileError={() => setError('fileError')}
          />

          <div className="field">
            <label htmlFor="attendance-correction-reason">
              {reasonRequired ? c.correctionReasonLabel : c.correctionReasonOptionalLabel}
            </label>
            <textarea
              id="attendance-correction-reason"
              rows={2}
              maxLength={500}
              required={reasonRequired}
              disabled={busy}
              value={correctionReason}
              onChange={e => { setCorrectionReason(e.target.value); setError(null) }}
            />
          </div>

          {r.verification === 'VERIFIED' && (
            <div className="area-confirm">
              <input
                id="attendance-edit-confirm"
                type="checkbox"
                checked={verifiedConfirm}
                disabled={busy}
                onChange={e => { setVerifiedConfirm(e.target.checked); setError(null) }}
              />
              <label htmlFor="attendance-edit-confirm">{c.verifiedConfirmLabel}</label>
            </div>
          )}

          <div className="review-actions">
            <a className="secondary action-link" href={`/attendance/${encodeURIComponent(r.id)}`}>{c.cancelAction}</a>
            <Button type="submit" className="primary" disabled={busy}>
              {busy ? <><span className="spinner" aria-hidden="true" />{c.savingEditButton}</> : r.verification === 'REJECTED' ? c.resubmitButton : c.saveEditButton}
            </Button>
          </div>
        </section>
      </form>
    )}
  </>
}
