import { useEffect, useRef, useState, type FormEvent } from 'react'
import { payoutService } from '@payouts-adapter'
import { Accordion } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { canReadAllowances } from '../../services/contracts/allowances'
import { canReadBudgets } from '../../services/contracts/budgets'
import { isGlobalAdmin } from '../../services/contracts/participant-overview'
import {
  payoutChannels,
  payoutDisburseBlocked,
  validatePayoutDisburse,
  type PayoutAttempt,
  type PayoutChannel,
  type PayoutDetail as PayoutDetailData,
  type PayoutRecord,
} from '../../services/contracts/payouts'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { payoutCopy } from './copy'

function storedKey(payoutId: string, serverKey: string | null): string {
  const storageKey = `fgae.payout.key:${payoutId}`
  if (serverKey) {
    try { sessionStorage.setItem(storageKey, serverKey) } catch { /* ignore storage restrictions */ }
    return serverKey
  }
  try {
    const existing = sessionStorage.getItem(storageKey)
    if (existing) return existing
  } catch { /* ignore */ }
  return ''
}

function saveKey(payoutId: string, key: string) {
  try { sessionStorage.setItem(`fgae.payout.key:${payoutId}`, key) } catch { /* ignore */ }
}

function clearKey(payoutId: string) {
  try { sessionStorage.removeItem(`fgae.payout.key:${payoutId}`) } catch { /* ignore */ }
}

