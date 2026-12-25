import { useEffect, useRef, useState, type FormEvent } from 'react'
import { allowanceService } from '@allowances-adapter'
import { Accordion } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { canReadAttendance } from '../../services/contracts/attendance'
import { canReadBudgets } from '../../services/contracts/budgets'
import { canReadPayouts } from '../../services/contracts/payouts'
import { isGlobalAdmin } from '../../services/contracts/participant-overview'
import {
  allowanceDecisionBlocked,
  canEditAllowanceRecord,
  validateAllowanceDecision,
  type AllowanceDecisionAction,
  type AllowanceDetail as AllowanceDetailData,
  type AllowanceHistoryEntry,
  type AllowanceRecord,
} from '../../services/contracts/allowances'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { allowanceCopy } from './copy'

export function AllowanceDetail({
  detail,
  reload,
}: {
  detail: AllowanceDetailData
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = allowanceCopy[locale]
  const r = detail.record
  const [action, setAction] = useState<AllowanceDecisionAction | null>(() => r.allowedActions[0] ?? null)
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<{ record: AllowanceRecord; history: AllowanceHistoryEntry[] } | null>(null)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const currentRecord = saved?.record ?? r
  const history = [...(saved?.history ?? detail.history)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const canOpenBudget = !!currentRecord.budgetId && canReadBudgets(detail.identity)
  const canOpenAttendance = !!currentRecord.attendanceId && canReadAttendance(detail.identity)
  const canEdit = canEditAllowanceRecord(detail.identity, currentRecord)
  const canOpenPayout =
    canReadPayouts(detail.identity) &&
    ['APPROVED', 'PROCESSING', 'PAID', 'FAILED'].includes(currentRecord.state)
  const selectedAction = action ?? r.allowedActions[0] ?? null
  const needsReason =
    !!selectedAction &&
    (selectedAction === 'RETURN' ||
      selectedAction === 'CANCEL' ||
      (selectedAction === 'APPROVE' && isGlobalAdmin(detail.identity) && r.createdBy === detail.identity.id))
  const reasonInvalid = needsReason && (reason.trim().length < 5 || reason.trim().length > 500)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (flight.current || !selectedAction) return
    setTouched(true)
    setFormError(null)
    setStaleConflict(false)

    const draft = { id: r.id, version: r.version, action: selectedAction, reason: reason.trim() }
    const blocked = allowanceDecisionBlocked({ action: selectedAction, reason: draft.reason }, r, detail.identity)
    if (blocked) {
      setFormError(blocked === 'forbidden' ? t('mgrDeniedNote') : c.reasonRequired)
      if (blocked === 'reasonRequired') document.getElementById('allowance-reason')?.focus({ preventScroll: true })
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
      const res = await allowanceService.decide(
        validateAllowanceDecision({ ...draft, idempotencyKey: operation.current.key }),
        controller.signal,
      )
      if (!controller.signal.aborted) {
        setSaved({ record: res.record, history: res.history })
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

  const labelForAction = (act: AllowanceHistoryEntry['action']) =>
    c[`action${act}` as keyof typeof c] as string

  return (
    <div className="membership-stack">
      {currentRecord.selfApprovalBlocked && (
        <div className="membership-notice" role="note">
          <h2>{c.selfApprovalTitle}</h2>
          <p>{c.selfApprovalBody}</p>
        </div>
      )}
      {currentRecord.selfDisburseBlocked && (
        <div className="membership-notice membership-notice-info" role="note">
          <h2>{c.selfDisburseTitle}</h2>
          <p>{c.selfDisburseBody}</p>
        </div>
      )}

      {saved && (
        <section className="application-card membership-saved" role="status">
          <h2 ref={heading} tabIndex={-1}>{c.savedDecisionHeading}</h2>
          <p>{c.savedDecisionBody}</p>
          <div className="review-actions">
            <a className="primary action-link" href="/allowances">{c.backList}</a>
          </div>
        </section>
      )}

      <section className="application-card">
        <div className="directory-toolbar activity-detail-toolbar">
          <div className="directory-toolbar-heading">
            <div className="project-heading">
              <h2>{currentRecord.title}</h2>
              <span className="facility-status" data-state={currentRecord.state}><span aria-hidden="true" />{c[currentRecord.state]}</span>
            </div>
            <p className="field-hint">{currentRecord.projectName} · {currentRecord.branchName}</p>
          </div>
          <div className="activity-detail-actions">
            {canOpenAttendance && (
              <a className="secondary action-link" href={`/attendance/${encodeURIComponent(currentRecord.attendanceId!)}`}>
                {c.openAttendance}
              </a>
            )}
            {canOpenBudget && (
              <a className="secondary action-link" href={`/budgets/${encodeURIComponent(currentRecord.budgetId!)}`}>
                {c.openBudget}
              </a>
            )}
            {canEdit && (
              <a className="primary action-link" href={`/allowances/${encodeURIComponent(currentRecord.id)}/edit`}>
                {c.editButton}
              </a>
            )}
            {canOpenPayout && (
              <a className="primary action-link" href={`/payouts/${encodeURIComponent(currentRecord.id)}`}>
                {c.openPayout}
              </a>
            )}
          </div>
        </div>

        <dl className="review-facts activity-metrics finance-metrics">
          <div>
            <dt>{c.amountCol}</dt>
            <dd className="finance-available">
              {detail.amountsVisible && currentRecord.amountMinor !== null
                ? membershipMoney(currentRecord.amountMinor, locale)
                : c.amountHidden}
            </dd>
          </div>
          <div><dt>{c.stateCol}</dt><dd>{c[currentRecord.state]}</dd></div>
          <div>
            <dt>{c.budgetAvailableLabel}</dt>
            <dd>
              {detail.amountsVisible && currentRecord.budgetAvailableMinor !== null
                ? membershipMoney(currentRecord.budgetAvailableMinor, locale)
                : c.amountHidden}
            </dd>
          </div>
          <div><dt>{c.updatedCol}</dt><dd><time dateTime={currentRecord.updatedAt}>{projectDate(currentRecord.updatedAt, locale)}</time></dd></div>
        </dl>

        <h3>{c.summaryHeading}</h3>
        <dl className="review-facts">
          <div><dt>{c.volunteerLabel}</dt><dd>{currentRecord.volunteerName}</dd></div>
          <div><dt>{c.supervisorLabel}</dt><dd>{currentRecord.supervisorName}</dd></div>
          <div><dt>{c.createdByLabel}</dt><dd>{currentRecord.createdByName}</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{currentRecord.branchName}</dd></div>
          <div><dt>{c.areaLabel}</dt><dd>{currentRecord.areaName}</dd></div>
          <div>
            <dt>{c.evidenceLabel}</dt>
            <dd>{currentRecord.attendanceLabel ?? c.noEvidenceLinked}</dd>
          </div>
          {currentRecord.notes && <div className="project-description"><dt>{c.notesLabel}</dt><dd>{currentRecord.notes}</dd></div>}
        </dl>

        {(currentRecord.state === 'APPROVED' || currentRecord.state === 'PROCESSING' || currentRecord.state === 'PAID' || currentRecord.state === 'FAILED') && (
          <p className="workspace-footnote">{c.payoutDeferredNote}</p>
        )}
        {(currentRecord.state === 'DRAFT' || currentRecord.state === 'RETURNED') && (
          <p className="workspace-footnote">{c.editDeferredNote}</p>
        )}
      </section>

      {!saved && r.allowedActions.length > 0 && selectedAction && (
        <section className="application-card" aria-labelledby="allowance-decision-heading">
          <h2 id="allowance-decision-heading">{c.decisionHeading}</h2>
          <p className="step-intro">{c.decisionIntro}</p>

          {formError === '__session__' ? <SessionNotice /> : formError && (
            <div className="feedback error" role="alert">
              <p>{formError}</p>
              {staleConflict && (
                <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>
              )}
            </div>
          )}

          <form noValidate method="POST" onSubmit={e => void onSubmit(e)} aria-labelledby="allowance-decision-heading">
            <fieldset className="membership-category-fieldset">
              <legend>{c.decisionLegend}</legend>
              <div className="membership-radio-grid">
                {r.allowedActions.map(option => {
                  const selected = selectedAction === option
                  const title = c[`action${option}` as keyof typeof c] as string
                  const help = c[`action${option}Help` as keyof typeof c] as string
                  return (
                    <label key={option} htmlFor={`allowance-action-${option}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                      <input
                        id={`allowance-action-${option}`}
                        type="radio"
                        name="allowanceAction"
                        value={option}
                        checked={selected}
                        onChange={() => { setAction(option); setFormError(null) }}
                      />
                      <span className="membership-radio-copy">
                        <strong>{title}</strong>
                        <span className="field-hint">{help}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div className="field">
              <label htmlFor="allowance-reason">
                {c.reasonLabel}
                {needsReason && <> <span aria-hidden="true">*</span></>}
              </label>
              <span id="allowance-reason-help" className="field-hint">
                {needsReason ? c.reasonRequiredHelp : c.reasonOptionalHelp}
              </span>
              <textarea
                id="allowance-reason"
                name="reason"
                rows={3}
                maxLength={500}
                required={needsReason}
                value={reason}
                aria-invalid={touched && reasonInvalid ? 'true' : 'false'}
                aria-describedby={touched && reasonInvalid ? 'allowance-reason-help allowance-reason-error' : 'allowance-reason-help'}
                onBlur={() => setTouched(true)}
                onChange={e => { setReason(e.target.value); setFormError(null) }}
              />
              {touched && reasonInvalid && (
                <span id="allowance-reason-error" className="field-error">{c.reasonRequired}</span>
              )}
            </div>

            <div className="review-actions">
              <a className="secondary action-link" href="/allowances">{c.cancelAction}</a>
              <Button className="primary" type="submit" disabled={busy}>
                {busy ? c.submittingDecision : c.submitDecision}
              </Button>
            </div>
          </form>
        </section>
      )}

      <section className="application-card project-sections">
        <Accordion
          id="allowance-history"
          label={`${c.historyHeading} (${new Intl.NumberFormat(locale).format(history.length)})`}
          initialOpen
          scrollable
        >
          {history.length ? (
            <ul className="project-history-list review-history">
              {history.map(h => (
                <li key={h.id}>
                  <div className="project-history-head">
                    <div>
                      <strong>{labelForAction(h.action)}</strong>
                      {' · '}
                      <span>{h.actorName}</span>
                      {' · '}
                      <span>{c[h.state]}</span>
                      {h.overrideByAdmin && (
                        <>
                          {' '}
                          <span className="membership-review-pill" data-review="RETURNED">{c.adminOverrideBadge}</span>
                        </>
                      )}
                    </div>
                    <time dateTime={h.at}>{projectDate(h.at, locale)}</time>
                  </div>
                  {h.reason && <p>{h.reason}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">{c.noHistory}</p>
          )}
        </Accordion>
      </section>
    </div>
  )
}
