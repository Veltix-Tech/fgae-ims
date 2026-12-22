import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { evaluationService } from '@evaluations-adapter'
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
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canReadEvaluations,
  canSubmitEvaluation,
  evaluationStatuses,
  type EvaluationStatus,
  type EvaluationsSnapshot,
} from '../../services/contracts/evaluations'
import { evaluationsCopy } from './copy'

export function Evaluations() {
  const { locale, t } = useLocale()
  const c = evaluationsCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback((signal: AbortSignal) => evaluationService.listEvaluations(signal), [])
  const { data, busy, error, load } = useOrganizationSession<EvaluationsSnapshot>(loader, canReadEvaluations)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => new URLSearchParams(location.search).get('q')?.slice(0, 120) ?? '')
  const [statusFilter, setStatusFilter] = useState(() => {
    const s = new URLSearchParams(location.search).get('status') ?? ''
    return evaluationStatuses.some(x => x === s) ? s : ''
  })
  const [minRating, setMinRating] = useState(() => new URLSearchParams(location.search).get('minRating') ?? '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(new URLSearchParams(location.search).get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'status', 'minRating', 'page']) url.searchParams.delete(k)
    if (q) url.searchParams.set('q', q)
    if (statusFilter) url.searchParams.set('status', statusFilter)
    if (minRating) url.searchParams.set('minRating', minRating)
    if (page > 1) url.searchParams.set('page', String(page))
    history.replaceState(null, '', url)
  }, [q, statusFilter, minRating, page])

  const filtered = (data?.records ?? []).filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    if (minRating && r.overallRating < Number(minRating)) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.taskTitle} ${r.volunteerName} ${r.projectName} ${r.departmentName} ${r.feedback}`.toLocaleLowerCase().includes(term)
  })
  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)
  const filterCount = Number(!!statusFilter) + Number(!!minRating)
  const avg = data?.records.length
    ? (data.records.reduce((s, r) => s + r.overallRating, 0) / data.records.length).toFixed(1)
    : null

  const tableLabels = {
    '--label-2': `"${c.projectDeptCol}"`,
    '--label-3': `"${c.ratingCol}"`,
    '--label-4': `"${c.statusCol}"`,
    '--label-5': `"${c.versionCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="evaluations-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="evaluations-heading">{c.evaluationsTitle}</h1>
          <p className="form-subtitle">{data?.isOwnOnly ? c.evaluationsOwnIntro : c.evaluationsIntro}</p>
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
          <div className="task-summary-toolbar">
            <h2>{c.evaluationsTitle}</h2>
            <Button id="evals-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
              <ArrowClockwiseIcon size={19} aria-hidden="true" />
            </Button>
          </div>

          <dl className="review-facts activity-metrics finance-metrics payment-metrics supervised-task-metrics">
            <div><dt>{c.totalEvalMetric}</dt><dd>{number(data.records.length)}</dd></div>
            <div><dt>{c.pendingEvalMetric}</dt><dd>{number(data.records.filter(r => r.status === 'PENDING_CONFIRMATION').length)}</dd></div>
            <div><dt>{c.avgRatingMetric}</dt><dd className="finance-available">{avg ? `${avg} / 10` : '—'}</dd></div>
          </dl>

          <search className="facility-tools">
            <div className="facility-search">
              <MagnifyingGlassIcon size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="evals-search">{c.search}</label>
              <input id="evals-search" type="search" maxLength={120} placeholder={c.search} value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
            </div>
            <Button id="evals-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="evals-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
              <SlidersHorizontalIcon size={18} aria-hidden="true" />
              {c.filters}
              {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
              <CaretDownIcon size={16} aria-hidden="true" />
            </Button>
          </search>

          <div id="evals-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
            <div className="accordion-content">
              <div className="facility-filter-fields">
                <AccordionSelect
                  id="evals-status-filter"
                  label={c.statusFilter}
                  value={statusFilter}
                  options={[{ value: '', label: c.allStatuses }, ...evaluationStatuses.map(s => ({ value: s, label: c[s] }))]}
                  onChange={v => { setStatusFilter(v); setPage(1) }}
                />
                <AccordionSelect
                  id="evals-rating-filter"
                  label={c.minRatingFilter}
                  value={minRating}
                  options={[
                    { value: '', label: c.allRatings },
                    ...[5, 6, 7, 8, 9, 10].map(n => ({ value: String(n), label: `${n}+ / 10` })),
                  ]}
                  onChange={v => { setMinRating(v); setPage(1) }}
                />
              </div>
            </div>
          </div>

          {filterCount > 0 && (
            <div className="facility-filter-chips">
              {statusFilter && (
                <Button className="facility-filter-chip" onClick={() => { setStatusFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.statusFilter}`}>
                  <span>{c[statusFilter as EvaluationStatus]}</span><XIcon size={14} aria-hidden="true" />
                </Button>
              )}
              {minRating && (
                <Button className="facility-filter-chip" onClick={() => { setMinRating(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.minRatingFilter}`}>
                  <span>{minRating}+ / 10</span><XIcon size={14} aria-hidden="true" />
                </Button>
              )}
            </div>
          )}

          <div className="area-result-heading facility-result-heading">
            <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
            {(q || filterCount > 0) && <Button className="text-button" onClick={() => { setQ(''); setStatusFilter(''); setMinRating(''); setPage(1) }}>{c.clearFilters}</Button>}
          </div>

          <AnimatedResults changeKey={JSON.stringify([q, statusFilter, minRating, current])}>
            {filtered.length ? (
              <div tabIndex={0} role="region" aria-labelledby="evals-caption" className="table-wrapper finance-table-wrap">
                <table className="finance-table task-table" style={tableLabels}>
                  <caption id="evals-caption">{c.evalTableCaption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.taskCol}</th>
                      <th scope="col">{c.projectDeptCol}</th>
                      <th scope="col">{c.ratingCol}</th>
                      <th scope="col">{c.statusCol}</th>
                      <th scope="col">{c.versionCol}</th>
                      <th scope="col" className="task-actions-col">{c.actionsCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.slice((current - 1) * 8, current * 8).map(r => {
                      const canEval = canSubmitEvaluation(data.identity, r.supervisorId)
                      return (
                        <tr key={r.id}>
                          <th scope="row">
                            <a className="activity-title-link" href={`/task-assignments/${encodeURIComponent(r.taskAssignmentId)}/evaluations`}>
                              {r.taskTitle}
                            </a>
                            <span className="field-hint finance-cell-sub">{r.volunteerName}</span>
                          </th>
                          <td>
                            <span>{r.projectName}</span>
                            <span className="field-hint finance-cell-sub">{r.departmentName}</span>
                          </td>
                          <td><strong>{number(r.overallRating)} / 10</strong></td>
                          <td className="task-status-cell">
                            <span className="facility-status" data-state={r.status === 'CONFIRMED' ? 'APPROVED' : r.status === 'RETURNED_FOR_REVISION' ? 'RETURNED' : 'PENDING'}>
                              <span aria-hidden="true" />{c[r.status]}
                            </span>
                          </td>
                          <td>v{number(r.currentVersion)}</td>
                          <td className="task-actions-col">
                            <div className="finance-row-actions">
                              <a className="secondary action-link finance-row-btn" href={`/task-assignments/${encodeURIComponent(r.taskAssignmentId)}/progress`}>
                                {c.openProgressAction}
                              </a>
                              {canEval && (
                                <a className="primary action-link finance-row-btn" href={`/task-assignments/${encodeURIComponent(r.taskAssignmentId)}/evaluations`}>
                                  {c.evaluateAction}
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="workspace-empty">{c.emptyEvals}</p>
            )}
          </AnimatedResults>

          <nav className="directory-pages" aria-label={t('portPage')}>
            <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
            <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
            <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
          </nav>
          <p className="workspace-footnote">{c.evaluationsFootnote}</p>
        </section>
      )}
    </section>
  )
}
