import { useEffect, useState } from 'react'
import { volunteerModuleService } from '../../services/adapters/live-volunteer-module'
import type { VolunteerPaymentHistoryPage, VolunteerPaymentStatus } from '../../services/contracts/volunteer-module'
import { Button } from '../../components/Button'

const statuses: VolunteerPaymentStatus[] = ['PENDING', 'PROCESSING', 'VERIFIED', 'FAILED', 'EXPIRED', 'UNKNOWN']

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—'
}

export function VolunteerPayments() {
  const [data, setData] = useState<VolunteerPaymentHistoryPage | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<VolunteerPaymentStatus | ''>('')

  useEffect(() => {
    const controller = new AbortController()
    void volunteerModuleService.paymentHistory({ page, limit: 20, status: status || undefined })
      .then(value => { if (!controller.signal.aborted) setData(value) })
      .catch((caught: unknown) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Unable to load payment history') })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [page, status])

  const reload = () => {
    setData(null)
    setBusy(true)
    setError('')
    void volunteerModuleService.paymentHistory({ page, limit: 20, status: status || undefined })
      .then(setData)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Unable to load payment history'))
      .finally(() => setBusy(false))
  }

  return (
    <section className="workspace-page finance-page motion-enter" aria-labelledby="volunteer-payments-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">Finance</p>
          <h1 id="volunteer-payments-heading">My payment history</h1>
          <p className="form-subtitle">Payments belonging to your authenticated volunteer account.</p>
        </div>
      </div>

      <div className="facility-tools">
        <label className="field" htmlFor="volunteer-payment-status">
          <span>Status</span>
          <select id="volunteer-payment-status" value={status} onChange={event => { setBusy(true); setError(''); setStatus(event.target.value as VolunteerPaymentStatus | ''); setPage(1) }}>
            <option value="">All statuses</option>
            {statuses.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <Button className="secondary" onClick={reload} disabled={busy}>Refresh</Button>
      </div>

      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />Loading payment history…</p>}
      {error && <div className="feedback error" role="alert"><p>{error}</p><Button className="secondary" onClick={reload}>Retry</Button></div>}
      {!busy && !error && data && data.items.length === 0 && <p className="workspace-empty">You have no payment records yet.</p>}
      {!busy && !error && data && data.items.length > 0 && (
        <div className="table-wrapper finance-table-wrap">
          <table className="finance-table">
            <caption>Authenticated volunteer payment records</caption>
            <thead><tr><th scope="col">Payment</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Initiated</th><th scope="col">Expires</th><th scope="col">Completed</th></tr></thead>
            <tbody>
              {data.items.map(payment => (
                <tr key={payment.id}>
                  <th scope="row">{payment.paymentReference}<span className="field-hint finance-cell-sub">Application {payment.applicationId}</span></th>
                  <td>{payment.amount.toFixed(2)} {payment.currency}</td>
                  <td><span className="facility-status" data-state={payment.status}>{payment.status}</span></td>
                  <td><time dateTime={payment.initiatedAt ?? undefined}>{formatDate(payment.initiatedAt)}</time></td>
                  <td><time dateTime={payment.expiresAt ?? undefined}>{formatDate(payment.expiresAt)}</time></td>
                  <td><time dateTime={payment.verifiedAt ?? undefined}>{formatDate(payment.verifiedAt)}</time></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!busy && !error && data && data.pagination.totalPages > 1 && (
        <nav className="directory-pages" aria-label="Payment history pages">
          <Button className="secondary" disabled={page <= 1} onClick={() => { setBusy(true); setError(''); setPage(value => Math.max(1, value - 1)) }}>Previous</Button>
          <span>Page {data.pagination.page} of {data.pagination.totalPages}</span>
          <Button className="secondary" disabled={page >= data.pagination.totalPages} onClick={() => { setBusy(true); setError(''); setPage(value => value + 1) }}>Next</Button>
        </nav>
      )}
    </section>
  )
}
