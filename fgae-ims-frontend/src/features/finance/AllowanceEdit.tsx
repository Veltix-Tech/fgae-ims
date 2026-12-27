import { useEffect, useRef, useState, type FormEvent } from 'react'
import { allowanceService } from '@allowances-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import { membershipMoney } from '../membership/Membership'
import { formatEtbInput, parseEtbMinor } from '../../services/contracts/budgets'
import {
  allowanceCreateBlocked,
  validateAllowanceEdit,
  type AllowanceOptions,
  type AllowanceRecord,
  type AllowanceValidationBlock,
} from '../../services/contracts/allowances'
import { allowanceCopy } from './copy'

export function AllowanceEdit({
  record,
  options,
  reload,
}: {
  record: AllowanceRecord
  options: AllowanceOptions
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = allowanceCopy[locale]

  const [title, setTitle] = useState(record.title)
  const [projectId, setProjectId] = useState(record.projectId)
  const [budgetId, setBudgetId] = useState(record.budgetId ?? '')
  const [volunteerId, setVolunteerId] = useState(record.volunteerId)
  const [supervisorId, setSupervisorId] = useState(record.supervisorId)
  const [attendanceId, setAttendanceId] = useState(record.attendanceId ?? '')
  const [amountText, setAmountText] = useState(record.amountMinor !== null ? formatEtbInput(record.amountMinor) : '')
  const [notes, setNotes] = useState(record.notes)
  const [reason, setReason] = useState('')
  const [submitNow, setSubmitNow] = useState(record.state === 'RETURNED')

  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<AllowanceRecord | null>(null)

  const flight = useRef(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const baseline = JSON.stringify({
    title: record.title,
    projectId: record.projectId,
    budgetId: record.budgetId ?? '',
    volunteerId: record.volunteerId,
    supervisorId: record.supervisorId,
    attendanceId: record.attendanceId ?? '',
    amountText: record.amountMinor !== null ? formatEtbInput(record.amountMinor) : '',
    notes: record.notes,
    reason: '',
    submitNow: record.state === 'RETURNED',
  })
  const current = JSON.stringify({
    title,
    projectId,
    budgetId,
    volunteerId,
    supervisorId,
    attendanceId,
    amountText,
    notes,
    reason,
    submitNow,
  })
  const dirty = !saved && current !== baseline
  useUnsavedGuard(dirty, leave)

  const parsedMinor = parseEtbMinor(amountText)
  const projectBudgets = options.budgets.filter(b => b.projectId === projectId)
  const matchingBudget = (pid: string) =>
    options.budgets.find(b => b.projectId === pid && b.status === 'ACTIVE')?.id ??
    options.budgets.find(b => b.projectId === pid)?.id ??
    ''

  const titleValid = title.trim().length >= 3 && title.trim().length <= 120
  const amountValid = parsedMinor !== null && parsedMinor > 0
  const notesValid = notes.trim().length <= 500
  const reasonValid = reason.trim().length >= 5 && reason.trim().length <= 500
  const showErr = (k: string, valid: boolean) => !valid && (submitted || !!touched[k])
  const describe = (hintId: string, errId: string, show: boolean) => (show ? `${hintId} ${errId}` : hintId)

  const fieldIdFor = (block: AllowanceValidationBlock) => {
    if (block === 'invalidTitle') return 'allowance-edit-title'
    if (block === 'projectRequired') return 'allowance-edit-project'
    if (block === 'budgetRequired') return 'allowance-edit-budget'
    if (block === 'volunteerRequired') return 'allowance-edit-volunteer'
    if (block === 'supervisorRequired') return 'allowance-edit-supervisor'
    if (block === 'invalidAmount') return 'allowance-edit-amount'
    if (block === 'notesTooLong') return 'allowance-edit-notes'
    return 'allowance-edit-reason'
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setSubmitted(true)
    setFormError(null)
    setStaleConflict(false)

    const draft = {
      id: record.id,
      version: record.version,
      title: title.trim(),
      projectId,
      budgetId,
      volunteerId,
      supervisorId,
      attendanceId,
      amountMinor: parsedMinor,
      notes: notes.trim(),
      reason: reason.trim(),
      submitNow,
    }
    const blocked = allowanceCreateBlocked(draft) ?? (!reasonValid ? 'reasonRequired' : null)
    if (blocked) {
      setFormError(c[blocked as keyof typeof c] as string)
      document.getElementById(fieldIdFor(blocked))?.focus({ preventScroll: true })
      return
    }

    const sig = JSON.stringify(draft)
    if (!operation.current || operation.current.payload !== sig) {
      operation.current = { payload: sig, key: crypto.randomUUID() }
    }

    flight.current = true
    setBusy(true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller

    try {
      const res = await allowanceService.update(
        validateAllowanceEdit({
          ...draft,
          amountMinor: parsedMinor!,
          idempotencyKey: operation.current.key,
        }),
        controller.signal,
      )
      if (!controller.signal.aborted) {
        leave.current = true
        setSaved(res.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const key = organizationError(err)
        if (key === 'orgStale') {
          setStaleConflict(true)
          setFormError(c.staleConflictNote)
        } else {
          setFormError(key === 'homeSignInNote' ? '__session__' : t(key))
        }
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  if (saved) {
    return (
      <section className="application-card membership-saved" role="status">
        <h2 ref={heading} tabIndex={-1}>{c.savedEditHeading}</h2>
        <p>{c.savedEditBody}</p>
        <dl className="review-facts">
          <div><dt>{c.titleLabel}</dt><dd>{saved.title}</dd></div>
          <div><dt>{c.stateCol}</dt><dd>{c[saved.state]}</dd></div>
          {saved.amountMinor !== null && <div><dt>{c.amountCol}</dt><dd>{membershipMoney(saved.amountMinor, locale)}</dd></div>}
        </dl>
        <div className="review-actions">
          <a className="secondary action-link" href="/allowances">{c.backList}</a>
          <a className="primary action-link" href={`/allowances/${encodeURIComponent(saved.id)}`}>
            {c.viewDetailButton}
          </a>
        </div>
      </section>
    )
  }

  const titleErr = showErr('title', titleValid)
  const amountErr = showErr('amount', amountValid)
  const notesErr = showErr('notes', notesValid)
  const reasonErr = showErr('reason', reasonValid)

  return (
    <section className="application-card">
      <h2 id="allowance-edit-heading">{c.editTitle}</h2>
      <p className="step-intro">{c.editIntro}</p>

      {formError === '__session__' ? <SessionNotice /> : formError && (
        <div className="feedback error" role="alert">
          <p>{formError}</p>
          {staleConflict && (
            <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>
          )}
        </div>
      )}

      <form noValidate method="POST" onSubmit={e => void onSubmit(e)} aria-labelledby="allowance-edit-heading">
        <div className="field">
          <label htmlFor="allowance-edit-title">{c.titleLabel} <span aria-hidden="true">*</span></label>
          <span id="allowance-edit-title-help" className="field-hint">{c.titleHelp}</span>
          <input
            id="allowance-edit-title"
            name="title"
            type="text"
            required
            maxLength={120}
            value={title}
            aria-invalid={titleErr ? 'true' : 'false'}
            aria-describedby={describe('allowance-edit-title-help', 'allowance-edit-title-error', titleErr)}
            onBlur={() => setTouched(p => ({ ...p, title: true }))}
            onChange={e => { setTitle(e.target.value); setFormError(null) }}
          />
          {titleErr && <span id="allowance-edit-title-error" className="field-error">{c.invalidTitle}</span>}
        </div>

        <div className="finance-form-grid">
          <AccordionSelect
            id="allowance-edit-project"
            label={c.projectLabel}
            value={projectId}
            options={options.projects.map(p => ({ value: p.id, label: `${p.name} (${p.code})` }))}
            onChange={v => { setProjectId(v); setBudgetId(matchingBudget(v)); setFormError(null) }}
          />
          <AccordionSelect
            id="allowance-edit-budget"
            label={c.budgetLabel}
            value={budgetId}
            options={projectBudgets.map(b => ({
              value: b.id,
              label: `${b.title} (${b.code}) · ${membershipMoney(b.availableMinor, locale)}`,
            }))}
            onChange={v => { setBudgetId(v); setFormError(null) }}
          />
        </div>

        <div className="finance-form-grid">
          <AccordionSelect
            id="allowance-edit-volunteer"
            label={c.volunteerLabel}
            value={volunteerId}
            options={options.volunteers.map(v => ({ value: v.id, label: v.name }))}
            onChange={v => { setVolunteerId(v); setFormError(null) }}
          />
          <AccordionSelect
            id="allowance-edit-supervisor"
            label={c.supervisorLabel}
            value={supervisorId}
            options={options.supervisors.map(s => ({ value: s.id, label: s.name }))}
            onChange={v => { setSupervisorId(v); setFormError(null) }}
          />
        </div>

        <div className="finance-form-grid">
          <div className="field">
            <label htmlFor="allowance-edit-amount">{c.amountLabel} <span aria-hidden="true">*</span></label>
            <span id="allowance-edit-amount-help" className="field-hint">{c.amountHelp}</span>
            <input
              id="allowance-edit-amount"
              name="amount"
              type="text"
              inputMode="decimal"
              required
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={amountText}
              aria-invalid={amountErr ? 'true' : 'false'}
              aria-describedby={describe('allowance-edit-amount-help', 'allowance-edit-amount-error', amountErr)}
              onBlur={() => setTouched(p => ({ ...p, amount: true }))}
              onChange={e => { setAmountText(e.target.value); setFormError(null) }}
            />
            {amountErr && <span id="allowance-edit-amount-error" className="field-error">{c.invalidAmount}</span>}
          </div>

          <AccordionSelect
            id="allowance-edit-attendance"
            label={c.attendanceLabel}
            value={attendanceId}
            options={[
              { value: '', label: c.noneAttendance },
              ...options.attendances.map(a => ({ value: a.id, label: a.label })),
            ]}
            onChange={v => { setAttendanceId(v); setFormError(null) }}
          />
        </div>

        <div className="field">
          <label htmlFor="allowance-edit-notes">{c.notesLabel}</label>
          <span id="allowance-edit-notes-help" className="field-hint">{c.notesHelp}</span>
          <textarea
            id="allowance-edit-notes"
            name="notes"
            rows={3}
            maxLength={500}
            value={notes}
            aria-invalid={notesErr ? 'true' : 'false'}
            aria-describedby={describe('allowance-edit-notes-help', 'allowance-edit-notes-error', notesErr)}
            onBlur={() => setTouched(p => ({ ...p, notes: true }))}
            onChange={e => { setNotes(e.target.value); setFormError(null) }}
          />
          {notesErr && <span id="allowance-edit-notes-error" className="field-error">{c.notesTooLong}</span>}
        </div>

        <div className="field">
          <label htmlFor="allowance-edit-reason">{c.editReasonLabel} <span aria-hidden="true">*</span></label>
          <span id="allowance-edit-reason-help" className="field-hint">{c.editReasonHelp}</span>
          <textarea
            id="allowance-edit-reason"
            name="reason"
            rows={2}
            maxLength={500}
            required
            value={reason}
            aria-invalid={reasonErr ? 'true' : 'false'}
            aria-describedby={describe('allowance-edit-reason-help', 'allowance-edit-reason-error', reasonErr)}
            onBlur={() => setTouched(p => ({ ...p, reason: true }))}
            onChange={e => { setReason(e.target.value); setFormError(null) }}
          />
          {reasonErr && <span id="allowance-edit-reason-error" className="field-error">{c.reasonRequired}</span>}
        </div>

        <fieldset className="membership-category-fieldset">
          <legend>{c.submitModeLegend}</legend>
          <div className="membership-radio-grid">
            <label htmlFor="allowance-edit-mode-keep" className={`membership-radio-card${!submitNow ? ' is-selected' : ''}`}>
              <input
                id="allowance-edit-mode-keep"
                type="radio"
                name="editSubmitMode"
                checked={!submitNow}
                onChange={() => setSubmitNow(false)}
              />
              <span className="membership-radio-copy">
                <strong>{c.modeKeep}</strong>
                <span className="field-hint">{c.modeKeepHelp}</span>
              </span>
            </label>
            <label htmlFor="allowance-edit-mode-submit" className={`membership-radio-card${submitNow ? ' is-selected' : ''}`}>
              <input
                id="allowance-edit-mode-submit"
                type="radio"
                name="editSubmitMode"
                checked={submitNow}
                onChange={() => setSubmitNow(true)}
              />
              <span className="membership-radio-copy">
                <strong>{c.modeSubmit}</strong>
                <span className="field-hint">{c.modeSubmitHelp}</span>
              </span>
            </label>
          </div>
        </fieldset>

        <div className="review-actions">
          <a className="secondary action-link" href={`/allowances/${encodeURIComponent(record.id)}`}>{c.cancelAction}</a>
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.submittingEdit : submitNow ? c.submitEditSend : c.submitEditSave}
          </Button>
        </div>
      </form>
    </section>
  )
}
