import { useEffect, useRef, useState, type FormEvent } from 'react'
import { paymentService } from '@payments-adapter'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import { membershipMoney } from '../membership/Membership'
import {
  validatePaymentCreate,
  type PaymentChannel,
  type PaymentRecord,
  type PaymentSummaryOptions,
} from '../../services/contracts/payments'
import { paymentCopy } from './copy'

export function PaymentCreate({ options }: { options: PaymentSummaryOptions }) {
  const { locale, t } = useLocale()
  const c = paymentCopy[locale]

  const defaultFee = options.fees[0]?.code ?? ''
  const defaultChannel: PaymentChannel = options.channels[0] ?? 'MOBILE_MONEY'

  const [feeCode, setFeeCode] = useState(defaultFee)
  const [channel, setChannel] = useState<PaymentChannel>(defaultChannel)
  const [acknowledged, setAcknowledged] = useState(false)

  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<PaymentRecord | null>(null)

  const flight = useRef(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const baseline = JSON.stringify({ feeCode: defaultFee, channel: defaultChannel, acknowledged: false })
  const current = JSON.stringify({ feeCode, channel, acknowledged })
  const dirty = !saved && current !== baseline
  useUnsavedGuard(dirty, leave)

  const selectedFee = options.fees.find(f => f.code === feeCode) ?? null
  const feeErr = !selectedFee && (submitted || !!touched.feeCode)
  const ackErr = !acknowledged && (submitted || !!touched.acknowledged)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setSubmitted(true)
    setFormError(null)

    if (!selectedFee) {
      setFormError(c.feeRequired)
      document.getElementById(`payment-fee-${defaultFee}`)?.focus({ preventScroll: true })
      return
    }
    if (!options.channels.includes(channel)) {
      setFormError(c.channelRequired)
      return
    }
    if (!acknowledged) {
      setFormError(c.ackRequired)
      document.getElementById('payment-acknowledge')?.focus({ preventScroll: true })
      return
    }

    const payload = JSON.stringify({ feeCode: selectedFee.code, channel, acknowledged })
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }

    flight.current = true
    setBusy(true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller

    try {
      const res = await paymentService.initiate(
        validatePaymentCreate({
          feeCode: selectedFee.code,
          channel,
          acknowledged,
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
        <div className="project-heading">
          <h2 ref={heading} tabIndex={-1}>{c.savedPendingHeading}</h2>
          <span className="facility-status" data-state={saved.state}><span aria-hidden="true" />{c[saved.state]}</span>
        </div>
        <p>{c.savedPendingBody}</p>
        <dl className="review-facts finance-metrics">
          <div><dt>{c.paymentCol}</dt><dd>{saved.title}</dd></div>
          <div><dt>{c.amountLabel}</dt><dd className="finance-available">{membershipMoney(saved.amountMinor, locale)}</dd></div>
          <div><dt>{c.channelLabel}</dt><dd>{c[saved.channel]}</dd></div>
          <div><dt>{c.providerRefLabel}</dt><dd>{saved.providerRef ?? c.noReference}</dd></div>
        </dl>
        <div className="review-actions">
          <a className="secondary action-link" href="/payments">{c.backList}</a>
          <a className="primary action-link" href={`/payments/${encodeURIComponent(saved.id)}`}>{c.openPayment}</a>
        </div>
      </section>
    )
  }

  return (
    <div className="membership-stack">
      <div className="membership-notice" role="note">
        <h2>{c.provisionalTitle}</h2>
        <p>{c.provisionalBody}</p>
      </div>

      <section className="application-card" aria-labelledby="payment-create-form-heading">
        <h2 id="payment-create-form-heading">{c.summaryHeading}</h2>
        <dl className="review-facts">
          <div><dt>{c.payerLabel}</dt><dd>{options.identity.name}</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{options.branchName}</dd></div>
          <div>
            <dt>{c.amountLabel}</dt>
            <dd className="finance-available">
              {selectedFee ? membershipMoney(selectedFee.amountMinor, locale) : '—'}
            </dd>
          </div>
        </dl>

        {formError === '__session__' ? <SessionNotice /> : formError && (
          <div className="feedback error" role="alert"><p>{formError}</p></div>
        )}

        <form noValidate method="POST" onSubmit={e => void onSubmit(e)} aria-labelledby="payment-create-form-heading">
          <fieldset
            className="membership-category-fieldset"
            role="radiogroup"
            aria-invalid={feeErr ? 'true' : 'false'}
            aria-describedby={feeErr ? 'payment-fee-error' : undefined}
          >
            <legend>{c.feeLegend}</legend>
            <div className="membership-radio-grid">
              {options.fees.map(fee => {
                const selected = feeCode === fee.code
                return (
                  <label
                    key={fee.code}
                    htmlFor={`payment-fee-${fee.code}`}
                    className={`membership-radio-card${selected ? ' is-selected' : ''}`}
                  >
                    <input
                      id={`payment-fee-${fee.code}`}
                      type="radio"
                      name="feeCode"
                      value={fee.code}
                      checked={selected}
                      onChange={() => { setFeeCode(fee.code); setTouched(p => ({ ...p, feeCode: true })); setFormError(null) }}
                    />
                    <span className="membership-radio-copy">
                      <strong>{fee.title}</strong>
                      <span className="finance-available">{membershipMoney(fee.amountMinor, locale)}</span>
                      <span className="field-hint">{fee.description}</span>
                    </span>
                  </label>
                )
              })}
            </div>
            {feeErr && <span id="payment-fee-error" className="field-error">{c.feeRequired}</span>}
          </fieldset>

          <fieldset className="membership-category-fieldset">
            <legend>{c.channelLegend}</legend>
            <div className="membership-radio-grid">
              {options.channels.map(ch => {
                const selected = channel === ch
                return (
                  <label
                    key={ch}
                    htmlFor={`payment-channel-${ch}`}
                    className={`membership-radio-card${selected ? ' is-selected' : ''}`}
                  >
                    <input
                      id={`payment-channel-${ch}`}
                      type="radio"
                      name="paymentChannel"
                      value={ch}
                      checked={selected}
                      onChange={() => { setChannel(ch); setFormError(null) }}
                    />
                    <span className="membership-radio-copy">
                      <strong>{c[ch]}</strong>
                      <span className="field-hint">{c[`${ch}Help` as keyof typeof c]}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div className="field finance-ack-field">
            <label htmlFor="payment-acknowledge" className="finance-ack-label">
              <input
                id="payment-acknowledge"
                name="acknowledged"
                type="checkbox"
                checked={acknowledged}
                aria-invalid={ackErr ? 'true' : 'false'}
                aria-describedby={ackErr ? 'payment-ack-error' : undefined}
                onBlur={() => setTouched(p => ({ ...p, acknowledged: true }))}
                onChange={e => { setAcknowledged(e.target.checked); setFormError(null) }}
              />
              <span>{c.ackLabel}</span>
            </label>
            {ackErr && <span id="payment-ack-error" className="field-error">{c.ackRequired}</span>}
          </div>

          <div className="review-actions">
            <a className="secondary action-link" href="/payments">{c.cancel}</a>
            <Button className="primary" type="submit" disabled={busy}>
              {busy ? c.submittingCreate : c.submitCreate}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}