export function PayoutDetail({
  detail,
  reload,
}: {
  detail: PayoutDetailData
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = payoutCopy[locale]
  const r = detail.record

  const [channel, setChannel] = useState<PayoutChannel>(r.lastChannel ?? 'BANK_TRANSFER')
  const [reference, setReference] = useState(r.lastReference ?? '')
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const [saved, setSaved] = useState<{ record: PayoutRecord; attempts: PayoutAttempt[] } | null>(null)

  const flight = useRef(false)
  const idempKey = useRef<string>(storedKey(r.id, r.activeIdempotencyKey))
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const currentRecord = saved?.record ?? r
  const attempts = [...(saved?.attempts ?? detail.attempts)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const canOpenAllowance = canReadAllowances(detail.identity)
  const canOpenBudget = !!currentRecord.budgetId && canReadBudgets(detail.identity)
  const adminOverride = isGlobalAdmin(detail.identity) && r.approvedBy === detail.identity.id
  const refValid = reference.trim().length >= 3 && reference.trim().length <= 80
  const reasonValid = adminOverride ? reason.trim().length >= 5 && reason.trim().length <= 500 : reason.trim().length <= 500

  async function onDisburse(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setSubmitted(true)
    setFormError(null)
    setStaleConflict(false)

    const draft = { channel, reference: reference.trim(), reason: reason.trim() }
    const blocked = payoutDisburseBlocked(draft, r, detail.identity)
    if (blocked) {
      if (blocked === 'referenceInvalid') {
        setFormError(c.referenceInvalid)
        document.getElementById('payout-reference')?.focus({ preventScroll: true })
      } else if (blocked === 'reasonRequired') {
        setFormError(c.reasonRequired)
        document.getElementById('payout-reason')?.focus({ preventScroll: true })
      } else if (blocked === 'notDisbursable') {
        setFormError(c.paidBody)
      } else {
        setFormError(t('mgrDeniedNote'))
      }
      return
    }

    if (!idempKey.current) {
      idempKey.current = crypto.randomUUID()
      saveKey(r.id, idempKey.current)
    }

    flight.current = true
    setBusy(true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller

    try {
      const res = await payoutService.disburse(
        validatePayoutDisburse({
          id: r.id,
          version: r.version,
          channel,
          reference: draft.reference,
          reason: draft.reason,
          idempotencyKey: idempKey.current,
        }),
        controller.signal,
      )
      if (!controller.signal.aborted) {
        if (res.record.state === 'PAID') clearKey(r.id)
        setSaved({ record: res.record, attempts: res.attempts })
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

  async function onReconcile() {
    if (flight.current) return
    flight.current = true
    setReconciling(true)
    setFormError(null)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const res = await payoutService.reconcile(currentRecord.id, controller.signal)
      if (!controller.signal.aborted) {
        if (res.record.state === 'PAID') clearKey(currentRecord.id)
        setSaved({ record: res.record, attempts: res.attempts })
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const key = organizationError(err)
        setFormError(key === 'homeSignInNote' ? '__session__' : t(key))
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setReconciling(false)
    }
  }

  const refErr = !refValid && (submitted || !!touched.reference)
  const reasonErr = !reasonValid && (submitted || !!touched.reason)
  const describe = (hintId: string, errId: string, show: boolean) => (show ? `${hintId} ${errId}` : hintId)

  return (
    <div className="membership-stack">
      {currentRecord.selfDisburseBlocked && currentRecord.state !== 'PAID' && (
        <div className="membership-notice" role="note">
          <h2>{c.selfDisburseTitle}</h2>
          <p>{c.selfDisburseBody}</p>
        </div>
      )}
      {!saved && currentRecord.state === 'FAILED' && (
        <div className="membership-notice" role="note">
          <h2>{c.failedBannerTitle}</h2>
          <p>{c.failedBannerBody}</p>
        </div>
      )}

      {saved && (
        <section className="application-card membership-saved" role="status">
          <h2 ref={heading} tabIndex={-1}>{c.savedDisburseHeading}</h2>
          <p>{c.savedDisburseBody}</p>
          <div className="review-actions">
            <a className="primary action-link" href="/payouts">{c.backList}</a>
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
            {canOpenAllowance && (
              <a className="secondary action-link" href={`/allowances/${encodeURIComponent(currentRecord.id)}`}>
                {c.openAllowance}
              </a>
            )}
            {canOpenBudget && (
              <a className="secondary action-link" href={`/budgets/${encodeURIComponent(currentRecord.budgetId!)}`}>
                {c.openBudget}
              </a>
            )}
          </div>
        </div>

        <dl className="review-facts activity-metrics finance-metrics">
          <div><dt>{c.amountCol}</dt><dd className="finance-available">{membershipMoney(currentRecord.amountMinor, locale)}</dd></div>
          <div><dt>{c.stateCol}</dt><dd>{c[currentRecord.state]}</dd></div>
          <div><dt>{c.recipientCol}</dt><dd>{currentRecord.volunteerName}</dd></div>
          <div><dt>{c.updatedCol}</dt><dd><time dateTime={currentRecord.updatedAt}>{projectDate(currentRecord.updatedAt, locale)}</time></dd></div>
        </dl>

        <h3>{c.summaryHeading}</h3>
        <dl className="review-facts">
          <div><dt>{c.approvedByLabel}</dt><dd>{currentRecord.approvedByName ?? '—'}</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{currentRecord.branchName}</dd></div>
          <div><dt>{c.areaLabel}</dt><dd>{currentRecord.areaName}</dd></div>
          {currentRecord.budgetCode && (
            <div><dt>{c.budgetLabel}</dt><dd>{currentRecord.budgetTitle} ({currentRecord.budgetCode})</dd></div>
          )}
          {currentRecord.activeIdempotencyKey && (
            <div><dt>{c.idempotencyLabel}</dt><dd>…{currentRecord.activeIdempotencyKey.slice(-10)}</dd></div>
          )}
        </dl>
      </section>

      {!saved && currentRecord.state === 'PAID' && (
        <section className="application-card">
          <h2>{c.paidHeading}</h2>
          <p>{c.paidBody}</p>
        </section>
      )}

      {!saved && currentRecord.state === 'PROCESSING' && (
        <section className="application-card">
          <h2>{c.reconcileHeading}</h2>
          <p>{c.reconcileBody}</p>
          {formError === '__session__' ? <SessionNotice /> : formError && (
            <div className="feedback error" role="alert"><p>{formError}</p></div>
          )}
          {currentRecord.canReconcile && (
            <div className="review-actions">
              <a className="secondary action-link" href="/payouts">{c.backList}</a>
              <Button className="primary" type="button" disabled={reconciling} onClick={() => void onReconcile()}>
                {reconciling ? c.reconcilingButton : c.reconcileButton}
              </Button>
            </div>
          )}
        </section>
      )}

      {!saved && currentRecord.canDisburse && (
        <section className="application-card" aria-labelledby="payout-disburse-heading">
          <h2 id="payout-disburse-heading">{c.disburseHeading}</h2>
          <p className="step-intro">{c.disburseIntro}</p>

          {formError === '__session__' ? <SessionNotice /> : formError && (
            <div className="feedback error" role="alert">
              <p>{formError}</p>
              {staleConflict && (
                <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>
              )}
            </div>
          )}

          <form noValidate method="POST" onSubmit={e => void onDisburse(e)} aria-labelledby="payout-disburse-heading">
            <fieldset className="membership-category-fieldset">
              <legend>{c.channelLegend}</legend>
              <div className="membership-radio-grid">
                {payoutChannels.map(opt => {
                  const selected = channel === opt
                  return (
                    <label key={opt} htmlFor={`payout-channel-${opt}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                      <input
                        id={`payout-channel-${opt}`}
                        type="radio"
                        name="payoutChannel"
                        value={opt}
                        checked={selected}
                        onChange={() => { setChannel(opt); setFormError(null) }}
                      />
                      <span className="membership-radio-copy">
                        <strong>{c[opt]}</strong>
                        <span className="field-hint">{c[`${opt}Help` as keyof typeof c]}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div className="field">
              <label htmlFor="payout-reference">{c.referenceLabel} <span aria-hidden="true">*</span></label>
              <span id="payout-reference-help" className="field-hint">{c.referenceHelp}</span>
              <input
                id="payout-reference"
                name="reference"
                type="text"
                required
                maxLength={80}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={reference}
                aria-invalid={refErr ? 'true' : 'false'}
                aria-describedby={describe('payout-reference-help', 'payout-reference-error', refErr)}
                onBlur={() => setTouched(p => ({ ...p, reference: true }))}
                onChange={e => { setReference(e.target.value); setFormError(null) }}
              />
              {refErr && <span id="payout-reference-error" className="field-error">{c.referenceInvalid}</span>}
            </div>

            <div className="field">
              <label htmlFor="payout-reason">
                {c.reasonLabel}
                {adminOverride && <> <span aria-hidden="true">*</span></>}
              </label>
              <span id="payout-reason-help" className="field-hint">
                {adminOverride ? c.reasonRequiredHelp : c.reasonOptionalHelp}
              </span>
              <textarea
                id="payout-reason"
                name="reason"
                rows={2}
                maxLength={500}
                required={adminOverride}
                value={reason}
                aria-invalid={reasonErr ? 'true' : 'false'}
                aria-describedby={describe('payout-reason-help', 'payout-reason-error', reasonErr)}
                onBlur={() => setTouched(p => ({ ...p, reason: true }))}
                onChange={e => { setReason(e.target.value); setFormError(null) }}
              />
              {reasonErr && <span id="payout-reason-error" className="field-error">{c.reasonRequired}</span>}
            </div>

            <div className="review-actions">
              <a className="secondary action-link" href="/payouts">{c.backList}</a>
              <Button className="primary" type="submit" disabled={busy}>
                {busy ? c.submittingDisburse : c.submitDisburse}
              </Button>
            </div>
          </form>
        </section>
      )}

      <section className="application-card project-sections">
        <Accordion
          id="payout-attempts"
          label={`${c.attemptsHeading} (${new Intl.NumberFormat(locale).format(attempts.length)})`}
          initialOpen
          scrollable
        >
          {attempts.length ? (
            <ul className="project-history-list review-history">
              {attempts.map(a => (
                <li key={a.id}>
                  <div className="project-history-head">
                    <div>
                      <strong>{c[a.status]}</strong>
                      {' · '}
                      <span>{c[a.channel]}</span>
                      {' · '}
                      <span>{a.reference}</span>
                      {' · '}
                      <span>{a.actorName}</span>
                      {a.overrideByAdmin && (
                        <>
                          {' '}
                          <span className="membership-review-pill" data-review="RETURNED">{c.adminOverrideBadge}</span>
                        </>
                      )}
                    </div>
                    <time dateTime={a.at}>{projectDate(a.at, locale)}</time>
                  </div>
                  {a.reason && <p>{a.reason}</p>}
                  <p className="field-hint">{c.idempotencyLabel}: …{a.idempotencySuffix}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">{c.noAttempts}</p>
          )}
        </Accordion>
      </section>
    </div>
  )
}
