import { useEffect, useRef, useState, type FormEvent } from 'react'
import { allowanceService } from '@allowances-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import { membershipMoney } from '../membership/Membership'
import { parseEtbMinor } from '../../services/contracts/budgets'
import {
  allowanceCreateBlocked,
  validateAllowanceCreate,
  type AllowanceOptions,
  type AllowanceRecord,
  type AllowanceValidationBlock,
} from '../../services/contracts/allowances'
import { allowanceCopy } from './copy'

export function AllowanceCreate({ options }: { options: AllowanceOptions }) {
  const { locale, t } = useLocale()
  const c = allowanceCopy[locale]

  const firstProject = options.projects[0]?.id ?? ''
  const matchingBudget = (pid: string) =>
    options.budgets.find(b => b.projectId === pid && b.status === 'ACTIVE')?.id ??
    options.budgets.find(b => b.projectId === pid)?.id ??
    ''

  const [title, setTitle] = useState('')
  const [projectId, setProjectId] = useState(firstProject)
  const [budgetId, setBudgetId] = useState(() => matchingBudget(firstProject))
  const [volunteerId, setVolunteerId] = useState(options.volunteers[0]?.id ?? '')
  const [supervisorId, setSupervisorId] = useState(options.supervisors[0]?.id ?? '')
  const [attendanceId, setAttendanceId] = useState('')
  const [amountText, setAmountText] = useState('')
  const [notes, setNotes] = useState('')
  const [submitNow, setSubmitNow] = useState(false)

  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<AllowanceRecord | null>(null)

  const flight = useRef(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const baseline = JSON.stringify({
    title: '',
    projectId: firstProject,
    budgetId: matchingBudget(firstProject),
    volunteerId: options.volunteers[0]?.id ?? '',
    supervisorId: options.supervisors[0]?.id ?? '',
    attendanceId: '',
    amountText: '',
    notes: '',
    submitNow: false,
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
    submitNow,
  })
  const dirty = !saved && current !== baseline
  useUnsavedGuard(dirty, leave)

  const parsedMinor = parseEtbMinor(amountText)
  const projectBudgets = options.budgets.filter(b => b.projectId === projectId)

  const titleValid = title.trim().length >= 3 && title.trim().length <= 120
  const amountValid = parsedMinor !== null && parsedMinor > 0
  const notesValid = notes.trim().length <= 500
  const showFieldError = (k: string, valid: boolean) => !valid && (submitted || !!touched[k])
  const describe = (hintId: string, errId: string, show: boolean) => (show ? `${hintId} ${errId}` : hintId)

  const fieldIdFor = (block: AllowanceValidationBlock) => {
    if (block === 'invalidTitle') return 'allowance-title'
    if (block === 'projectRequired') return 'allowance-project'
    if (block === 'budgetRequired') return 'allowance-budget'
    if (block === 'volunteerRequired') return 'allowance-volunteer'
    if (block === 'supervisorRequired') return 'allowance-supervisor'
    if (block === 'invalidAmount') return 'allowance-amount'
    if (block === 'notesTooLong') return 'allowance-notes'
    return 'allowance-title'
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setSubmitted(true)
    setFormError(null)

    const draft = {
      title: title.trim(),
      projectId,
      budgetId,
      volunteerId,
      supervisorId,
      attendanceId,
      amountMinor: parsedMinor,
      notes: notes.trim(),
      submitNow,
    }
    const blocked = allowanceCreateBlocked(draft)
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
      const res = await allowanceService.create(
        validateAllowanceCreate({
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
        setFormError(key === 'homeSignInNote' ? '__session__' : t(key))
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  if (saved) {
    return (
      <section className="application-card membership-saved" role="status">
        <h2 ref={heading} tabIndex={-1}>{c.savedCreateHeading}</h2>
        <p>{c.savedCreateBody}</p>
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

  const titleErr = showFieldError('title', titleValid)
  const amountErr = showFieldError('amount', amountValid)
  const notesErr = showFieldError('notes', notesValid)

  return (
    <section className="application-card">
      <h2 id="allowance-create-heading">{c.createTitle}</h2>
      <p className="step-intro">{c.createIntro}</p>

      {formError === '__session__' ? <SessionNotice /> : formError && (
        <div className="feedback error" role="alert"><p>{formError}</p></div>
      )}

      <form noValidate method="POST" onSubmit={e => void onSubmit(e)} aria-labelledby="allowance-create-heading">
        <div className="field">
          <label htmlFor="allowance-title">{c.titleLabel} <span aria-hidden="true">*</span></label>
          <span id="allowance-title-help" className="field-hint">{c.titleHelp}</span>
          <input
            id="allowance-title"
            name="title"
            type="text"
            required
            maxLength={120}
            value={title}
            aria-invalid={titleErr ? 'true' : 'false'}
            aria-describedby={describe('allowance-title-help', 'allowance-title-error', titleErr)}
            onBlur={() => setTouched(p => ({ ...p, title: true }))}
            onChange={e => { setTitle(e.target.value); setFormError(null) }}
          />
          {titleErr && <span id="allowance-title-error" className="field-error">{c.invalidTitle}</span>}
        </div>

        <div className="finance-form-grid">
          <AccordionSelect
            id="allowance-project"
            label={c.projectLabel}
            value={projectId}
            options={options.projects.map(p => ({ value: p.id, label: `${p.name} (${p.code})` }))}
            onChange={v => { setProjectId(v); setBudgetId(matchingBudget(v)); setFormError(null) }}
          />
          <AccordionSelect
            id="allowance-budget"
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
            id="allowance-volunteer"
            label={c.volunteerLabel}
            value={volunteerId}
            options={options.volunteers.map(v => ({ value: v.id, label: v.name }))}
            onChange={v => { setVolunteerId(v); setFormError(null) }}
          />
          <AccordionSelect
            id="allowance-supervisor"
            label={c.supervisorLabel}
            value={supervisorId}
            options={options.supervisors.map(s => ({ value: s.id, label: s.name }))}
            onChange={v => { setSupervisorId(v); setFormError(null) }}
          />
        </div>

        <div className="finance-form-grid">
          <div className="field">
            <label htmlFor="allowance-amount">{c.amountLabel} <span aria-hidden="true">*</span></label>
            <span id="allowance-amount-help" className="field-hint">{c.amountHelp}</span>
            <input
              id="allowance-amount"
              name="amount"
              type="text"
              inputMode="decimal"
              required
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={amountText}
              aria-invalid={amountErr ? 'true' : 'false'}
              aria-describedby={describe('allowance-amount-help', 'allowance-amount-error', amountErr)}
              onBlur={() => setTouched(p => ({ ...p, amount: true }))}
              onChange={e => { setAmountText(e.target.value); setFormError(null) }}
            />
            {amountErr && <span id="allowance-amount-error" className="field-error">{c.invalidAmount}</span>}
          </div>

          <AccordionSelect
            id="allowance-attendance"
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
          <label htmlFor="allowance-notes">{c.notesLabel}</label>
          <span id="allowance-notes-help" className="field-hint">{c.notesHelp}</span>
          <textarea
            id="allowance-notes"
            name="notes"
            rows={3}
            maxLength={500}
            value={notes}
            aria-invalid={notesErr ? 'true' : 'false'}
            aria-describedby={describe('allowance-notes-help', 'allowance-notes-error', notesErr)}
            onBlur={() => setTouched(p => ({ ...p, notes: true }))}
            onChange={e => { setNotes(e.target.value); setFormError(null) }}
          />
          {notesErr && <span id="allowance-notes-error" className="field-error">{c.notesTooLong}</span>}
        </div>

        <fieldset className="membership-category-fieldset">
          <legend>{c.submitModeLegend}</legend>
          <div className="membership-radio-grid">
            <label htmlFor="allowance-mode-draft" className={`membership-radio-card${!submitNow ? ' is-selected' : ''}`}>
              <input
                id="allowance-mode-draft"
                type="radio"
                name="submitMode"
                checked={!submitNow}
                onChange={() => setSubmitNow(false)}
              />
              <span className="membership-radio-copy">
                <strong>{c.modeDraft}</strong>
                <span className="field-hint">{c.modeDraftHelp}</span>
              </span>
            </label>
            <label htmlFor="allowance-mode-submit" className={`membership-radio-card${submitNow ? ' is-selected' : ''}`}>
              <input
                id="allowance-mode-submit"
                type="radio"
                name="submitMode"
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
          <a className="secondary action-link" href="/allowances">{c.cancelAction}</a>
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.submittingCreate : submitNow ? c.submitCreateSend : c.submitCreateDraft}
          </Button>
        </div>
      </form>
    </section>
  )
}
