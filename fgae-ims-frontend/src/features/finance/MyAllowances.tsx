import { Fragment, useCallback, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { volunteerExtrasService } from '@volunteer-extras-adapter'
import { ArrowClockwiseIcon, CheckCircleIcon, PlusIcon } from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { formatDisplayDate, formatMoneyAmount } from '../../lib/formatters'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canAccessMyAllowances,
  validateMyAllowanceInput,
  type MyAllowancesSnapshot,
} from '../../services/contracts/volunteer-extras'
import { volunteerExtrasCopy } from './../volunteers/extrasCopy'

export function MyAllowances() {
  const { locale, t } = useLocale()
  const c = volunteerExtrasCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback((signal: AbortSignal) => volunteerExtrasService.loadMyAllowances(signal), [])
  const { data, busy, error, load } = useOrganizationSession<MyAllowancesSnapshot>(loader, canAccessMyAllowances)

  const [formOpen, setFormOpen] = useState(false)
  const [assignmentId, setAssignmentId] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('ETB')
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const [submitBusy, setSubmitBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const intentKey = useRef<string | null>(null)

  const statusLabel = (s: string) => (c[s as keyof typeof c] as string | undefined) ?? s
  const statusTone = (s: string) =>
    s === 'FINANCE_APPROVED' ? 'APPROVED' : s.includes('REJECTED') ? 'REJECTED' : s === 'FORWARDED_TO_FINANCE' ? 'SUBMITTED' : 'PENDING'

  const validationKey = touched
    ? validateMyAllowanceInput({ volunteerAssignmentId: assignmentId, amount, currency, reason })
    : null

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitBusy) return
    setTouched(true)
    const err = validateMyAllowanceInput({ volunteerAssignmentId: assignmentId, amount, currency, reason })
    if (err) {
      setFormError(c[err as keyof typeof c] as string)
      return
    }
    setFormError(null)
    setBanner(null)
    setSubmitBusy(true)
    if (!intentKey.current) intentKey.current = crypto.randomUUID()
    try {
      await volunteerExtrasService.submitMyAllowance({
        volunteerAssignmentId: assignmentId,
        amount: Number(amount),
        currency: currency.trim().toUpperCase(),
        reason: reason.trim(),
        idempotencyKey: intentKey.current,
      })
      intentKey.current = null
      setAssignmentId('')
      setAmount('')
      setCurrency('ETB')
      setReason('')
      setTouched(false)
      setFormOpen(false)
      setBanner(c.savedSubmit)
      await load()
    } catch (failure) {
      setFormError(t(organizationError(failure)))
    } finally {
      setSubmitBusy(false)
    }
  }

  const pendingCount = data?.requests.filter(r => r.status === 'SUBMITTED' || r.status === 'FORWARDED_TO_FINANCE').length ?? 0
  const approvedTotal = data?.requests.filter(r => r.status === 'FINANCE_APPROVED').reduce((s, r) => s + r.amount, 0) ?? 0

  const tableLabels = {
    '--label-2': `"${c.amountCol}"`,
    '--label-3': `"${c.submittedCol}"`,
    '--label-4': `"${c.statusCol}"`,
    '--label-5': `"${c.reviewHistoryCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="my-allowances-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.myAllowEyebrow}</p>
          <h1 id="my-allowances-heading">{c.myAllowTitle}</h1>
          <p className="form-subtitle">{c.myAllowIntro}</p>
        </div>
      </div>

      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{t(error)}</p>
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && (
        <div className="membership-stack">
          {banner && (
            <div className="membership-banner" data-tone="ok" role="status">
              <CheckCircleIcon size={20} aria-hidden="true" />
              <p>{banner}</p>
            </div>
          )}

          <section className="application-card area-directory">
            <div className="task-summary-toolbar has-export-refresh">
              <h2>{c.myAllowTitle}</h2>
              <div className="finance-row-actions">
                <Button
                  className={formOpen ? 'secondary finance-row-btn' : 'primary finance-row-btn'}
                  type="button"
                  onClick={() => { setFormOpen(v => !v); setFormError(null) }}
                >
                  {!formOpen && <PlusIcon size={17} aria-hidden="true" />}
                  <span>{formOpen ? c.closeFormButton : c.newRequestButton}</span>
                </Button>
              </div>
              <Button id="my-allow-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>

            {formOpen && (
              <form className="supervised-task-card" style={{ marginBottom: '20px' }} onSubmit={e => void handleSubmit(e)} noValidate aria-labelledby="my-allow-form-heading">
                <h3 id="my-allow-form-heading" className="supervised-task-title">{c.formHeading}</h3>
                {formError && <div className="feedback error" role="alert"><p>{formError}</p></div>}
                {data.assignments.length === 0 ? (
                  <p className="eval-notice">{c.noAssignments}</p>
                ) : (
                  <>
                    <div className="finance-form-grid">
                      <AccordionSelect
                        id="my-allow-assignment"
                        label={c.assignmentLabel}
                        value={assignmentId}
                        options={[
                          { value: '', label: c.assignmentPlaceholder },
                          ...data.assignments.map(a => ({ value: a.id, label: `${a.projectName} · ${a.branchName}` })),
                        ]}
                        onChange={v => { setAssignmentId(v); intentKey.current = null; setFormError(null) }}
                      />
                      <div className="field">
                        <label htmlFor="my-allow-amount">{c.amountLabel}</label>
                        <input id="my-allow-amount" type="number" step="0.01" min="0.01" required value={amount} onChange={e => { setAmount(e.target.value); intentKey.current = null; setFormError(null) }} />
                      </div>
                      <div className="field">
                        <label htmlFor="my-allow-currency">{c.currencyLabel}</label>
                        <input id="my-allow-currency" type="text" maxLength={3} required value={currency} onChange={e => { setCurrency(e.target.value.toUpperCase()); intentKey.current = null }} />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor="my-allow-reason">{c.reasonLabel}</label>
                      <textarea id="my-allow-reason" rows={3} maxLength={1000} required value={reason} onChange={e => { setReason(e.target.value); intentKey.current = null; setFormError(null) }} />
                      {validationKey && !formError && <span className="field-error">{c[validationKey as keyof typeof c]}</span>}
                    </div>
                    <div className="review-actions">
                      <Button className="secondary" type="button" onClick={() => setFormOpen(false)}>{c.cancel}</Button>
                      <Button className="primary" type="submit" disabled={submitBusy}>{submitBusy ? c.saving : c.submitButton}</Button>
                    </div>
                  </>
                )}
              </form>
            )}

            <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics supervised-task-metrics">
              <div><dt>{c.totalRequests}</dt><dd>{number(data.requests.length)}</dd></div>
              <div><dt>{c.pendingReview}</dt><dd>{number(pendingCount)}</dd></div>
              <div><dt>{c.approvedTotal}</dt><dd className="finance-available">{formatMoneyAmount(approvedTotal, locale, 'ETB')}</dd></div>
            </dl>

            {data.requests.length ? (
              <div tabIndex={0} role="region" aria-labelledby="my-allow-caption" className="table-wrapper finance-table-wrap">
                <table className="finance-table task-table" style={tableLabels}>
                  <caption id="my-allow-caption">{c.tableCaptionAllow}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.projectBranchCol}</th>
                      <th scope="col">{c.amountCol}</th>
                      <th scope="col">{c.submittedCol}</th>
                      <th scope="col">{c.statusCol}</th>
                      <th scope="col" className="task-actions-col">{c.reviewHistoryCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.requests.map(r => (
                      <Fragment key={r.id}>
                        <tr>
                          <th scope="row">
                            <span>{r.projectName}</span>
                            <span className="field-hint finance-cell-sub">{r.branchName} · {r.reason}</span>
                          </th>
                          <td className="personnel-org-num finance-available" style={{ whiteSpace: 'nowrap' }}>
                            {formatMoneyAmount(r.amount, locale, r.currency)}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <time dateTime={r.submittedAt}>{formatDisplayDate(r.submittedAt, locale, false)}</time>
                          </td>
                          <td className="task-status-cell">
                            <span className="facility-status" data-state={statusTone(r.status)}>
                              <span aria-hidden="true" />{statusLabel(r.status)}
                            </span>
                          </td>
                          <td className="task-actions-col">
                            <div className="finance-row-actions">
                              <Button
                                className="secondary finance-row-btn"
                                aria-expanded={expandedId === r.id}
                                onClick={() => setExpandedId(prev => (prev === r.id ? null : r.id))}
                              >
                                {expandedId === r.id ? c.hideHistory : `${c.showHistory} (${number(r.reviews.length)})`}
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {expandedId === r.id && (
                          <tr>
                            <td colSpan={5} style={{ background: 'var(--canvas)' }}>
                              {r.reviews.length ? (
                                <dl className="supervised-task-meta" style={{ gridTemplateColumns: '1fr' }}>
                                  {r.reviews.map((rev, idx) => (
                                    <div key={idx}>
                                      <dt>
                                        {c[`stage${rev.stage}` as keyof typeof c]} · {c[`action${rev.action}` as keyof typeof c]} · {rev.reviewerName}
                                      </dt>
                                      <dd>
                                        <time dateTime={rev.createdAt}>{formatDisplayDate(rev.createdAt, locale, true)}</time>
                                        {rev.reason ? ` — ${rev.reason}` : ''}
                                      </dd>
                                    </div>
                                  ))}
                                </dl>
                              ) : (
                                <p className="field-hint" style={{ margin: 0 }}>{c.noReviewsYet}</p>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="workspace-empty">{c.emptyMyAllowances}</p>
            )}
            <p className="workspace-footnote">{c.myAllowFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}
