import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { paymentService } from '@payments-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { BackToFinanceDashboardLink } from '../../components/BackToFinanceDashboardLink'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canInitiatePayment,
  canReadPayments,
  paymentStates,
  type PaymentDetail as PaymentDetailData,
  type PaymentSnapshot,
  type PaymentSummaryOptions,
} from '../../services/contracts/payments'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { PaymentCreate } from './PaymentCreate'
import { PaymentDetail } from './PaymentDetail'
import { paymentCopy } from './copy'

export function Payments({ id, mode = 'list' }: { id?: string; mode?: 'list' | 'create' | 'detail' }) {
  const { locale, t } = useLocale()
  const c = paymentCopy[locale]
  const creating = mode === 'create'
  const viewingDetail = mode === 'detail' && !!id

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (creating) return paymentService.summary(signal)
      if (viewingDetail && id) return paymentService.detail(id, signal)
      return paymentService.load(signal)
    },
    [creating, id, viewingDetail],
  )

  const allow = creating ? canInitiatePayment : canReadPayments
  const { data, busy, error, load } = useOrganizationSession<
    PaymentSnapshot | PaymentSummaryOptions | PaymentDetailData
  >(loader, allow)

  const headingText = creating ? c.createTitle : viewingDetail ? c.detailTitle : c.title
  const subtitle = creating
    ? c.createIntro
    : viewingDetail
      ? c.detailIntro
      : data && 'variant' in data
        ? data.variant === 'global'
          ? c.introGlobal
          : data.variant === 'finance'
            ? c.introFinance
            : c.introOwn
        : c.introOwn

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="payments-heading">
      {!creating && !viewingDetail && <BackToFinanceDashboardLink />}
      {(creating || viewingDetail) && <a className="text-link" href="/payments">{c.backList}</a>}

      <div className="application-heading">
        <div>
          <p className="eyebrow">{t('financeNav')}</p>
          <h1 id="payments-heading">{headingText}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>

      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {creating ? c.loadingSummary : viewingDetail ? c.loadingDetail : c.loading}
        </p>
      )}
      {error === 'homeSignInNote' ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
            {(creating || viewingDetail) && (error === 'orgNotFound' || error === 'mgrDeniedNote') && (
              <a className="secondary action-link" href="/payments">{c.backList}</a>
            )}
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && (
        creating ? (
          <PaymentCreate options={data as PaymentSummaryOptions} />
        ) : viewingDetail ? (
          <PaymentDetail
            key={`${(data as PaymentDetailData).record.id}:${(data as PaymentDetailData).record.version}`}
            detail={data as PaymentDetailData}
          />
        ) : (
          <PaymentDirectory data={data as PaymentSnapshot} reload={load} />
        )
      )}
    </section>
  )
}

