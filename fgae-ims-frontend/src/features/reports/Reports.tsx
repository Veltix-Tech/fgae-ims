import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { reportService } from '@reports-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  DownloadSimpleIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { BackToFinanceDashboardLink } from '../../components/BackToFinanceDashboardLink'
import { DatePicker } from '../../components/DatePicker'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { buildXlsxBlob, triggerFileDownload } from '../../lib/xlsx-export'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import {
  buildReportCsv,
  canReadReports,
  normalizeReportFilters,
  reportStatuses,
  type ReportFilters,
  type ReportModule,
  type ReportSnapshot,
} from '../../services/contracts/reports'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { reportCopy } from './copy'

function readInitialFilters(): ReportFilters {
  const p = new URLSearchParams(location.search)
  return normalizeReportFilters({
    from: p.get('from') ?? '',
    to: p.get('to') ?? '',
    area: p.get('area') ?? '',
    branch: p.get('branch') ?? '',
    facility: p.get('facility') ?? '',
    project: p.get('project') ?? '',
    status: p.get('status') ?? '',
  })
}

export function Reports() {
  const { locale, t } = useLocale()
  const c = reportCopy[locale]

  const [filters, setFilters] = useState<ReportFilters>(readInitialFilters)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(new URLSearchParams(location.search).get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback(
    (signal: AbortSignal) => reportService.load(filters, signal),
    [filters],
  )

  const { data, busy, error, load } = useOrganizationSession<ReportSnapshot>(loader, canReadReports)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['from', 'to', 'area', 'branch', 'facility', 'project', 'status', 'page']) url.searchParams.delete(k)
    for (const [k, v] of Object.entries(filters)) if (v) url.searchParams.set(k, v)
    if (page > 1) url.searchParams.set('page', String(page))
    history.replaceState(null, '', url)
  }, [filters, page])

  const updateFilter = (key: keyof ReportFilters, value: string) => {
    setFilters(prev => normalizeReportFilters({ ...prev, [key]: value }))
    setPage(1)
  }

  const clearFilters = () => {
    setFilters(normalizeReportFilters({}))
    setPage(1)
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length

  const modLabel = (m: ReportModule) => c[`mod_${m}` as keyof typeof c] as string
  const statusLabel = (s: string) => (c[`st_${s}` as keyof typeof c] as string | undefined) ?? s

  function handleExportCsv() {
    if (!data) return
    const appliedSummary = Object.entries(filters)
      .filter(([, v]) => !!v)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ') || c.noFilters

    const csv = buildReportCsv({
      snapshot: data,
      headers: {
        module: c.moduleCol,
        title: c.recordCol,
        scope: c.scopeCol,
        date: c.dateCol,
        status: c.statusCol,
        amount: c.amountCol,
        currency: c.currencyCol,
      },
      meta: {
        generatedLabel: c.csvGeneratedLabel,
        timezoneLabel: c.csvTimezoneLabel,
        currencyLabel: c.csvCurrencyLabel,
        filtersLabel: c.csvFiltersLabel,
        rowsLabel: c.csvRowsLabel,
        filtersValue: appliedSummary,
      },
      moduleLabel: modLabel,
      statusLabel,
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    triggerFileDownload(blob, `fgae-report-${data.generatedAt.slice(0, 10)}-${locale}.csv`)
  }

  function handleExportExcel() {
    if (!data) return
    const appliedSummary = Object.entries(filters)
      .filter(([, v]) => !!v)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ') || c.noFilters

    const blob = buildXlsxBlob({
      sheetName: c.excelSheetName,
      meta: [
        [c.csvGeneratedLabel, data.generatedAt],
        [c.csvTimezoneLabel, data.timezone],
        [c.csvCurrencyLabel, data.currency],
        [c.csvFiltersLabel, appliedSummary],
        [c.csvRowsLabel, data.rows.length],
      ],
      headers: [
        c.moduleCol,
        c.recordCol,
        c.scopeCol,
        c.dateCol,
        c.statusCol,
        c.amountCol,
        c.currencyCol,
      ],
      rows: data.rows.map(r => [
        modLabel(r.module),
        r.title,
        r.scopeLabel,
        r.date,
        statusLabel(r.status),
        r.amountMinor === null ? null : r.amountMinor / 100,
        r.amountMinor === null ? '' : data.currency,
      ]),
    })
    triggerFileDownload(blob, `fgae-report-${data.generatedAt.slice(0, 10)}-${locale}.xlsx`)
  }

  const pages = data ? Math.max(1, Math.ceil(data.rows.length / 8)) : 1
  const current = Math.min(page, pages)

  const tableLabels = {
    '--label-2': `"${c.moduleCol}"`,
    '--label-3': `"${c.scopeCol}"`,
    '--label-4': `"${c.dateCol}"`,
    '--label-5': `"${c.statusCol}"`,
    '--label-6': `"${c.amountCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="reports-heading">
      <BackToFinanceDashboardLink />
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="reports-heading">{c.title}</h1>
          <p className="form-subtitle">{c.intro}</p>
        </div>
      </div>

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
            <p>{t(error)}</p>
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && (
        <div className="membership-stack">
          <section className="application-card" aria-labelledby="reports-metrics-heading">
            <div className="task-summary-toolbar">
              <div className="directory-toolbar-heading">
                <h2 id="reports-metrics-heading">{c.metricsHeading}</h2>
                <p className="field-hint">{c.exportScopeNote}</p>
              </div>
              <div className="finance-row-actions">
                <Button className="primary finance-row-btn" type="button" onClick={handleExportExcel}>
                  <DownloadSimpleIcon size={17} aria-hidden="true" />
                  <span>{c.exportExcel}</span>
                </Button>
                <Button className="secondary finance-row-btn" type="button" onClick={handleExportCsv}>
                  <DownloadSimpleIcon size={17} aria-hidden="true" />
                  <span>{c.exportCsv}</span>
                </Button>
              </div>
            </div>

            <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics">
              <div>
                <dt>{c.activeVolunteers}</dt>
                <dd>{data.metrics.activeVolunteers === null ? c.notInScope : number(data.metrics.activeVolunteers)}</dd>
              </div>
              <div>
                <dt>{c.applicationsPending}</dt>
                <dd>{data.metrics.applicationsAwaitingReview === null ? c.notInScope : number(data.metrics.applicationsAwaitingReview)}</dd>
              </div>
              <div>
                <dt>{c.activeAssignments}</dt>
                <dd>{data.metrics.activeAssignments === null ? c.notInScope : number(data.metrics.activeAssignments)}</dd>
              </div>
              <div>
                <dt>{c.pendingAllowances}</dt>
                <dd>{data.metrics.pendingAllowances === null ? c.notInScope : number(data.metrics.pendingAllowances)}</dd>
              </div>
              <div>
                <dt>{c.confirmedCollections}</dt>
                <dd className={data.metrics.confirmedCollectionsMinor !== null ? 'finance-available' : undefined}>
                  {data.metrics.confirmedCollectionsMinor === null ? c.notInScope : membershipMoney(data.metrics.confirmedCollectionsMinor, locale)}
                </dd>
              </div>
              <div>
                <dt>{c.confirmedPayouts}</dt>
                <dd className={data.metrics.confirmedPayoutsMinor !== null ? 'finance-available' : undefined}>
                  {data.metrics.confirmedPayoutsMinor === null ? c.notInScope : membershipMoney(data.metrics.confirmedPayoutsMinor, locale)}
                </dd>
              </div>
              <div>
                <dt>{c.attendanceBreakdown}</dt>
                <dd>
                  {data.metrics.attendanceTotal === null
                    ? c.notInScope
                    : `${c.st_PENDING}: ${number(data.metrics.attendancePending ?? 0)} · ${c.st_VERIFIED}: ${number(data.metrics.attendanceVerified ?? 0)} · ${c.st_REJECTED}: ${number(data.metrics.attendanceRejected ?? 0)}`}
                </dd>
              </div>
              <div>
                <dt>{c.attendanceRateLabel}</dt>
                <dd>
                  {data.metrics.attendanceTotal === null
                    ? c.notInScope
                    : data.metrics.attendanceTotal === 0 || data.metrics.attendanceApprovalRate === null
                      ? c.attendanceEmptyDenominator
                      : `${data.metrics.attendanceApprovalRate.toFixed(1)}% (${number(data.metrics.attendanceVerified ?? 0)} / ${number(data.metrics.attendanceTotal)})`}
                  {data.metrics.attendanceTotal !== null && (
                    <span className="field-hint finance-cell-sub">{c.attendanceRateNote}</span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {data.budgets.length > 0 && (
            <section className="application-card" aria-labelledby="reports-budgets-heading">
              <h2 id="reports-budgets-heading">{c.budgetsHeading}</h2>
              <div tabIndex={0} role="region" aria-labelledby="reports-budget-caption" className="table-wrapper finance-table-wrap" style={{ marginTop: '12px' }}>
                <table className="finance-table" style={{
                  '--label-2': `"${c.budgetCodeCol}"`,
                  '--label-3': `"${c.budgetAllocatedCol}"`,
                  '--label-4': `"${c.budgetCommittedCol}"`,
                  '--label-5': `"${c.budgetAvailableCol}"`,
                  '--label-6': `"${c.budgetStatusCol}"`,
                } as CSSProperties}>
                  <caption id="reports-budget-caption">{c.budgetCaption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.budgetTitleCol}</th>
                      <th scope="col">{c.budgetCodeCol}</th>
                      <th scope="col">{c.budgetAllocatedCol}</th>
                      <th scope="col">{c.budgetCommittedCol}</th>
                      <th scope="col">{c.budgetAvailableCol}</th>
                      <th scope="col">{c.budgetStatusCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.budgets.map(b => (
                      <tr key={b.id}>
                        <th scope="row">
                          {b.href ? (
                            <a className="activity-title-link" href={b.href}>{b.title}</a>
                          ) : b.title}
                          <span className="field-hint finance-cell-sub">{b.projectName} · {b.branchName}</span>
                        </th>
                        <td>{b.code}</td>
                        <td className="personnel-org-num">{membershipMoney(b.allocatedMinor, locale)}</td>
                        <td className="personnel-org-num">{membershipMoney(b.committedMinor, locale)}</td>
                        <td className="personnel-org-num finance-available">{membershipMoney(b.availableMinor, locale)}</td>
                        <td><span className="facility-status" data-state={b.status}><span aria-hidden="true" />{statusLabel(b.status)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="application-card area-directory" aria-labelledby="reports-results-heading">
            <search className="facility-tools">
              <Button
                id="reports-filters-toggle"
                className="secondary facility-filter-toggle"
                aria-expanded={filtersOpen}
                aria-controls="reports-filter-panel"
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontalIcon size={18} aria-hidden="true" />
                {c.filters}
                {activeFilterCount > 0 && <span className="application-count">{number(activeFilterCount)}</span>}
                <CaretDownIcon size={16} aria-hidden="true" />
              </Button>
              <Button id="reports-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </search>

            <div id="reports-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
              <div className="accordion-content">
                <div className="facility-filter-fields">
                  <div className="field">
                    <label htmlFor="reports-from">{c.fromLabel}</label>
                    <DatePicker id="reports-from" value={filters.from} max={filters.to || undefined} onChange={v => updateFilter('from', v)} />
                  </div>
                  <div className="field">
                    <label htmlFor="reports-to">{c.toLabel}</label>
                    <DatePicker id="reports-to" value={filters.to} min={filters.from || undefined} onChange={v => updateFilter('to', v)} />
                  </div>
                  <AccordionSelect
                    id="reports-status-filter"
                    label={c.statusLabel}
                    value={filters.status}
                    options={[{ value: '', label: c.allStatuses }, ...reportStatuses.map(s => ({ value: s, label: statusLabel(s) }))]}
                    onChange={v => updateFilter('status', v)}
                  />
                  {data.options.areas.length > 0 && (
                    <AccordionSelect
                      id="reports-area-filter"
                      label={c.areaLabel}
                      value={filters.area}
                      options={[{ value: '', label: c.allAreas }, ...data.options.areas.map(o => ({ value: o.id, label: o.name }))]}
                      onChange={v => updateFilter('area', v)}
                    />
                  )}
                  {data.options.branches.length > 0 && (
                    <AccordionSelect
                      id="reports-branch-filter"
                      label={c.branchLabel}
                      value={filters.branch}
                      options={[{ value: '', label: c.allBranches }, ...data.options.branches.map(o => ({ value: o.id, label: o.name }))]}
                      onChange={v => updateFilter('branch', v)}
                    />
                  )}
                  {data.options.facilities.length > 0 && (
                    <AccordionSelect
                      id="reports-facility-filter"
                      label={c.facilityLabel}
                      value={filters.facility}
                      options={[{ value: '', label: c.allFacilities }, ...data.options.facilities.map(o => ({ value: o.id, label: o.name }))]}
                      onChange={v => updateFilter('facility', v)}
                    />
                  )}
                  {data.options.projects.length > 0 && (
                    <AccordionSelect
                      id="reports-project-filter"
                      label={c.projectLabel}
                      value={filters.project}
                      options={[{ value: '', label: c.allProjects }, ...data.options.projects.map(o => ({ value: o.id, label: o.name }))]}
                      onChange={v => updateFilter('project', v)}
                    />
                  )}
                </div>
              </div>
            </div>

            {activeFilterCount > 0 && (
              <div className="facility-filter-chips">
                {Object.entries(filters).filter(([, v]) => !!v).map(([k, v]) => {
                  const chipLabel =
                    k === 'status'
                      ? statusLabel(v)
                      : k === 'area'
                        ? data.options.areas.find(o => o.id === v)?.name ?? v
                        : k === 'branch'
                          ? data.options.branches.find(o => o.id === v)?.name ?? v
                          : k === 'facility'
                            ? data.options.facilities.find(o => o.id === v)?.name ?? v
                            : k === 'project'
                              ? data.options.projects.find(o => o.id === v)?.name ?? v
                              : v
                  return (
                    <Button
                      key={k}
                      className="facility-filter-chip"
                      onClick={() => updateFilter(k as keyof ReportFilters, '')}
                      aria-label={`${c.removeFilter}: ${k}`}
                    >
                      <span>{chipLabel}</span><XIcon size={14} aria-hidden="true" />
                    </Button>
                  )
                })}
              </div>
            )}

            <div className="area-result-heading facility-result-heading">
              <h2 id="reports-results-heading" ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(data.rows.length)}</span></h2>
              <span className="sr-only" role="status">{c.results}: {number(data.rows.length)}</span>
              {activeFilterCount > 0 && <Button className="text-button" onClick={clearFilters}>{c.clearFilters}</Button>}
            </div>

            <AnimatedResults changeKey={JSON.stringify([filters, current])}>
              {data.rows.length ? (
                <div tabIndex={0} role="region" aria-labelledby="reports-table-caption" className="table-wrapper finance-table-wrap">
                  <table className="finance-table reports-table" style={tableLabels}>
                    <caption id="reports-table-caption">{c.tableCaption}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{c.recordCol}</th>
                        <th scope="col">{c.moduleCol}</th>
                        <th scope="col">{c.scopeCol}</th>
                        <th scope="col">{c.dateCol}</th>
                        <th scope="col">{c.statusCol}</th>
                        <th scope="col">{c.amountCol}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.slice((current - 1) * 8, current * 8).map(r => (
                        <tr key={r.id}>
                          <th scope="row">
                            {r.href ? (
                              <a className="activity-title-link" href={r.href}>{r.title}</a>
                            ) : r.title}
                          </th>
                          <td>{modLabel(r.module)}</td>
                          <td>{r.scopeLabel}</td>
                          <td><time dateTime={r.date}>{projectDate(r.date, locale)}</time></td>
                          <td><span className="facility-status" data-state={r.status}><span aria-hidden="true" />{statusLabel(r.status)}</span></td>
                          <td className="personnel-org-num">{r.amountMinor === null ? '—' : membershipMoney(r.amountMinor, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="workspace-empty">{c.empty}</p>
              )}
            </AnimatedResults>

            <nav className="directory-pages" aria-label={t('portPage')}>
              <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
              <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
              <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
            </nav>
            <p className="workspace-footnote">{c.footnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}
