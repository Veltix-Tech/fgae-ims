import { useCallback, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { taskService } from '@tasks-adapter'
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
import { DatePicker } from '../../components/DatePicker'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  canReadProjectTasks,
  taskPriorities,
  validateProjectTaskInput,
  type DepartmentOption,
  type ProjectTaskRecord,
  type ProjectTasksSnapshot,
  type TaskPriority,
} from '../../services/contracts/tasks'
import { projectDate } from '../projects/Projects'
import { tasksCopy } from './copy'

export function ProjectTasks({ projectId }: { projectId: string }) {
  const { locale, t } = useLocale()
  const c = tasksCopy[locale]

  const loader = useCallback((signal: AbortSignal) => taskService.listProjectTasks(projectId, signal), [projectId])
  const { data, busy, error, load } = useOrganizationSession<ProjectTasksSnapshot>(loader, canReadProjectTasks)

  const [editing, setEditing] = useState<ProjectTaskRecord | 'new' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [deptFilter, setDeptFilter] = useState('')
  const [page, setPage] = useState(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filtered = (data?.tasks ?? []).filter(r => {
    if (priorityFilter && r.priority !== priorityFilter) return false
    if (deptFilter && r.departmentId !== deptFilter) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.title} ${r.departmentName} ${r.description ?? ''} ${r.expectedDeliverables ?? ''}`.toLocaleLowerCase().includes(term)
  })
  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)
  const filterCount = Number(!!priorityFilter) + Number(!!deptFilter)

  const tableLabels = {
    '--label-2': `"${c.deptCol}"`,
    '--label-3': `"${c.priorityCol}"`,
    '--label-4': `"${c.datesCol}"`,
    '--label-5': `"${c.supervisorCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="project-tasks-heading">
      <a className="text-link" href={`/projects/${encodeURIComponent(projectId)}`}>{c.backProject}</a>

      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="project-tasks-heading">{data ? `${c.title}: ${data.projectName}` : c.title}</h1>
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
            <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && (
        <div className="membership-stack">
          {notice && (
            <div className="membership-banner" data-tone="ok" role="status">
              <p>{notice}</p>
            </div>
          )}

          {editing && data.canWrite && (
            <TaskFormPanel
              key={editing === 'new' ? 'new' : `${editing.id}:${editing.version}`}
              projectId={data.projectId}
              departments={data.departments}
              record={editing === 'new' ? null : editing}
              onCancel={() => setEditing(null)}
              onSaved={async message => {
                setEditing(null)
                setNotice(message)
                await load()
              }}
              reload={load}
            />
          )}

          <section className="application-card area-directory">
            <div className="directory-toolbar">
              <h2>{c.title}</h2>
              {data.canWrite && !editing && (
                <Button className="primary directory-create" type="button" onClick={() => { setNotice(null); setEditing('new') }}>
                  <PlusIcon size={18} aria-hidden="true" />
                  {c.createButton}
                </Button>
              )}
            </div>

            <dl className="review-facts activity-metrics finance-metrics payment-metrics">
              <div><dt>{c.totalMetric}</dt><dd>{number(data.tasks.length)}</dd></div>
              <div><dt>{c.highMetric}</dt><dd>{number(data.tasks.filter(x => x.priority === 'HIGH' || x.priority === 'URGENT').length)}</dd></div>
              <div><dt>{c.supervisedMetric}</dt><dd className="finance-available">{number(data.tasks.filter(x => !!x.supervisorId).length)}</dd></div>
            </dl>

            <search className="facility-tools">
              <div className="facility-search">
                <MagnifyingGlassIcon size={20} aria-hidden="true" />
                <label className="sr-only" htmlFor="tasks-search">{c.search}</label>
                <input
                  id="tasks-search"
                  type="search"
                  maxLength={120}
                  placeholder={c.search}
                  value={q}
                  onChange={e => { setQ(e.target.value); setPage(1) }}
                />
              </div>
              <Button id="tasks-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="tasks-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
                <SlidersHorizontalIcon size={18} aria-hidden="true" />
                {c.filters}
                {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
                <CaretDownIcon size={16} aria-hidden="true" />
              </Button>
              <Button id="tasks-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </search>

            <div id="tasks-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
              <div className="accordion-content">
                <div className="facility-filter-fields">
                  <AccordionSelect
                    id="tasks-priority-filter"
                    label={c.priorityFilter}
                    value={priorityFilter}
                    options={[{ value: '', label: c.allPriorities }, ...taskPriorities.map(p => ({ value: p, label: c[p] }))]}
                    onChange={v => { setPriorityFilter(v); setPage(1) }}
                  />
                  <AccordionSelect
                    id="tasks-dept-filter"
                    label={c.departmentFilter}
                    value={deptFilter}
                    options={[{ value: '', label: c.allDepartments }, ...data.departments.map(d => ({ value: d.id, label: d.name }))]}
                    onChange={v => { setDeptFilter(v); setPage(1) }}
                  />
                </div>
              </div>
            </div>

            {filterCount > 0 && (
              <div className="facility-filter-chips">
                {priorityFilter && (
                  <Button className="facility-filter-chip" onClick={() => { setPriorityFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.priorityFilter}`}>
                    <span>{c[priorityFilter as TaskPriority]}</span><XIcon size={14} aria-hidden="true" />
                  </Button>
                )}
                {deptFilter && (
                  <Button className="facility-filter-chip" onClick={() => { setDeptFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.departmentFilter}`}>
                    <span>{data.departments.find(d => d.id === deptFilter)?.name ?? deptFilter}</span><XIcon size={14} aria-hidden="true" />
                  </Button>
                )}
              </div>
            )}

            <div className="area-result-heading facility-result-heading">
              <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
              {(q || filterCount > 0) && <Button className="text-button" onClick={() => { setQ(''); setPriorityFilter(''); setDeptFilter(''); setPage(1) }}>{c.clearFilters}</Button>}
            </div>

            <AnimatedResults changeKey={JSON.stringify([q, priorityFilter, deptFilter, current])}>
              {filtered.length ? (
                <div tabIndex={0} role="region" aria-labelledby="project-tasks-caption" className="table-wrapper finance-table-wrap">
                  <table className="finance-table tasks-table task-table" style={tableLabels}>
                    <caption id="project-tasks-caption">{c.tableCaption}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{c.taskCol}</th>
                        <th scope="col">{c.deptCol}</th>
                        <th scope="col">{c.priorityCol}</th>
                        <th scope="col">{c.datesCol}</th>
                        <th scope="col">{c.supervisorCol}</th>
                        <th scope="col" className="task-actions-col">{c.actionsCol}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.slice((current - 1) * 8, current * 8).map(r => (
                        <tr key={r.id}>
                          <th scope="row">
                            <span>{r.title}</span>
                            {r.expectedDeliverables && <span className="field-hint finance-cell-sub">{r.expectedDeliverables}</span>}
                          </th>
                          <td>{r.departmentName}</td>
                          <td>
                            <span
                              className="facility-status"
                              data-state={r.priority === 'URGENT' ? 'REJECTED' : r.priority === 'HIGH' ? 'PENDING' : r.priority === 'MEDIUM' ? 'SUBMITTED' : 'DRAFT'}
                            >
                              <span aria-hidden="true" />{c[r.priority]}
                            </span>
                          </td>
                          <td>
                            {r.startDate ? projectDate(r.startDate, locale) : '—'} – {r.dueDate ? projectDate(r.dueDate, locale) : '—'}
                          </td>
                          <td>{r.supervisorName ?? c.unassigned}</td>
                          <td className="task-actions-col">
                            <div className="finance-row-actions">
                              <a className="secondary action-link finance-row-btn" href={`/tasks/${encodeURIComponent(r.id)}/supervisors`}>
                                {c.supervisorsLink}
                              </a>
                              {data.canWrite && (
                                <Button
                                  className="secondary finance-row-btn"
                                  type="button"
                                  aria-label={`${c.editButton}: ${r.title}`}
                                  onClick={() => { setNotice(null); setEditing(r) }}
                                >
                                  {c.editButton}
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

function TaskFormPanel({
  projectId,
  departments,
  record,
  onCancel,
  onSaved,
  reload,
}: {
  projectId: string
  departments: DepartmentOption[]
  record: ProjectTaskRecord | null
  onCancel: () => void
  onSaved: (message: string) => Promise<void>
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = tasksCopy[locale]

  const defaultDept = record?.departmentId ?? departments[0]?.id ?? ''
  const [title, setTitle] = useState(record?.title ?? '')
  const [departmentId, setDepartmentId] = useState(defaultDept)
  const [priority, setPriority] = useState<TaskPriority>(record?.priority ?? 'MEDIUM')
  const [startDate, setStartDate] = useState(record?.startDate ?? '')
  const [dueDate, setDueDate] = useState(record?.dueDate ?? '')
  const [description, setDescription] = useState(record?.description ?? '')
  const [expectedDeliverables, setDeliverables] = useState(record?.expectedDeliverables ?? '')

  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)

  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)

  const baseline = JSON.stringify({
    title: record?.title ?? '',
    departmentId: defaultDept,
    priority: record?.priority ?? 'MEDIUM',
    startDate: record?.startDate ?? '',
    dueDate: record?.dueDate ?? '',
    description: record?.description ?? '',
    expectedDeliverables: record?.expectedDeliverables ?? '',
  })
  const current = JSON.stringify({ title, departmentId, priority, startDate, dueDate, description, expectedDeliverables })
  useUnsavedGuard(current !== baseline, leave)

  const titleValid = title.trim().length >= 2 && title.trim().length <= 150
  const datesValid = !startDate || !dueDate || dueDate >= startDate
  const titleErr = !titleValid && (submitted || !!touched.title)
  const dateErr = !datesValid && (submitted || !!touched.dueDate)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    setFormError(null)
    setStaleConflict(false)

    if (!titleValid) { setFormError(c.titleInvalid); document.getElementById('task-title')?.focus({ preventScroll: true }); return }
    if (!datesValid) { setFormError(c.dateInvalid); document.getElementById('task-due')?.focus({ preventScroll: true }); return }

    const body = {
      projectId,
      departmentId,
      title: title.trim(),
      description: description.trim() || null,
      priority,
      startDate: startDate || null,
      dueDate: dueDate || null,
      expectedDeliverables: expectedDeliverables.trim() || null,
    }
    const payload = JSON.stringify({ taskId: record?.id ?? null, ...body })
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }

    setBusy(true)
    try {
      const validated = validateProjectTaskInput({ ...body, idempotencyKey: operation.current.key })
      if (record) {
        await taskService.updateTask({ ...validated, taskId: record.id, version: record.version })
        leave.current = true
        await onSaved(c.savedEdit)
      } else {
        await taskService.createTask(validated)
        leave.current = true
        await onSaved(c.savedCreate)
      }
    } catch (err) {
      const key = organizationError(err)
      if (key === 'orgStale') {
        setStaleConflict(true)
        setFormError(c.staleConflictNote)
      } else {
        setFormError(t(key))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="application-card" aria-labelledby="task-form-heading">
      <h2 id="task-form-heading">{record ? c.editHeading : c.createHeading}</h2>
      {formError && (
        <div className="feedback error" role="alert">
          <p>{formError}</p>
          {staleConflict && <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>}
        </div>
      )}
      <form noValidate onSubmit={e => void onSubmit(e)}>
        <div className="field">
          <label htmlFor="task-title">{c.titleLabel} <span aria-hidden="true">*</span></label>
          <input
            id="task-title"
            type="text"
            maxLength={150}
            value={title}
            aria-invalid={titleErr ? 'true' : 'false'}
            aria-describedby={titleErr ? 'task-title-error' : undefined}
            onBlur={() => setTouched(p => ({ ...p, title: true }))}
            onChange={e => setTitle(e.target.value)}
          />
          {titleErr && <span id="task-title-error" className="field-error">{c.titleInvalid}</span>}
        </div>

        <div className="finance-form-grid">
          <AccordionSelect
            id="task-department"
            label={c.deptLabel}
            value={departmentId}
            options={departments.map(d => ({ value: d.id, label: d.name }))}
            onChange={v => setDepartmentId(v)}
          />
          <AccordionSelect
            id="task-priority"
            label={c.priorityLabel}
            value={priority}
            options={taskPriorities.map(p => ({ value: p, label: c[p] }))}
            onChange={v => setPriority(v as TaskPriority)}
          />
          <div className="field">
            <label htmlFor="task-start">{c.startDateLabel}</label>
            <DatePicker id="task-start" value={startDate} onChange={v => setStartDate(v)} />
          </div>
          <div className="field">
            <label htmlFor="task-due">{c.dueDateLabel}</label>
            <DatePicker
              id="task-due"
              value={dueDate}
              aria-invalid={dateErr ? 'true' : 'false'}
              aria-describedby={dateErr ? 'task-due-error' : undefined}
              onBlur={() => setTouched(p => ({ ...p, dueDate: true }))}
              onChange={v => setDueDate(v)}
            />
            {dateErr && <span id="task-due-error" className="field-error">{c.dateInvalid}</span>}
          </div>
        </div>

        <div className="field">
          <label htmlFor="task-description">{c.descriptionLabel}</label>
          <textarea id="task-description" rows={2} maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="task-deliverables">{c.deliverablesLabel}</label>
          <textarea id="task-deliverables" rows={2} maxLength={5000} value={expectedDeliverables} onChange={e => setDeliverables(e.target.value)} />
        </div>

        <div className="review-actions">
          <Button className="secondary" type="button" onClick={onCancel}>{c.cancelButton}</Button>
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.saving : record ? c.saveEdit : c.saveCreate}
          </Button>
        </div>
      </form>
    </section>
  )
}
