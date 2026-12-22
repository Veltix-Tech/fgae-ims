import { useCallback, useState } from 'react'
import { evaluationService } from '@evaluations-adapter'
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  PaperclipIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { canReadMyTaskProgress, type MyTaskProgressSnapshot } from '../../services/contracts/evaluations'
import { taskProgressStatuses, type TaskProgressStatus } from '../../services/contracts/task-workflow'
import { projectDate } from '../projects/Projects'
import { evaluationsCopy } from './copy'

export function MyTaskProgress() {
  const { locale, t } = useLocale()
  const c = evaluationsCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback((signal: AbortSignal) => evaluationService.listMyProgress(signal), [])
  const { data, busy, error, load } = useOrganizationSession<MyTaskProgressSnapshot>(loader, canReadMyTaskProgress)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const filtered = (data?.submissions ?? []).filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.taskTitle} ${r.projectName} ${r.description}`.toLocaleLowerCase().includes(term)
  })
  const filterCount = Number(!!statusFilter)

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="my-task-progress-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="my-task-progress-heading">{c.myProgressTitle}</h1>
          <p className="form-subtitle">{c.myProgressIntro}</p>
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
            <h2>{c.myProgressTitle}</h2>
            <Button id="my-prog-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
              <ArrowClockwiseIcon size={19} aria-hidden="true" />
            </Button>
          </div>

          <dl className="review-facts activity-metrics finance-metrics payment-metrics supervised-task-metrics">
            <div><dt>{c.totalUpdatesMetric}</dt><dd>{number(data.submissions.length)}</dd></div>
            <div><dt>{c.approvedMetric}</dt><dd className="finance-available">{number(data.submissions.filter(s => s.status === 'APPROVED').length)}</dd></div>
            <div><dt>{c.revisionMetric}</dt><dd>{number(data.submissions.filter(s => s.status === 'REVISION_REQUESTED').length)}</dd></div>
          </dl>

          <search className="facility-tools">
            <div className="facility-search">
              <MagnifyingGlassIcon size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="my-prog-search">{c.search}</label>
              <input id="my-prog-search" type="search" maxLength={120} placeholder={c.search} value={q} onChange={e => setQ(e.target.value)} />
            </div>
            <Button id="my-prog-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="my-prog-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
              <SlidersHorizontalIcon size={18} aria-hidden="true" />
              {c.filters}
              {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
              <CaretDownIcon size={16} aria-hidden="true" />
            </Button>
          </search>

          <div id="my-prog-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
            <div className="accordion-content">
              <div className="facility-filter-fields">
                <AccordionSelect
                  id="my-prog-status-filter"
                  label={c.statusFilter}
                  value={statusFilter}
                  options={[{ value: '', label: c.allStatuses }, ...taskProgressStatuses.map(s => ({ value: s, label: c[s] }))]}
                  onChange={v => setStatusFilter(v)}
                />
              </div>
            </div>
          </div>

          {filterCount > 0 && (
            <div className="facility-filter-chips">
              <Button className="facility-filter-chip" onClick={() => setStatusFilter('')} aria-label={`${c.removeFilter}: ${c.statusFilter}`}>
                <span>{c[statusFilter as TaskProgressStatus]}</span><XIcon size={14} aria-hidden="true" />
              </Button>
            </div>
          )}

          <div className="area-result-heading facility-result-heading">
            <h3>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
            {(q || filterCount > 0) && <Button className="text-button" onClick={() => { setQ(''); setStatusFilter('') }}>{c.clearFilters}</Button>}
          </div>

          <AnimatedResults changeKey={JSON.stringify([q, statusFilter])}>
            {filtered.length ? (
              <ul className="supervised-task-list">
                {filtered.map(sub => (
                  <li key={sub.id} className="supervised-task-card">
                    <div className="supervised-task-head">
                      <div className="supervised-task-title-wrap">
                        <h4 className="supervised-task-title">{sub.taskTitle}</h4>
                        <p className="supervised-task-sub">{sub.projectName} · {sub.departmentName} · <time dateTime={sub.submittedAt}>{projectDate(sub.submittedAt, locale)}</time></p>
                      </div>
                      <span className="facility-status" data-state={sub.status === 'APPROVED' ? 'APPROVED' : sub.status === 'REVISION_REQUESTED' ? 'RETURNED' : 'SUBMITTED'}>
                        <span aria-hidden="true" />{c[sub.status]}
                      </span>
                    </div>

                    <div className="task-progress-inline">
                      <span className="task-progress-track" aria-hidden="true">
                        <span className="task-progress-fill" style={{ width: `${sub.progressPercent}%` }} />
                      </span>
                      <span>{number(sub.progressPercent)}%</span>
                    </div>

                    <div className="supervised-task-details">
                      <p className="supervised-task-detail-value">{sub.description}</p>
                      {sub.workCompleted && (
                        <div className="supervised-task-detail-row">
                          <span className="supervised-task-detail-label">{c.workCompletedHeading}</span>
                          <p className="supervised-task-detail-value">{sub.workCompleted}</p>
                        </div>
                      )}
                      {sub.challenges && (
                        <div className="supervised-task-detail-row">
                          <span className="supervised-task-detail-label">{c.challengesHeading}</span>
                          <p className="supervised-task-detail-value">{sub.challenges}</p>
                        </div>
                      )}
                    </div>

                    {sub.evidence.length > 0 && (
                      <ul className="task-evidence-list">
                        {sub.evidence.map(ev => (
                          <li key={ev.id}>
                            <PaperclipIcon size={15} aria-hidden="true" />
                            <span>{ev.originalName}</span>
                            <span className="field-hint">({Math.max(1, Math.round(ev.byteSize / 1024))} KB)</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {sub.reviews.length > 0 && (
                      <div className="supervised-eligible-panel">
                        <h5 className="supervised-eligible-title">{c.reviewsHeading}</h5>
                        <dl className="supervised-eligible-list">
                          {sub.reviews.map(r => (
                            <div key={r.id} className="supervised-eligible-item">
                              <dt>
                                <span>{r.reviewerName}</span>
                                <span className="facility-status" data-state={r.decision === 'APPROVED' ? 'APPROVED' : 'RETURNED'}>
                                  <span aria-hidden="true" />{c[r.decision]}
                                </span>
                              </dt>
                              <dd>{r.notes ?? '—'} · <time dateTime={r.reviewedAt}>{projectDate(r.reviewedAt, locale)}</time></dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}

                    <div className="supervised-task-footer">
                      <a className="secondary action-link finance-row-btn" href={`/task-assignments/${encodeURIComponent(sub.taskAssignmentId)}/progress`}>
                        <span>{c.openProgress}</span>
                        <ArrowRightIcon size={15} aria-hidden="true" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="workspace-empty">{data.submissions.length ? c.emptyMyProgress : c.noMyProgress}</p>
            )}
          </AnimatedResults>

          <p className="workspace-footnote">{c.myProgressFootnote}</p>
        </section>
      )}
    </section>
  )
}
