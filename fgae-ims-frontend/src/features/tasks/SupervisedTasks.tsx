import { useCallback, useState } from 'react'
import { taskService } from '@tasks-adapter'
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CaretDownIcon,
  ClipboardTextIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  UsersThreeIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canReadSupervisedTasks,
  taskPriorities,
  type EligibleVolunteer,
  type SupervisedTasksSnapshot,
  type TaskPriority,
} from '../../services/contracts/tasks'
import { projectDate } from '../projects/Projects'
import { tasksCopy } from './copy'

const priorityState: Record<TaskPriority, string> = {
  URGENT: 'REJECTED',
  HIGH: 'PENDING',
  MEDIUM: 'SUBMITTED',
  LOW: 'DRAFT',
}

export function SupervisedTasks() {
  const { locale, t } = useLocale()
  const c = tasksCopy[locale]

  const loader = useCallback((signal: AbortSignal) => taskService.listSupervisedTasks(signal), [])
  const { data, busy, error, load } = useOrganizationSession<SupervisedTasksSnapshot>(loader, canReadSupervisedTasks)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)
  const [eligibleByTask, setEligibleByTask] = useState<Record<string, EligibleVolunteer[]>>({})
  const [loadingEligible, setLoadingEligible] = useState<string | null>(null)
  const [eligibleError, setEligibleError] = useState<string | null>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  async function toggleEligible(taskId: string) {
    if (openTaskId === taskId) {
      setOpenTaskId(null)
      return
    }
    setOpenTaskId(taskId)
    setEligibleError(null)
    if (eligibleByTask[taskId]) return
    setLoadingEligible(taskId)
    try {
      const res = await taskService.listEligibleVolunteers(taskId)
      setEligibleByTask(prev => ({ ...prev, [taskId]: res.volunteers }))
    } catch (err) {
      setEligibleError(t(organizationError(err)))
    } finally {
      setLoadingEligible(null)
    }
  }

  const filtered = (data?.tasks ?? []).filter(r => {
    if (priorityFilter && r.priority !== priorityFilter) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.title} ${r.projectName} ${r.departmentName} ${r.expectedDeliverables ?? ''}`.toLocaleLowerCase().includes(term)
  })
  const filterCount = Number(!!priorityFilter)

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="supervised-tasks-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="supervised-tasks-heading">{c.supervisedTitle}</h1>
          <p className="form-subtitle">{c.supervisedIntro}</p>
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
            <h2>{c.supervisedTitle}</h2>
          </div>

          <dl className="review-facts activity-metrics finance-metrics payment-metrics supervised-task-metrics">
            <div><dt>{c.totalMetric}</dt><dd>{number(data.tasks.length)}</dd></div>
            <div><dt>{c.highMetric}</dt><dd>{number(data.tasks.filter(x => x.priority === 'HIGH' || x.priority === 'URGENT').length)}</dd></div>
            <div><dt>{c.eligibleHeading}</dt><dd className="finance-available">{number(data.tasks.reduce((s, x) => s + x.eligibleCount, 0))}</dd></div>
          </dl>

          <search className="facility-tools">
            <div className="facility-search">
              <MagnifyingGlassIcon size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="sup-tasks-search">{c.search}</label>
              <input
                id="sup-tasks-search"
                type="search"
                maxLength={120}
                placeholder={c.search}
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </div>
            <Button id="sup-tasks-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="sup-tasks-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
              <SlidersHorizontalIcon size={18} aria-hidden="true" />
              {c.filters}
              {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
              <CaretDownIcon size={16} aria-hidden="true" />
            </Button>
            <Button id="sup-tasks-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
              <ArrowClockwiseIcon size={19} aria-hidden="true" />
            </Button>
          </search>

          <div id="sup-tasks-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
            <div className="accordion-content">
              <div className="facility-filter-fields">
                <AccordionSelect
                  id="sup-tasks-priority-filter"
                  label={c.priorityFilter}
                  value={priorityFilter}
                  options={[{ value: '', label: c.allPriorities }, ...taskPriorities.map(p => ({ value: p, label: c[p] }))]}
                  onChange={v => setPriorityFilter(v)}
                />
              </div>
            </div>
          </div>

          {filterCount > 0 && (
            <div className="facility-filter-chips">
              <Button className="facility-filter-chip" onClick={() => setPriorityFilter('')} aria-label={`${c.removeFilter}: ${c.priorityFilter}`}>
                <span>{c[priorityFilter as TaskPriority]}</span><XIcon size={14} aria-hidden="true" />
              </Button>
            </div>
          )}

          <div className="area-result-heading facility-result-heading">
            <h3>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
            {(q || filterCount > 0) && <Button className="text-button" onClick={() => { setQ(''); setPriorityFilter('') }}>{c.clearFilters}</Button>}
          </div>

          <AnimatedResults changeKey={JSON.stringify([q, priorityFilter])}>
            {filtered.length ? (
              <ul className="supervised-task-list">
                {filtered.map(task => {
                  const isOpen = openTaskId === task.id
                  const volunteers = eligibleByTask[task.id] ?? []
                  const activeVolunteers = volunteers.filter(v => v.status === 'ACTIVE').length
                  const panelId = `eligible-panel-${task.id}`
                  return (
                    <li key={task.id} className="supervised-task-card">
                      <div className="supervised-task-head">
                        <div className="supervised-task-title-group">
                          <span className="supervised-task-icon" aria-hidden="true">
                            <ClipboardTextIcon size={20} weight="regular" />
                          </span>
                          <div className="supervised-task-title-wrap">
                            <h4 className="supervised-task-title">{task.title}</h4>
                            <p className="supervised-task-sub">{task.projectName}</p>
                          </div>
                        </div>
                        <span className="facility-status" data-state={priorityState[task.priority]}>
                          <span aria-hidden="true" />{c[task.priority]}
                        </span>
                      </div>

                      <dl className="supervised-task-meta">
                        <div>
                          <dt>{c.deptLabel}</dt>
                          <dd>{task.departmentName}</dd>
                        </div>
                        <div>
                          <dt>{c.startLabel}</dt>
                          <dd>{task.startDate ? projectDate(task.startDate, locale) : c.noDate}</dd>
                        </div>
                        <div>
                          <dt>{c.dueLabel}</dt>
                          <dd>{task.dueDate ? projectDate(task.dueDate, locale) : c.noDate}</dd>
                        </div>
                        <div>
                          <dt>{c.assignedLabel}</dt>
                          <dd><time dateTime={task.assignedAt}>{projectDate(task.assignedAt, locale)}</time></dd>
                        </div>
                      </dl>

                      {(task.expectedDeliverables || task.notes) && (
                        <div className="supervised-task-details">
                          {task.expectedDeliverables && (
                            <div className="supervised-task-detail-row">
                              <span className="supervised-task-detail-label">{c.deliverablesHeading}</span>
                              <p className="supervised-task-detail-value">{task.expectedDeliverables}</p>
                            </div>
                          )}
                          {task.notes && (
                            <div className="supervised-task-detail-row">
                              <span className="supervised-task-detail-label">{c.notesLabel}</span>
                              <p className="supervised-task-detail-value">{task.notes}</p>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="supervised-task-footer">
                        <a className="secondary action-link finance-row-btn" href={`/projects/${encodeURIComponent(task.projectId)}/tasks`}>
                          <span>{c.openProjectTasks}</span>
                          <ArrowRightIcon size={15} aria-hidden="true" />
                        </a>
                        <Button
                          className="primary finance-row-btn supervised-toggle-btn"
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => void toggleEligible(task.id)}
                        >
                          <UsersThreeIcon size={16} aria-hidden="true" />
                          <span>{isOpen ? c.hideEligible : `${c.showEligible} (${number(task.eligibleCount)})`}</span>
                          <CaretDownIcon size={14} className="supervised-toggle-caret" aria-hidden="true" />
                        </Button>
                      </div>

                      {isOpen && (
                        <div id={panelId} className="supervised-eligible-panel">
                          <div className="supervised-eligible-head">
                            <h5 className="supervised-eligible-title">
                              <UsersThreeIcon size={16} aria-hidden="true" />
                              <span>{c.eligibleHeading}</span>
                              <span className="application-count">{number(loadingEligible === task.id ? task.eligibleCount : volunteers.length)}</span>
                            </h5>
                            {loadingEligible !== task.id && !eligibleError && volunteers.length > 0 && (
                              <p className="supervised-eligible-summary">
                                {number(activeVolunteers)} {c.activeSummary}
                              </p>
                            )}
                          </div>
                          {loadingEligible === task.id && (
                            <p className="supervised-eligible-state" role="status">
                              <span className="spinner" aria-hidden="true" />
                              {c.loadingEligible}
                            </p>
                          )}
                          {eligibleError && <p className="field-error" role="alert">{eligibleError}</p>}
                          {loadingEligible !== task.id && !eligibleError && (
                            volunteers.length ? (
                              <dl className="supervised-eligible-list">
                                {volunteers.map(v => (
                                  <div key={v.id} className="supervised-eligible-item">
                                    <dt>
                                      <span>{v.name}</span>
                                      <span className="facility-status" data-state={v.status}>
                                        <span aria-hidden="true" />{c[v.status]}
                                      </span>
                                    </dt>
                                    <dd>{v.branchName} · {v.areaName}</dd>
                                  </div>
                                ))}
                              </dl>
                            ) : (
                              <p className="field-hint">{c.noEligible}</p>
                            )
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="workspace-empty">{data.tasks.length ? c.empty : c.noSupervised}</p>
            )}
          </AnimatedResults>

          <p className="workspace-footnote">{c.footnote}</p>
        </section>
      )}
    </section>
  )
}
