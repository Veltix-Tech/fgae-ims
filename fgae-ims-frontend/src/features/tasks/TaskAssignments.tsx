import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { taskWorkflowService } from '@task-workflow-adapter'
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
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  canReadTaskWorkflow,
  taskAssignmentStatuses,
  validateCreateTaskAssignmentInput,
  type TaskAssignOption,
  type TaskAssignmentRecord,
  type TaskAssignmentStatus,
  type TaskAssignmentsSnapshot,
  type VolunteerAssignOption,
} from '../../services/contracts/task-workflow'
import { projectDate } from '../projects/Projects'
import { taskWorkflowCopy } from './workflowCopy'

export function TaskAssignments() {
  const { locale, t } = useLocale()
  const c = taskWorkflowCopy[locale]

  const loader = useCallback((signal: AbortSignal) => taskWorkflowService.listTaskAssignments(undefined, signal), [])
  const { data, busy, error, load } = useOrganizationSession<TaskAssignmentsSnapshot>(loader, canReadTaskWorkflow)

  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => new URLSearchParams(location.search).get('q')?.slice(0, 120) ?? '')
  const [statusFilter, setStatusFilter] = useState(() => {
    const s = new URLSearchParams(location.search).get('status') ?? ''
    return taskAssignmentStatuses.some(x => x === s) ? s : ''
  })
  const [taskFilter, setTaskFilter] = useState(() => new URLSearchParams(location.search).get('taskId') ?? '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(new URLSearchParams(location.search).get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'status', 'taskId', 'page']) url.searchParams.delete(k)
    if (q) url.searchParams.set('q', q)
    if (statusFilter) url.searchParams.set('status', statusFilter)
    if (taskFilter) url.searchParams.set('taskId', taskFilter)
    if (page > 1) url.searchParams.set('page', String(page))
    history.replaceState(null, '', url)
  }, [q, statusFilter, taskFilter, page])

  async function advanceStatus(record: TaskAssignmentRecord) {
    const nextStatus = record.status === 'PENDING' ? 'IN_PROGRESS' : 'COMPLETED'
    setNotice(null)
    setActionError(null)
    setUpdatingId(record.id)
    try {
      await taskWorkflowService.updateTaskAssignmentStatus({
        id: record.id,
        version: record.version,
        status: nextStatus,
        idempotencyKey: crypto.randomUUID(),
      })
      setNotice(c.savedStatus)
      await load()
    } catch (err) {
      setActionError(t(organizationError(err)))
    } finally {
      setUpdatingId(null)
    }
  }

  const filtered = (data?.records ?? []).filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    if (taskFilter && r.taskId !== taskFilter) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.taskTitle} ${r.volunteerName} ${r.projectName} ${r.branchName} ${r.areaName}`.toLocaleLowerCase().includes(term)
  })
  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)
  const filterCount = Number(!!statusFilter) + Number(!!taskFilter)
  const taskFilterOptions = Array.from(new Map((data?.records ?? []).map(r => [r.taskId, r.taskTitle])).entries())

  const tableLabels = {
    '--label-2': `"${c.volunteerCol}"`,
    '--label-3': `"${c.locationCol}"`,
    '--label-4': `"${c.statusCol}"`,
    '--label-5': `"${c.progressCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="task-assignments-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="task-assignments-heading">{c.assignmentsTitle}</h1>
          <p className="form-subtitle">{c.assignmentsIntro}</p>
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
          {notice && <div className="membership-banner" data-tone="ok" role="status"><p>{notice}</p></div>}
          {actionError && <div className="feedback error" role="alert"><p>{actionError}</p></div>}

          {creating && data.canAssign && (
            <CreateTaskAssignmentForm
              tasks={data.taskOptions}
              volunteers={data.volunteerAssignmentOptions}
              onCancel={() => setCreating(false)}
              onSaved={async message => {
                setCreating(false)
                setNotice(message)
                await load()
              }}
            />
          )}

          <section className="application-card area-directory">
            <div className="directory-toolbar">
              <h2>{c.assignmentsTitle}</h2>
              {data.canAssign && !creating && (
                <Button className="primary directory-create" type="button" onClick={() => { setNotice(null); setActionError(null); setCreating(true) }}>
                  <PlusIcon size={18} aria-hidden="true" />
                  {c.assignTaskButton}
                </Button>
              )}
            </div>

            <dl className="review-facts activity-metrics finance-metrics payment-metrics">
              <div><dt>{c.totalMetric}</dt><dd>{number(data.records.length)}</dd></div>
              <div><dt>{c.inProgressMetric}</dt><dd>{number(data.records.filter(r => r.status === 'IN_PROGRESS').length)}</dd></div>
              <div><dt>{c.completedMetric}</dt><dd className="finance-available">{number(data.records.filter(r => r.status === 'COMPLETED').length)}</dd></div>
            </dl>

            <search className="facility-tools">
              <div className="facility-search">
                <MagnifyingGlassIcon size={20} aria-hidden="true" />
                <label className="sr-only" htmlFor="tassign-search">{c.search}</label>
                <input
                  id="tassign-search"
                  type="search"
                  maxLength={120}
                  placeholder={c.search}
                  value={q}
                  onChange={e => { setQ(e.target.value); setPage(1) }}
                />
              </div>
              <Button id="tassign-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="tassign-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
                <SlidersHorizontalIcon size={18} aria-hidden="true" />
                {c.filters}
                {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
                <CaretDownIcon size={16} aria-hidden="true" />
              </Button>
              <Button id="tassign-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </search>

            <div id="tassign-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
              <div className="accordion-content">
                <div className="facility-filter-fields">
                  <AccordionSelect
                    id="tassign-status-filter"
                    label={c.statusFilter}
                    value={statusFilter}
                    options={[{ value: '', label: c.allStatuses }, ...taskAssignmentStatuses.map(s => ({ value: s, label: c[s] }))]}
                    onChange={v => { setStatusFilter(v); setPage(1) }}
                  />
                  <AccordionSelect
                    id="tassign-task-filter"
                    label={c.taskFilter}
                    value={taskFilter}
                    options={[{ value: '', label: c.allTasks }, ...taskFilterOptions.map(([id, title]) => ({ value: id, label: title }))]}
                    onChange={v => { setTaskFilter(v); setPage(1) }}
                  />
                </div>
              </div>
            </div>

            {filterCount > 0 && (
              <div className="facility-filter-chips">
                {statusFilter && (
                  <Button className="facility-filter-chip" onClick={() => { setStatusFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.statusFilter}`}>
                    <span>{c[statusFilter as TaskAssignmentStatus]}</span><XIcon size={14} aria-hidden="true" />
                  </Button>
                )}
                {taskFilter && (
                  <Button className="facility-filter-chip" onClick={() => { setTaskFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.taskFilter}`}>
                    <span>{taskFilterOptions.find(([id]) => id === taskFilter)?.[1] ?? taskFilter}</span><XIcon size={14} aria-hidden="true" />
                  </Button>
                )}
              </div>
            )}

            <div className="area-result-heading facility-result-heading">
              <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
              {(q || filterCount > 0) && <Button className="text-button" onClick={() => { setQ(''); setStatusFilter(''); setTaskFilter(''); setPage(1) }}>{c.clearFilters}</Button>}
            </div>

            <AnimatedResults changeKey={JSON.stringify([q, statusFilter, taskFilter, current])}>
              {filtered.length ? (
                <div tabIndex={0} role="region" aria-labelledby="tassign-caption" className="table-wrapper finance-table-wrap">
                  <table className="finance-table task-table" style={tableLabels}>
                    <caption id="tassign-caption">{c.assignmentsCaption}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{c.taskCol}</th>
                        <th scope="col">{c.volunteerCol}</th>
                        <th scope="col">{c.locationCol}</th>
                        <th scope="col">{c.statusCol}</th>
                        <th scope="col">{c.progressCol}</th>
                        <th scope="col" className="task-actions-col">{c.actionsCol}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.slice((current - 1) * 8, current * 8).map(r => (
                        <tr key={r.id}>
                          <th scope="row">
                            <a className="activity-title-link" href={`/task-assignments/${encodeURIComponent(r.id)}/progress`}>{r.taskTitle}</a>
                            <span className="field-hint finance-cell-sub">{r.projectName} · {projectDate(r.assignedAt, locale)}</span>
                          </th>
                          <td>{r.volunteerName}</td>
                          <td>
                            <span>{r.branchName}</span>
                            <span className="field-hint finance-cell-sub">{r.areaName}</span>
                          </td>
                          <td className="task-status-cell">
                            <span className="facility-status" data-state={r.status === 'COMPLETED' ? 'APPROVED' : r.status === 'IN_PROGRESS' ? 'SUBMITTED' : 'PENDING'}>
                              <span aria-hidden="true" />{c[r.status]}
                            </span>
                          </td>
                          <td>
                            <span className="task-progress-inline">
                              <span className="task-progress-track" aria-hidden="true">
                                <span className="task-progress-fill" style={{ width: `${r.latestProgressPercent}%` }} />
                              </span>
                              <span>{number(r.latestProgressPercent)}%</span>
                            </span>
                          </td>
                          <td className="task-actions-col">
                            <div className="finance-row-actions">
                              <a className="secondary action-link finance-row-btn" href={`/task-assignments/${encodeURIComponent(r.id)}/progress`}>
                                {c.openProgress}
                              </a>
                              {r.canUpdateStatus && r.status !== 'COMPLETED' && (
                                <Button
                                  className="primary finance-row-btn"
                                  type="button"
                                  disabled={updatingId === r.id}
                                  onClick={() => void advanceStatus(r)}
                                >
                                  {r.status === 'PENDING' ? c.startButton : c.completeButton}
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="workspace-empty">{c.emptyAssignments}</p>
              )}
            </AnimatedResults>

            <nav className="directory-pages" aria-label={t('portPage')}>
              <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
              <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
              <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
            </nav>
            <p className="workspace-footnote">{c.assignmentsFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}

function CreateTaskAssignmentForm({
  tasks,
  volunteers,
  onCancel,
  onSaved,
}: {
  tasks: TaskAssignOption[]
  volunteers: VolunteerAssignOption[]
  onCancel: () => void
  onSaved: (message: string) => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = taskWorkflowCopy[locale]
  const [taskId, setTaskId] = useState(tasks[0]?.id ?? '')
  const [volunteerAssignmentId, setVolunteerAssignmentId] = useState(volunteers[0]?.id ?? '')
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)

  useUnsavedGuard(false, leave)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!taskId || !volunteerAssignmentId) {
      setFormError(c.assignRequired)
      return
    }
    const body = { taskId, volunteerAssignmentId }
    const payload = JSON.stringify(body)
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }
    setBusy(true)
    try {
      const validated = validateCreateTaskAssignmentInput({ ...body, idempotencyKey: operation.current.key })
      await taskWorkflowService.createTaskAssignment(validated)
      leave.current = true
      await onSaved(c.savedAssign)
    } catch (err) {
      const key = organizationError(err)
      setFormError(key === 'orgDuplicate' ? c.duplicateAssign : t(key))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="application-card" aria-labelledby="tassign-form-heading">
      <h2 id="tassign-form-heading">{c.createAssignHeading}</h2>
      {formError && <div className="feedback error" role="alert"><p>{formError}</p></div>}
      {!tasks.length ? (
        <p className="workspace-empty">{c.noAssignableTasks}</p>
      ) : !volunteers.length ? (
        <p className="workspace-empty">{c.noVolunteerOptions}</p>
      ) : (
        <form noValidate onSubmit={e => void onSubmit(e)}>
          <div className="finance-form-grid">
            <AccordionSelect
              id="tassign-task-select"
              label={c.taskLabel}
              value={taskId}
              options={tasks.map(x => ({ value: x.id, label: `${x.title} (${x.projectName})` }))}
              onChange={v => setTaskId(v)}
            />
            <AccordionSelect
              id="tassign-vol-select"
              label={c.volunteerAssignLabel}
              value={volunteerAssignmentId}
              options={volunteers.map(v => ({ value: v.id, label: `${v.volunteerName} · ${v.branchName}` }))}
              onChange={v => setVolunteerAssignmentId(v)}
            />
          </div>
          <div className="review-actions">
            <Button className="secondary" type="button" onClick={onCancel}>{c.cancelButton}</Button>
            <Button className="primary" type="submit" disabled={busy}>
              {busy ? c.saving : c.saveAssignButton}
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
