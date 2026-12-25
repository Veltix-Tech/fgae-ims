import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { auditService } from '@audit-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  DownloadSimpleIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { DatePicker } from '../../components/DatePicker'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import {
  auditModules,
  buildAuditCsv,
  canReadAudit,
  normalizeAuditFilters,
  type AuditFilters,
  type AuditModule,
  type AuditSnapshot,
} from '../../services/contracts/audit'
import { projectDate } from '../projects/Projects'
import { auditCopy } from './copy'

function readInitialFilters(): AuditFilters {
  const p = new URLSearchParams(location.search)
  return normalizeAuditFilters({
    q: p.get('q') ?? '',
    module: p.get('module') ?? '',
    from: p.get('from') ?? '',
    to: p.get('to') ?? '',
  })
}

export function Audit() {
  const { locale, t } = useLocale()
  const c = auditCopy[locale]

  const [filters, setFilters] = useState<AuditFilters>(readInitialFilters)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(new URLSearchParams(location.search).get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback(
    (signal: AbortSignal) => auditService.load(filters, signal),
    [filters],
  )
  const { data, busy, error, load } = useOrganizationSession<AuditSnapshot>(loader, canReadAudit)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'module', 'from', 'to', 'page']) url.searchParams.delete(k)
    for (const [k, v] of Object.entries(filters)) if (v) url.searchParams.set(k, v)
    if (page > 1) url.searchParams.set('page', String(page))
    history.replaceState(null, '', url)
  }, [filters, page])

  const updateFilter = (key: keyof AuditFilters, value: string) => {
    setFilters(prev => normalizeAuditFilters({ ...prev, [key]: value }))
    setPage(1)
  }

  const clear = () => {
    setFilters(normalizeAuditFilters({}))
    setPage(1)
  }

  const modLabel = (m: AuditModule) => c[`mod_${m}` as keyof typeof c] as string
  const filterCount = Number(!!filters.module) + Number(!!filters.from) + Number(!!filters.to)

  function handleExportCsv() {
    if (!data) return
    const csv = buildAuditCsv({
      snapshot: data,
      headers: {
        at: c.atCol,
        module: c.moduleCol,
        action: c.actionCol,
        record: c.results,
        actor: c.actorCol,
        reason: c.reasonCol,
      },
      meta: {
        generatedLabel: c.csvGeneratedLabel,
        timezoneLabel: c.csvTimezoneLabel,
        rowsLabel: c.csvRowsLabel,
      },
      moduleLabel: modLabel,
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `fgae-audit-${data.generatedAt.slice(0, 10)}-${locale}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const pages = data ? Math.max(1, Math.ceil(data.entries.length / 10)) : 1
  const current = Math.min(page, pages)
  const moduleCount = data ? new Set(data.entries.map(e => e.module)).size : 0
  const latestAt = data?.entries[0]?.at ?? null

  const tableLabels = {
    '--label-2': `"${c.moduleCol}"`,
    '--label-3': `"${c.actorCol}"`,
    '--label-4': `"${c.atCol}"`,
    '--label-5': `"${c.reasonCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="audit-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="audit-heading">{c.title}</h1>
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
        <section className="application-card area-directory">
          <div className="directory-toolbar">
            <div className="directory-toolbar-heading">
              <h2>{c.title}</h2>
              <p className="field-hint">{c.exportScopeNote}</p>
            </div>
            <Button className="primary directory-create" type="button" onClick={handleExportCsv}>
              <DownloadSimpleIcon size={18} aria-hidden="true" />
              {c.exportCsv}
            </Button>
          </div>

          <dl className="review-facts activity-metrics finance-metrics payment-metrics">
            <div><dt>{c.totalMetric}</dt><dd>{number(data.entries.length)}</dd></div>
            <div><dt>{c.modulesMetric}</dt><dd>{number(moduleCount)}</dd></div>
            <div><dt>{c.latestMetric}</dt><dd>{latestAt ? <time dateTime={latestAt}>{projectDate(latestAt, locale)}</time> : c.noneMetric}</dd></div>
          </dl>

          <search className="facility-tools">
            <div className="facility-search">
              <MagnifyingGlassIcon size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="audit-search">{c.search}</label>
              <input
                id="audit-search"
                type="search"
                maxLength={120}
                placeholder={c.search}
                value={filters.q}
                onChange={e => updateFilter('q', e.target.value)}
              />
            </div>
            <Button
              id="audit-filters-toggle"
              className="secondary facility-filter-toggle"
              aria-expanded={filtersOpen}
              aria-controls="audit-filter-panel"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontalIcon size={18} aria-hidden="true" />
              {c.filters}
              {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
              <CaretDownIcon size={16} aria-hidden="true" />
            </Button>
            <Button id="audit-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
              <ArrowClockwiseIcon size={19} aria-hidden="true" />
            </Button>
          </search>

          <div id="audit-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
            <div className="accordion-content">
              <div className="facility-filter-fields">
                <AccordionSelect
                  id="audit-module-filter"
                  label={c.moduleLabel}
                  value={filters.module}
                  options={[
                    { value: '', label: c.allModules },
                    ...auditModules.map(m => ({ value: m, label: modLabel(m) })),
                  ]}
                  onChange={v => updateFilter('module', v)}
                />
                <div className="field">
                  <label htmlFor="audit-from">{c.fromLabel}</label>
                  <DatePicker id="audit-from" value={filters.from} max={filters.to || undefined} onChange={v => updateFilter('from', v)} />
                </div>
                <div className="field">
                  <label htmlFor="audit-to">{c.toLabel}</label>
                  <DatePicker id="audit-to" value={filters.to} min={filters.from || undefined} onChange={v => updateFilter('to', v)} />
                </div>
              </div>
            </div>
          </div>

          {filterCount > 0 && (
            <div className="facility-filter-chips">
              {filters.module && (
                <Button className="facility-filter-chip" onClick={() => updateFilter('module', '')} aria-label={`${c.removeFilter}: ${c.moduleLabel}`}>
                  <span>{modLabel(filters.module as AuditModule)}</span><XIcon size={14} aria-hidden="true" />
                </Button>
              )}
              {filters.from && (
                <Button className="facility-filter-chip" onClick={() => updateFilter('from', '')} aria-label={`${c.removeFilter}: ${c.fromLabel}`}>
                  <span>{c.fromLabel}: {filters.from}</span><XIcon size={14} aria-hidden="true" />
                </Button>
              )}
              {filters.to && (
                <Button className="facility-filter-chip" onClick={() => updateFilter('to', '')} aria-label={`${c.removeFilter}: ${c.toLabel}`}>
                  <span>{c.toLabel}: {filters.to}</span><XIcon size={14} aria-hidden="true" />
                </Button>
              )}
            </div>
          )}

          <div className="area-result-heading facility-result-heading">
            <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(data.entries.length)}</span></h3>
            <span className="sr-only" role="status">{c.results}: {number(data.entries.length)}</span>
            {(filters.q || filterCount > 0) && <Button className="text-button" onClick={clear}>{c.clearFilters}</Button>}
          </div>

          <AnimatedResults changeKey={JSON.stringify([filters, current])}>
            {data.entries.length ? (
              <div tabIndex={0} role="region" aria-labelledby="audit-table-caption" className="table-wrapper finance-table-wrap">
                <table className="finance-table audit-table" style={tableLabels}>
                  <caption id="audit-table-caption">{c.tableCaption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.actionCol}</th>
                      <th scope="col">{c.moduleCol}</th>
                      <th scope="col">{c.actorCol}</th>
                      <th scope="col">{c.atCol}</th>
                      <th scope="col">{c.reasonCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.entries.slice((current - 1) * 10, current * 10).map(e => (
                      <tr key={e.id}>
                        <th scope="row">
                          {e.href ? (
                            <a className="activity-title-link" href={e.href}>{e.recordTitle}</a>
                          ) : e.recordTitle}
                          <span className="field-hint finance-cell-sub">{e.action}</span>
                        </th>
                        <td>{modLabel(e.module)}</td>
                        <td>{e.actorName}</td>
                        <td><time dateTime={e.at}>{projectDate(e.at, locale)}</time></td>
                        <td>{e.reason ?? '—'}</td>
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
      )}
    </section>
  )
}
