import { useCallback, useState, type FormEvent } from 'react'
import { paymentService } from '@payments-adapter'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { AreaError } from '../../services/contracts/areas'
import type { Identity } from '../../services/contracts/auth'
import {
  canReadPayments,
  type PaymentDetail as PaymentDetailData,
} from '../../services/contracts/payments'
import { PaymentDetail } from './PaymentDetail'
import { paymentReturnCopy } from './copy'

const untrustedKeys = ['status', 'state', 'result', 'paid', 'receipt', 'success']

export function PaymentReturn() {
  const { locale, t } = useLocale()
  const c = paymentReturnCopy[locale]
  const params = new URLSearchParams(location.search)
  const initialId = (params.get('paymentId') ?? params.get('id') ?? '').trim()
  const initialRef = (params.get('ref') ?? params.get('providerRef') ?? '').trim()
  const hasUntrusted = untrustedKeys.some(k => params.has(k))

  const [lookupInput, setLookupInput] = useState(initialId || initialRef)
  const [lookupError, setLookupError] = useState<string | null>(null)

  const loader = useCallback(async (signal: AbortSignal): Promise<{ identity: Identity; detail: PaymentDetailData | null }> => {
    if (initialId) {
      const detail = await paymentService.detail(initialId, signal)
      return { identity: detail.identity, detail }
    }
    if (initialRef) {
      const snap = await paymentService.load(signal)
      const match = snap.records.find(
        r => r.providerRef === initialRef || r.receiptNumber === initialRef || r.id === initialRef,
      )
      if (!match) throw new AreaError('NOT_FOUND')
      const detail = await paymentService.detail(match.id, signal)
      return { identity: detail.identity, detail }
    }
    // Verify session and read access even when no query reference is provided.
    const snap = await paymentService.load(signal)
    return { identity: snap.identity, detail: null }
  }, [initialId, initialRef])

  const { data, busy, error, load } = useOrganizationSession<{ identity: Identity; detail: PaymentDetailData | null }>(
    loader,
    canReadPayments,
  )

  function onLookup(event: FormEvent) {
    event.preventDefault()
    const value = lookupInput.trim()
    if (!value) {
      setLookupError(c.lookupRequired)
      document.getElementById('payment-return-lookup')?.focus({ preventScroll: true })
      return
    }
    setLookupError(null)
    const query = new URLSearchParams({ ref: value })
    location.assign(`/payments/return?${query}`)
  }

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="payments-heading">
      <a className="text-link" href="/payments">{c.backList}</a>

      <div className="application-heading">
        <div>
          <p className="eyebrow">{t('financeNav')}</p>
          <h1 id="payments-heading">{c.title}</h1>
          <p className="form-subtitle">{c.intro}</p>
        </div>
      </div>

      {hasUntrusted && (
        <div className="membership-notice" role="note" style={{ marginBottom: '20px' }}>
          <h2>{c.untrustedTitle}</h2>
          <p>{c.untrustedBody}</p>
        </div>
      )}

      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {c.loading}
        </p>
      )}

      {error === 'homeSignInNote' ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{error === 'orgNotFound' ? c.notFound : t(error)}</p>
            <a className="secondary action-link" href="/payments">{c.backList}</a>
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && !busy && data?.detail && (
        <PaymentDetail
          key={`${data.detail.record.id}:${data.detail.record.version}`}
          detail={data.detail}
        />
      )}

      {!error && !busy && data && data.detail === null && (
        <section className="application-card" aria-labelledby="payment-return-empty-heading">
          <h2 id="payment-return-empty-heading">{c.missingTitle}</h2>
          <p>{c.missingBody}</p>
          <form noValidate onSubmit={onLookup} style={{ marginTop: '16px' }}>
            <div className="field">
              <label htmlFor="payment-return-lookup">{c.lookupLabel}</label>
              <span id="payment-return-lookup-help" className="field-hint">{c.lookupHelp}</span>
              <input
                id="payment-return-lookup"
                type="text"
                maxLength={120}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={lookupInput}
                aria-invalid={lookupError ? 'true' : 'false'}
                aria-describedby={lookupError ? 'payment-return-lookup-help payment-return-lookup-error' : 'payment-return-lookup-help'}
                onChange={e => { setLookupInput(e.target.value); setLookupError(null) }}
              />
              {lookupError && <span id="payment-return-lookup-error" className="field-error">{lookupError}</span>}
            </div>
            <div className="review-actions">
              <a className="secondary action-link" href="/payments">{c.backList}</a>
              <Button className="primary" type="submit">{c.lookupButton}</Button>
            </div>
          </form>
        </section>
      )}

      <p className="workspace-footnote">{c.footnote}</p>
    </section>
  )
}
