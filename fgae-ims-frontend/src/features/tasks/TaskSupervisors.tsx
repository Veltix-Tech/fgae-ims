import { useCallback, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { taskWorkflowService } from '@task-workflow-adapter'
import { ArrowClockwiseIcon } from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  canReadTaskWorkflow,
  validateAssignSupervisorInput,
  type SupervisorOption,
  type TaskSupervisorHistorySnapshot,
} from '../../services/contracts/task-workflow'
import { projectDate } from '../projects/Projects'
import { taskWorkflowCopy } from './workflowCopy'

export function TaskSupervisors({ taskId }: { taskId: string }) {
  const { locale, t } = useLocale()
  const c = taskWorkflowCopy[locale]

  const loader = useCallback((signal: AbortSignal) => taskWorkflowService.listTaskSupervisors(taskId, signal), [taskId])
  const { data, busy, error, load } = useOrganizationSession<TaskSupervisorHistorySnapshot>(loader, canReadTaskWorkflow)
  const [notice, setNotice] = useState<string | null>(null)

  const active = data?.assignments.find(a => a.status === 'ACTIVE') ?? null
  const tableLabels = {
    '--label-2': `"${c.statusCol}"`,
    '--label-3': `"${c.assignedByCol}"`,
    '--label-4': `"${c.assignedAtCol}"`,
    '--label-5': `"${c.endedAtCol}"`,
    '--label-6': `"${c.notesCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="task-supervisors-heading">
      {data ? (
        <a className="text-link" href={`/projects/${encodeURIComponent(data.projectId)}/tasks`}>{c.backProjectTasks}</a>
      ) : null}

      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="task-supervisors-heading">{data ? `${c.supervisorsTitle}: ${data.taskTitle}` : c.supervisorsTitle}</h1>
          <p className="form-subtitle">{c.supervisorsIntro}</p>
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

          <section className="application-card area-directory">
            <div className="task-summary-toolbar">
              <h2>{c.currentSupervisorHeading}</h2>
              <Button id="task-sup-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>
            <dl className="supervised-task-meta">
              <div><dt>{c.projectLabel}</dt><dd>{data.projectName}</dd></div>
              <div><dt>{c.deptLabel}</dt><dd>{data.departmentName}</dd></div>
              <div><dt>{c.supervisorCol}</dt><dd>{active ? active.supervisorName : c.unassigned}</dd></div>
              <div><dt>{c.assignedAtCol}</dt><dd>{active ? projectDate(active.assignedAt, locale) : '—'}</dd></div>
            </dl>
          </section>

          {data.canAssign && (
            <AssignSupervisorForm
              key={`${data.taskId}:${active?.id ?? 'none'}`}
              taskId={data.taskId}
              options={data.supervisorOptions}
              currentSupervisorId={active?.supervisorId ?? ''}
              isReassign={!!active}
              onSaved={async message => {
                setNotice(message)
                await load()
              }}
            />
          )}

          <section className="application-card area-directory">
            <h2>{c.supervisorHistoryHeading}</h2>
            {data.assignments.length ? (
              <div tabIndex={0} role="region" aria-labelledby="task-sup-caption" className="table-wrapper finance-table-wrap">
                <table className="finance-table" style={tableLabels}>
                  <caption id="task-sup-caption">{c.supervisorCaption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.supervisorCol}</th>
                      <th scope="col">{c.statusCol}</th>
                      <th scope="col">{c.assignedByCol}</th>
                      <th scope="col">{c.assignedAtCol}</th>
                      <th scope="col">{c.endedAtCol}</th>
                      <th scope="col">{c.notesCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.assignments.map(r => (
                      <tr key={r.id}>
                        <th scope="row">{r.supervisorName}</th>
                        <td>
                          <span className="facility-status" data-state={r.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE'}>
                            <span aria-hidden="true" />{c[r.status]}
                          </span>
                        </td>
                        <td>{r.assignedByName}</td>
                        <td><time dateTime={r.assignedAt}>{projectDate(r.assignedAt, locale)}</time></td>
                        <td>{r.endedAt ? <time dateTime={r.endedAt}>{projectDate(r.endedAt, locale)}</time> : '—'}</td>
                        <td>{r.notes ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="workspace-empty">{c.noSupervisors}</p>
            )}
            <p className="workspace-footnote">{c.supervisorFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}

function AssignSupervisorForm({
  taskId,
  options,
  currentSupervisorId,
  isReassign,
  onSaved,
}: {
  taskId: string
  options: SupervisorOption[]
  currentSupervisorId: string
  isReassign: boolean
  onSaved: (message: string) => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = taskWorkflowCopy[locale]
  const [supervisorId, setSupervisorId] = useState(currentSupervisorId || options[0]?.id || '')
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)

  const dirty = notes.trim().length > 0 || (supervisorId !== currentSupervisorId && currentSupervisorId !== '')
  useUnsavedGuard(dirty, leave)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!supervisorId) {
      setFormError(c.supervisorRequired)
      document.getElementById('task-sup-select')?.focus({ preventScroll: true })
      return
    }
    const body = { taskId, supervisorId, notes: notes.trim() || null }
    const payload = JSON.stringify(body)
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }
    setBusy(true)
    try {
      const validated = validateAssignSupervisorInput({ ...body, idempotencyKey: operation.current.key })
      await taskWorkflowService.assignTaskSupervisor(validated)
      leave.current = true
      await onSaved(c.savedSupervisor)
    } catch (err) {
      setFormError(t(organizationError(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="application-card" aria-labelledby="task-sup-form-heading">
      <h2 id="task-sup-form-heading">{c.assignHeading}</h2>
      {formError && <div className="feedback error" role="alert"><p>{formError}</p></div>}
      <form noValidate onSubmit={e => void onSubmit(e)}>
        <div className="finance-form-grid">
          <AccordionSelect
            id="task-sup-select"
            label={c.supervisorLabel}
            value={supervisorId}
            options={options.map(o => ({ value: o.id, label: `${o.name} (${o.email})` }))}
            onChange={v => setSupervisorId(v)}
          />
        </div>
        <div className="field">
          <label htmlFor="task-sup-notes">{c.notesLabel}</label>
          <textarea id="task-sup-notes" rows={2} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
        <div className="review-actions">
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.saving : isReassign ? c.reassignButton : c.assignButton}
          </Button>
        </div>
      </form>
    </section>
  )
}
