import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { payoutService } from '@payouts-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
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
  canReadPayouts,
  payoutStates,
  type PayoutDetail as PayoutDetailData,
  type PayoutSnapshot,
} from '../../services/contracts/payouts'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { PayoutDetail } from './PayoutDetail'
import { payoutCopy } from './copy'

export function Payouts({ id, mode = 'list' }: { id?: string; mode?: 'list' | 'detail' }) {
  const { locale, t } = useLocale()
  const c = payoutCopy[locale]
  const viewingDetail = mode === 'detail' && !!id

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (viewingDetail && id) return payoutService.detail(id, signal)
      return payoutService.load(signal)
    },
    [id, viewingDetail],
  )

  const { data, busy, error, load } = useOrganizationSession<PayoutSnapshot | PayoutDetailData>(
    loader,
    canReadPayouts,
  )

  const subtitle = viewingDetail
    ? c.detailIntro
    : data && !data.hasDisburseCapability
      ? c.introReadOnly
      : c.intro

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="payouts-heading">
      {!viewingDetail && <BackToFinanceDashboardLink />}
      {viewingDetail && <a className="text-link" href="/payouts">{c.backList}</a>}

      <div className="application-heading">
        <div>
          <p className="eyebrow">{t('financeNav')}</p>
          <h1 id="payouts-heading">{viewingDetail ? c.detailTitle : c.title}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>

      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {viewingDetail ? c.loadingDetail : c.loading}
        </p>
      )}
      {error === 'homeSignInNote' ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
            {viewingDetail && (error === 'orgNotFound' || error === 'mgrDeniedNote') && (
              <a className="secondary action-link" href="/payouts">{c.backList}</a>
            )}
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && (
        viewingDetail ? (
          <PayoutDetail
            key={`${(data as PayoutDetailData).record.id}:${(data as PayoutDetailData).record.version}`}
            detail={data as PayoutDetailData}
            reload={load}
          />
        ) : (
          <PayoutDirectory data={data as PayoutSnapshot} reload={load} />
        )
      )}
    </section>
  )
}

function PayoutDirectory({ data, reload }: { data: PayoutSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = payoutCopy[locale]
  const params = new URLSearchParams(location.search)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [stateFilter, setStateFilter] = useState(() =>
    payoutStates.some(s => s === params.get('state')) ? params.get('state')! : '',
  )
  const [project, setProject] = useState(() => params.get('project') ?? '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!stateFilter) + Number(!!project) + Number(!!branch)
  const clear = () => {
    setQ('')
    setStateFilter('')
    setProject('')
    setBranch('')
    setPage(1)
  }

  const filtered = data.records.filter(r => {
    if (stateFilter && r.state !== stateFilter) return false
    if (project && r.projectId !== project) return false
    if (branch && r.branchId !== branch) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.title} ${r.volunteerName} ${r.projectName} ${r.branchName} ${r.lastReference ?? ''} ${r.id}`
      .toLocaleLowerCase()
      .includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'state', 'project', 'branch', 'page']) url.searchParams.delete(k)
    for (const [k, v] of [
      ['q', q],
      ['state', stateFilter],
      ['project', project],
      ['branch', branch],
      ['page', current > 1 ? String(current) : ''],
    ]) if (v) url.searchParams.set(k!, v)
    history.replaceState(null, '', url)
  }, [q, stateFilter, project, branch, current])

  const tableLabels = {
    '--label-2': `"${c.recipientCol}"`,
    '--label-3': `"${c.amountCol}"`,
    '--label-4': `"${c.stateCol}"`,
    '--label-5': `"${c.updatedCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="application-card area-directory">
      <div className="directory-toolbar">
        <h2>{c.title}</h2>
      </div>

      <dl className="review-facts activity-metrics finance-metrics">
        <div><dt>{c.totalMetric}</dt><dd>{number(data.records.length)}</dd></div>
        <div><dt>{c.readyMetric}</dt><dd>{number(data.records.filter(r => r.state === 'APPROVED' || r.state === 'FAILED').length)}</dd></div>
        <div><dt>{c.processingMetric}</dt><dd>{number(data.records.filter(r => r.state === 'PROCESSING').length)}</dd></div>
        <div><dt>{c.paidMetric}</dt><dd>{number(data.records.filter(r => r.state === 'PAID').length)}</dd></div>
      </dl>

      <search className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="payouts-search">{c.search}</label>
          <input
            id="payouts-search"
            type="search"
            maxLength={120}
            placeholder={c.search}
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
          />
        </div>
        <Button id="payouts-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="payouts-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="payouts-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
          <ArrowClockwiseIcon size={19} aria-hidden="true" />
        </Button>
      </search>

      <div id="payouts-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="payouts-state-filter"
              label={c.stateFilter}
              value={stateFilter}
              options={[{ value: '', label: c.allStates }, ...payoutStates.map(s => ({ value: s, label: c[s] }))]}
              onChange={v => { setStateFilter(v); setPage(1) }}
            />
            {data.projects.length > 1 && (
              <AccordionSelect
                id="payouts-project-filter"
                label={c.projectFilter}
                value={project}
                options={[{ value: '', label: c.allProjects }, ...data.projects.map(p => ({ value: p.id, label: p.name }))]}
                onChange={v => { setProject(v); setPage(1) }}
              />
            )}
            {data.branches.length > 1 && (
              <AccordionSelect
                id="payouts-branch-filter"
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
          {project && (
            <Button className="facility-filter-chip" onClick={() => { setProject(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.projectFilter}`}>
              <span>{data.projects.find(p => p.id === project)?.name ?? project}</span><XIcon size={14} aria-hidden="true" />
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

      <AnimatedResults changeKey={JSON.stringify([q, stateFilter, project, branch, current])}>
        {filtered.length ? (
          <div tabIndex={0} role="region" aria-labelledby="payouts-table-caption" className="table-wrapper finance-table-wrap">
            <table className="finance-table payouts-table" style={tableLabels}>
              <caption id="payouts-table-caption">{c.tableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{c.allowanceCol}</th>
                  <th scope="col">{c.recipientCol}</th>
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
                      <a className="activity-title-link" href={`/payouts/${encodeURIComponent(r.id)}`}>
                        {r.title}
                      </a>
                      <span className="field-hint finance-cell-sub">{r.projectName} · {r.branchName}</span>
                    </th>
                    <td>
                      <span>{r.volunteerName}</span>
                      {r.lastReference && <span className="field-hint finance-cell-sub">{r.lastReference}</span>}
                    </td>
                    <td className="personnel-org-num finance-available">{membershipMoney(r.amountMinor, locale)}</td>
                    <td>
                      <span className="facility-status" data-state={r.state}><span aria-hidden="true" />{c[r.state]}</span>
                    </td>
                    <td><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></td>
                    <td>
                      <a
                        className={r.canDisburse ? 'primary action-link finance-row-btn' : 'secondary action-link finance-row-btn'}
                        href={`/payouts/${encodeURIComponent(r.id)}`}
                        aria-label={`${r.canDisburse ? c.disburseAction : c.viewAction}: ${r.title}`}
                      >
                        {r.canDisburse ? c.disburseAction : c.viewAction}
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