function PaymentDirectory({ data, reload }: { data: PaymentSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = paymentCopy[locale]
  const params = new URLSearchParams(location.search)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [stateFilter, setStateFilter] = useState(() =>
    paymentStates.some(s => s === params.get('state')) ? params.get('state')! : '',
  )
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!stateFilter) + Number(!!branch)
  const clear = () => {
    setQ('')
    setStateFilter('')
    setBranch('')
    setPage(1)
  }

  const filtered = data.records.filter(r => {
    if (stateFilter && r.state !== stateFilter) return false
    if (branch && r.branchId !== branch) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.title} ${r.feeCode} ${r.payerName} ${r.branchName} ${r.providerRef ?? ''} ${r.receiptNumber ?? ''} ${r.id}`
      .toLocaleLowerCase()
      .includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'state', 'branch', 'page']) url.searchParams.delete(k)
    for (const [k, v] of [
      ['q', q],
      ['state', stateFilter],
      ['branch', branch],
      ['page', current > 1 ? String(current) : ''],
    ]) if (v) url.searchParams.set(k!, v)
    history.replaceState(null, '', url)
  }, [q, stateFilter, branch, current])

  const tableLabels = {
    '--label-2': `"${c.payerCol}"`,
    '--label-3': `"${c.amountCol}"`,
    '--label-4': `"${c.stateCol}"`,
    '--label-5': `"${c.updatedCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="application-card area-directory">
      <div className="directory-toolbar">
        <h2>{c.title}</h2>
        {data.canInitiate && (
          <a className="primary directory-create action-link" href="/payments/new">
            <PlusIcon size={18} aria-hidden="true" />
            {c.payFees}
          </a>
        )}
      </div>

      <dl className="review-facts activity-metrics finance-metrics payment-metrics">
        <div><dt>{c.totalMetric}</dt><dd>{number(data.totals.count)}</dd></div>
        <div><dt>{c.confirmedMetric}</dt><dd className="finance-available">{membershipMoney(data.totals.confirmedMinor, locale)}</dd></div>
        <div><dt>{c.pendingMetric}</dt><dd>{membershipMoney(data.totals.pendingMinor, locale)}</dd></div>
      </dl>

      <search className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="payments-search">{c.search}</label>
          <input
            id="payments-search"
            type="search"
            maxLength={120}
            placeholder={c.search}
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
          />
        </div>
        <Button id="payments-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="payments-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="payments-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
          <ArrowClockwiseIcon size={19} aria-hidden="true" />
        </Button>
      </search>

      <div id="payments-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="payments-state-filter"
              label={c.stateFilter}
              value={stateFilter}
              options={[{ value: '', label: c.allStates }, ...paymentStates.map(s => ({ value: s, label: c[s] }))]}
              onChange={v => { setStateFilter(v); setPage(1) }}
            />
            {data.branches.length > 1 && (
              <AccordionSelect
                id="payments-branch-filter"
                label={c.branchFilter}
                value={branch}
                options={[{ value: '', label: c.allBranches }, ...data.branches.map(b => ({ value: b.id, label: b.name }))]}
                onChange={v => { setBranch(v); setPage(1) }}
              />
            )}
          </div>
        </div>
      </div>

      {filterCount > 0 && (
        <div className="facility-filter-chips">
          {stateFilter && (
            <Button className="facility-filter-chip" onClick={() => { setStateFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.stateFilter}`}>
              <span>{c[stateFilter as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {branch && (
            <Button className="facility-filter-chip" onClick={() => { setBranch(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.branchFilter}`}>
              <span>{data.branches.find(b => b.id === branch)?.name ?? branch}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="area-result-heading facility-result-heading">
        <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
        <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
        {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
      </div>

      <AnimatedResults changeKey={JSON.stringify([q, stateFilter, branch, current])}>
        {filtered.length ? (
          <div tabIndex={0} role="region" aria-labelledby="payments-table-caption" className="table-wrapper finance-table-wrap">
            <table className="finance-table payments-table" style={tableLabels}>
              <caption id="payments-table-caption">{c.tableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{c.paymentCol}</th>
                  <th scope="col">{c.payerCol}</th>
                  <th scope="col">{c.amountCol}</th>
                  <th scope="col">{c.stateCol}</th>
                  <th scope="col">{c.updatedCol}</th>
                  <th scope="col">{c.actionsCol}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice((current - 1) * 8, current * 8).map(r => (
                  <tr key={r.id}>
                    <th scope="row">
                      <a className="activity-title-link" href={`/payments/${encodeURIComponent(r.id)}`}>
                        {r.title}
                      </a>
                      <span className="field-hint finance-cell-sub">
                        {r.feeCode} · {r.receiptNumber ?? r.providerRef ?? c.noReference}
                      </span>
                    </th>
                    <td>
                      <span>{r.payerName}</span>
                      <span className="field-hint finance-cell-sub">{c[r.channel]} · {r.branchName}</span>
                    </td>
                    <td className="personnel-org-num finance-available">{membershipMoney(r.amountMinor, locale)}</td>
                    <td>
                      <span className="facility-status" data-state={r.state}><span aria-hidden="true" />{c[r.state]}</span>
                    </td>
                    <td><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></td>
                    <td>
                      <a
                        className={r.canVerify ? 'primary action-link finance-row-btn' : 'secondary action-link finance-row-btn'}
                        href={`/payments/${encodeURIComponent(r.id)}`}
                        aria-label={`${r.canVerify ? c.checkStatusAction : c.viewAction}: ${r.title}`}
                      >
                        {r.canVerify ? c.checkStatusAction : c.viewAction}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="workspace-empty">{data.records.length ? c.empty : c.noRecords}</p>
        )}
      </AnimatedResults>

      <nav className="directory-pages" aria-label={t('portPage')}>
        <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
        <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
        <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
      </nav>
      <p className="workspace-footnote">{c.footnote}</p>
    </section>
  )
}
