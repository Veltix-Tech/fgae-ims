import { useEffect, useRef, useState } from 'react'
import { paymentService } from '@payments-adapter'
import { PrinterIcon } from '@phosphor-icons/react'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import {
  canInitiatePayment,
  type PaymentDetail as PaymentDetailData,
  type PaymentRecord,
} from '../../services/contracts/payments'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { paymentCopy } from './copy'

export function PaymentDetail({ detail }: { detail: PaymentDetailData }) {
  const { locale, t } = useLocale()
  const c = paymentCopy[locale]

  const [record, setRecord] = useState<PaymentRecord>(detail.record)
  const [checking, setChecking] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const flight = useRef(false)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  const canStartNew = canInitiatePayment(detail.identity)

  async function onVerify() {
    if (flight.current) return
    flight.current = true
    setChecking(true)
    setFormError(null)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const res = await paymentService.verify(record.id, controller.signal)
      if (!controller.signal.aborted) {
        setRecord(res.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const key = organizationError(err)
        setFormError(key === 'homeSignInNote' ? '__session__' : t(key))
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setChecking(false)
    }
  }

  return (
    <div className="membership-stack">
      <section className="application-card">
        <div className="directory-toolbar activity-detail-toolbar">
          <div className="directory-toolbar-heading">
            <div className="project-heading">
              <h2 ref={heading} tabIndex={-1}>{record.title}</h2>
              <span className="facility-status" data-state={record.state}><span aria-hidden="true" />{c[record.state]}</span>
            </div>
            <p className="field-hint">{record.feeCode} · {record.branchName}</p>
          </div>
          {record.state === 'SUCCESSFUL' && (
            <div className="activity-detail-actions">
              <Button className="secondary" type="button" onClick={() => window.print()}>
                <PrinterIcon size={18} aria-hidden="true" />
                {c.printReceipt}
              </Button>
            </div>
          )}
        </div>

        <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics">
          <div><dt>{c.amountLabel}</dt><dd className="finance-available">{membershipMoney(record.amountMinor, locale)}</dd></div>
          <div><dt>{c.stateCol}</dt><dd>{c[record.state]}</dd></div>
          <div><dt>{c.channelLabel}</dt><dd>{c[record.channel]}</dd></div>
          <div><dt>{c.updatedLabel}</dt><dd><time dateTime={record.updatedAt}>{projectDate(record.updatedAt, locale)}</time></dd></div>
        </dl>

        <h3>{c.summaryHeading}</h3>
        <dl className="review-facts">
          <div><dt>{c.payerLabel}</dt><dd>{record.payerName}</dd></div>
          <div><dt>{c.feeCodeLabel}</dt><dd>{record.feeCode}</dd></div>
          <div><dt>{c.projectLabel}</dt><dd>{record.projectName}</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{record.branchName}</dd></div>
          <div><dt>{c.areaLabel}</dt><dd>{record.areaName}</dd></div>
          <div><dt>{c.providerRefLabel}</dt><dd>{record.providerRef ?? c.noReference}</dd></div>
        </dl>
      </section>

      {record.state === 'PENDING' && (
        <section className="application-card" aria-labelledby="payment-pending-heading">
          <h2 id="payment-pending-heading">{c.pendingHeading}</h2>
          <p>{c.pendingBody}</p>
          {formError === '__session__' ? <SessionNotice /> : formError && (
            <div className="feedback error" role="alert"><p>{formError}</p></div>
          )}
          {record.canVerify && (
            <div className="review-actions">
              <a className="secondary action-link" href="/payments">{c.backList}</a>
              <Button className="primary" type="button" disabled={checking} onClick={() => void onVerify()}>
                {checking ? c.checkingStatusButton : c.checkStatusButton}
              </Button>
            </div>
          )}
        </section>
      )}

      {record.state === 'SUCCESSFUL' && record.receiptNumber && (
        <section className="application-card finance-receipt-card" aria-labelledby="payment-receipt-heading">
          <h2 id="payment-receipt-heading">{c.receiptHeading}</h2>
          <p>{c.receiptBody}</p>
          <dl className="review-facts">
            <div><dt>{c.receiptNumberLabel}</dt><dd><strong>{record.receiptNumber}</strong></dd></div>
            <div><dt>{c.providerRefLabel}</dt><dd>{record.providerRef ?? '—'}</dd></div>
            <div><dt>{c.payerLabel}</dt><dd>{record.payerName}</dd></div>
            <div><dt>{c.amountLabel}</dt><dd className="finance-available">{membershipMoney(record.amountMinor, locale)}</dd></div>
            <div><dt>{c.channelLabel}</dt><dd>{c[record.channel]}</dd></div>
            <div>
              <dt>{c.confirmedAtLabel}</dt>
              <dd>{record.confirmedAt ? <time dateTime={record.confirmedAt}>{projectDate(record.confirmedAt, locale)}</time> : '—'}</dd>
            </div>
          </dl>
        </section>
      )}

      {(record.state === 'FAILED' || record.state === 'CANCELLED') && (
        <section className="application-card" aria-labelledby="payment-stopped-heading">
          <h2 id="payment-stopped-heading">{record.state === 'FAILED' ? c.failedHeading : c.cancelledHeading}</h2>
          <p>{record.state === 'FAILED' ? c.failedBody : c.cancelledBody}</p>
          <div className="review-actions">
            <a className="secondary action-link" href="/payments">{c.backList}</a>
            {canStartNew && (
              <a className="primary action-link" href="/payments/new">{c.startNewPayment}</a>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
