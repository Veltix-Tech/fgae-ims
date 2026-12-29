import { useEffect, useRef, useState, type FormEvent } from 'react'
import { budgetService } from '@budgets-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import { membershipMoney } from '../membership/Membership'
import {
  budgetCreateBlocked,
  budgetEditBlocked,
  budgetEditNeedsConfirm,
  budgetStatuses,
  formatEtbInput,
  parseEtbMinor,
  validateBudgetCreate,
  validateBudgetEdit,
  type BudgetRecord,
  type BudgetStatus,
  type BudgetValidationBlock,
} from '../../services/contracts/budgets'
import { budgetCopy } from './copy'

interface FormOptions {
  projects: { id: string; name: string; code: string }[]
  branches: { id: string; name: string; areaId: string; areaName: string }[]
}

export function BudgetForm({
  mode,
  options,
  record,
  reload,
}: {
  mode: 'create' | 'edit'
  options: FormOptions
  record?: BudgetRecord
  reload?: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = budgetCopy[locale]
  const editing = mode === 'edit' && !!record

  const [code, setCode] = useState(record?.code ?? '')
  const [title, setTitle] = useState(record?.title ?? '')
  const [projectId, setProjectId] = useState(record?.projectId ?? options.projects[0]?.id ?? '')
  const [branchId, setBranchId] = useState(record?.branchId ?? options.branches[0]?.id ?? '')
  const [amountText, setAmountText] = useState(record ? formatEtbInput(record.allocatedMinor) : '')
  const [fiscalYear, setFiscalYear] = useState(record?.fiscalYear ?? String(new Date().getFullYear()))
  const [status, setStatus] = useState<BudgetStatus>(record?.status ?? 'ACTIVE')
  const [notes, setNotes] = useState(record?.notes ?? '')
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)

  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<BudgetRecord | null>(null)

  const flight = useRef(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const baseline = JSON.stringify({
    code: record?.code ?? '',
    title: record?.title ?? '',
    projectId: record?.projectId ?? options.projects[0]?.id ?? '',
    branchId: record?.branchId ?? options.branches[0]?.id ?? '',
    amountText: record ? formatEtbInput(record.allocatedMinor) : '',
    fiscalYear: record?.fiscalYear ?? String(new Date().getFullYear()),
    status: record?.status ?? 'ACTIVE',
    notes: record?.notes ?? '',
    reason: '',
  })
  const currentState = JSON.stringify({
    code,
    title,
    projectId,
    branchId,
    amountText,
    fiscalYear,
    status,
    notes,
    reason,
  })
  const dirty = !saved && currentState !== baseline
  useUnsavedGuard(dirty, leave)

  const parsedMinor = parseEtbMinor(amountText)
  const needsConfirm = editing && parsedMinor !== null && budgetEditNeedsConfirm(record, { status, allocatedMinor: parsedMinor })

  const codeValid = /^[A-Z0-9][A-Z0-9-]{2,23}$/.test(code.trim().toUpperCase())
  const titleValid = title.trim().length >= 3 && title.trim().length <= 120
  const yearNum = Number(fiscalYear.trim())
  const yearValid = /^\d{4}$/.test(fiscalYear.trim()) && yearNum >= 2000 && yearNum <= 2100
  const amountValid = parsedMinor !== null && parsedMinor > 0 && (!editing || parsedMinor >= record.committedMinor)
  const notesValid = notes.trim().length <= 500
  const reasonValid = editing ? reason.trim().length >= 5 && reason.trim().length <= 500 : reason.trim().length <= 500

  const showFieldError = (key: string, valid: boolean) => !valid && (submitted || !!touched[key])
  const errorMessage = (block: BudgetValidationBlock) => {
    if (!block) return ''
    if (block === 'invalidStatus') return c.invalidStatus
    if (block === 'confirmRequired') return c.confirmRequiredError
    return c[block as keyof typeof c] as string
  }
  const fieldIdFor = (block: BudgetValidationBlock) => {
    if (block === 'invalidCode') return 'budget-code'
    if (block === 'invalidTitle') return 'budget-title'
    if (block === 'projectRequired') return 'budget-project'
    if (block === 'branchRequired') return 'budget-branch'
    if (block === 'invalidAmount' || block === 'belowCommitted') return 'budget-amount'
    if (block === 'invalidYear') return 'budget-year'
    if (block === 'notesTooLong') return 'budget-notes'
    if (block === 'reasonRequired') return 'budget-reason'
    if (block === 'confirmRequired') return 'budget-edit-confirm'
    return 'budget-code'
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setSubmitted(true)
    setFormError(null)
    setStaleConflict(false)

    const draft = {
      code: code.trim().toUpperCase(),
      title: title.trim(),
      projectId,
      branchId,
      allocatedMinor: parsedMinor,
      fiscalYear: fiscalYear.trim(),
      notes: notes.trim(),
      reason: reason.trim(),
    }

    const blocked = editing
      ? budgetEditBlocked({ ...draft, status }, record, confirmed)
      : budgetCreateBlocked(draft)

    if (blocked) {
      setFormError(errorMessage(blocked))
      document.getElementById(fieldIdFor(blocked))?.focus({ preventScroll: true })
      return
    }

    const sig = JSON.stringify(editing ? { ...draft, id: record.id, version: record.version, status } : draft)
    if (!operation.current || operation.current.payload !== sig) {
      operation.current = { payload: sig, key: crypto.randomUUID() }
    }

    flight.current = true
    setBusy(true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller

    try {
      const res = editing
        ? await budgetService.update(
            validateBudgetEdit({
              ...draft,
              allocatedMinor: parsedMinor!,
              id: record.id,
              version: record.version,
              status,
              idempotencyKey: operation.current.key,
            }),
            controller.signal,
          )
        : await budgetService.create(
            validateBudgetCreate({
              ...draft,
              allocatedMinor: parsedMinor!,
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
          if (editing) {
            setStaleConflict(true)
            setFormError(c.staleConflictNote)
          } else {
            setFormError(c.duplicateCodeError)
          }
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
        <h2 ref={heading} tabIndex={-1}>{editing ? c.savedEditHeading : c.savedCreateHeading}</h2>
        <p>{editing ? c.savedEditBody : c.savedCreateBody}</p>
        <dl className="review-facts">
          <div><dt>{c.codeLabel}</dt><dd>{saved.code}</dd></div>
          <div><dt>{c.allocatedCol}</dt><dd>{membershipMoney(saved.allocatedMinor, locale)}</dd></div>
          <div><dt>{c.availableCol}</dt><dd>{membershipMoney(saved.availableMinor, locale)}</dd></div>
          <div><dt>{c.statusCol}</dt><dd>{c[saved.status]}</dd></div>
        </dl>
        <div className="review-actions">
          <a className="secondary action-link" href="/budgets">{c.backList}</a>
          <a className="primary action-link" href={`/budgets/${encodeURIComponent(saved.id)}`}>
            {c.viewDetailButton}
          </a>
        </div>
      </section>
    )
  }

  const branchOptions = options.branches.map(b => ({ value: b.id, label: `${b.name} (${b.areaName})` }))
  if (editing && !branchOptions.some(b => b.value === record.branchId)) {
    branchOptions.unshift({ value: record.branchId, label: `${record.branchName} (${record.areaName})` })
  }

  const codeErr = showFieldError('code', codeValid)
  const titleErr = showFieldError('title', titleValid)
  const amountErr = showFieldError('amount', amountValid)
  const yearErr = showFieldError('year', yearValid)
  const notesErr = showFieldError('notes', notesValid)
  const reasonErr = showFieldError('reason', reasonValid)
  const confirmErr = needsConfirm && submitted && !confirmed

  const describe = (hintId: string, errId: string, show: boolean) => (show ? `${hintId} ${errId}` : hintId)

  return (
    <section className="application-card">
      <h2 id="budget-form-heading">{editing ? c.editTitle : c.createTitle}</h2>
      <p className="step-intro">{editing ? c.committedLockedNote : c.createIntro}</p>

      {editing && (
        <dl className="review-facts activity-metrics finance-metrics">
          <div><dt>{c.allocatedCol}</dt><dd>{membershipMoney(record.allocatedMinor, locale)}</dd></div>
          <div><dt>{c.committedCol}</dt><dd>{membershipMoney(record.committedMinor, locale)}</dd></div>
          <div><dt>{c.availableCol}</dt><dd className="finance-available">{membershipMoney(record.availableMinor, locale)}</dd></div>
          <div><dt>{c.statusCol}</dt><dd>{c[record.status]}</dd></div>
        </dl>
      )}

      {formError === '__session__' ? <SessionNotice /> : formError && (
        <div className="feedback error" role="alert">
          <p>{formError}</p>
          {staleConflict && reload && (
            <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>
          )}
        </div>
      )}

      <form noValidate method="POST" onSubmit={e => void onSubmit(e)} aria-labelledby="budget-form-heading">
        <div className="finance-form-grid">
          <div className="field">
            <label htmlFor="budget-code">{c.codeLabel} <span aria-hidden="true">*</span></label>
            <span id="budget-code-help" className="field-hint">{c.codeHelp}</span>
            <input
              id="budget-code"
              name="code"
              type="text"
              required
              maxLength={24}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={code}
              aria-invalid={codeErr ? 'true' : 'false'}
              aria-describedby={describe('budget-code-help', 'budget-code-error', codeErr)}
              onBlur={() => setTouched(prev => ({ ...prev, code: true }))}
              onChange={e => { setCode(e.target.value); setFormError(null) }}
            />
            {codeErr && <span id="budget-code-error" className="field-error">{c.invalidCode}</span>}
          </div>

          <div className="field">
            <label htmlFor="budget-year">{c.yearLabel} <span aria-hidden="true">*</span></label>
            <span id="budget-year-help" className="field-hint">{c.yearHelp}</span>
            <input
              id="budget-year"
              name="fiscalYear"
              type="text"
              inputMode="numeric"
              required
              maxLength={4}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={fiscalYear}
              aria-invalid={yearErr ? 'true' : 'false'}
              aria-describedby={describe('budget-year-help', 'budget-year-error', yearErr)}
              onBlur={() => setTouched(prev => ({ ...prev, year: true }))}
              onChange={e => { setFiscalYear(e.target.value); setFormError(null) }}
            />
            {yearErr && <span id="budget-year-error" className="field-error">{c.invalidYear}</span>}
          </div>
        </div>

        <div className="field">
          <label htmlFor="budget-title">{c.titleLabel} <span aria-hidden="true">*</span></label>
          <span id="budget-title-help" className="field-hint">{c.titleHelp}</span>
          <input
            id="budget-title"
            name="title"
            type="text"
            required
            maxLength={120}
            value={title}
            aria-invalid={titleErr ? 'true' : 'false'}
            aria-describedby={describe('budget-title-help', 'budget-title-error', titleErr)}
            onBlur={() => setTouched(prev => ({ ...prev, title: true }))}
            onChange={e => { setTitle(e.target.value); setFormError(null) }}
          />
          {titleErr && <span id="budget-title-error" className="field-error">{c.invalidTitle}</span>}
        </div>

        <div className="finance-form-grid">
          <AccordionSelect
            id="budget-project"
            label={c.projectLabel}
            value={projectId}
            options={options.projects.map(p => ({ value: p.id, label: `${p.name} (${p.code})` }))}
            onChange={v => { setProjectId(v); setFormError(null) }}
          />
          <AccordionSelect
            id="budget-branch"
            label={c.branchLabel}
            value={branchId}
            options={branchOptions}
            onChange={v => { setBranchId(v); setFormError(null) }}
          />
        </div>

        <div className="field">
          <label htmlFor="budget-amount">{c.amountLabel} <span aria-hidden="true">*</span></label>
          <span id="budget-amount-help" className="field-hint">{c.amountHelp}</span>
          <input
            id="budget-amount"
            name="amount"
            type="text"
            inputMode="decimal"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={amountText}
            aria-invalid={amountErr ? 'true' : 'false'}
            aria-describedby={describe('budget-amount-help', 'budget-amount-error', amountErr)}
            onBlur={() => setTouched(prev => ({ ...prev, amount: true }))}
            onChange={e => { setAmountText(e.target.value); setConfirmed(false); setFormError(null) }}
          />
          {amountErr && (
            <span id="budget-amount-error" className="field-error">
              {parsedMinor !== null && editing && parsedMinor < record.committedMinor ? c.belowCommitted : c.invalidAmount}
            </span>
          )}
        </div>

        {editing && (
          <fieldset className="membership-category-fieldset">
            <legend>{c.statusLegend}</legend>
            <div className="membership-radio-grid">
              {budgetStatuses.map(option => {
                const selected = status === option
                const help =
                  option === 'ACTIVE'
                    ? c.statusActiveHelp
                    : option === 'FROZEN'
                      ? c.statusFrozenHelp
                      : c.statusClosedHelp
                return (
                  <label key={option} htmlFor={`budget-status-${option}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                    <input
                      id={`budget-status-${option}`}
                      type="radio"
                      name="budgetStatus"
                      value={option}
                      checked={selected}
                      onChange={() => { setStatus(option); setConfirmed(false); setFormError(null) }}
                    />
                    <span className="membership-radio-copy">
                      <strong>{c[option]}</strong>
                      <span className="field-hint">{help}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        )}

        <div className="field">
          <label htmlFor="budget-notes">{c.notesLabel}</label>
          <span id="budget-notes-help" className="field-hint">{c.notesHelp}</span>
          <textarea
            id="budget-notes"
            name="notes"
            rows={3}
            maxLength={500}
            value={notes}
            aria-invalid={notesErr ? 'true' : 'false'}
            aria-describedby={describe('budget-notes-help', 'budget-notes-error', notesErr)}
            onBlur={() => setTouched(prev => ({ ...prev, notes: true }))}
            onChange={e => { setNotes(e.target.value); setFormError(null) }}
          />
          {notesErr && <span id="budget-notes-error" className="field-error">{c.notesTooLong}</span>}
        </div>

        <div className="field">
          <label htmlFor="budget-reason">
            {editing ? c.reasonEditLabel : c.reasonCreateLabel}
            {editing && <> <span aria-hidden="true">*</span></>}
          </label>
          <span id="budget-reason-help" className="field-hint">
            {editing ? c.reasonEditHelp : c.reasonCreateHelp}
          </span>
          <textarea
            id="budget-reason"
            name="reason"
            rows={2}
            maxLength={500}
            required={editing}
            value={reason}
            aria-invalid={reasonErr ? 'true' : 'false'}
            aria-describedby={describe('budget-reason-help', 'budget-reason-error', reasonErr)}
            onBlur={() => setTouched(prev => ({ ...prev, reason: true }))}
            onChange={e => { setReason(e.target.value); setFormError(null) }}
          />
          {reasonErr && <span id="budget-reason-error" className="field-error">{c.reasonRequired}</span>}
        </div>

        {needsConfirm && (
          <div className="field membership-ack-field">
            <label className="membership-checkbox-label" htmlFor="budget-edit-confirm">
              <input
                id="budget-edit-confirm"
                name="confirmSensitive"
                type="checkbox"
                checked={confirmed}
                aria-invalid={confirmErr ? 'true' : 'false'}
                aria-describedby={confirmErr ? 'budget-confirm-error' : undefined}
                onChange={e => { setConfirmed(e.target.checked); setFormError(null) }}
              />
              <span>{c.confirmSensitiveLabel}</span>
            </label>
            {confirmErr && <span id="budget-confirm-error" className="field-error">{c.confirmRequiredError}</span>}
          </div>
        )}

        <div className="review-actions">
          <a
            className="secondary action-link"
            href={editing ? `/budgets/${encodeURIComponent(record.id)}` : '/budgets'}
          >
            {c.cancelAction}
          </a>
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? (editing ? c.submittingEdit : c.submittingCreate) : (editing ? c.submitEdit : c.submitCreate)}
          </Button>
        </div>
      </form>
    </section>
  )
}
