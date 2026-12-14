import { useEffect, useRef, useState, type FormEvent } from 'react'
import { activityService } from '@activities-adapter'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import {
  activityEditBlocked,
  activityStates,
  activityValues,
  validateActivityEdit,
  validateActivityInput,
  type ActivityDetail,
  type ActivityEditInput,
  type ActivityInput,
  type ActivityRecord,
  type ActivitySnapshot,
  type ActivityState,
} from '../../services/contracts/activities'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { activityCopy } from './copy'

interface FormState {
  title: string
  code: string
  purpose: string
  projectId: string
  startDate: string
  endDate: string
  locationRequirement: string
  skills: string
  expectedParticipants: string
  state: ActivityState
  allocations: { areaId: string; target: string; dueDate: string }[]
  reason: string
  cancelAcknowledged: boolean
}

const blankForm = (firstAreaId = ''): FormState => ({
  title: '',
  code: '',
  purpose: '',
  projectId: '',
  startDate: '',
  endDate: '',
  locationRequirement: '',
  skills: '',
  expectedParticipants: '2',
  state: 'OPEN',
  allocations: [{ areaId: firstAreaId, target: '2', dueDate: '' }],
  reason: '',
  cancelAcknowledged: false,
})

const formFromDetail = (old: ActivityDetail): FormState => ({
  title: old.record.title,
  code: old.record.code,
  purpose: old.record.purpose,
  projectId: old.record.projectId ?? '',
  startDate: old.record.startDate,
  endDate: old.record.endDate,
  locationRequirement: old.record.locationRequirement,
  skills: old.record.skills,
  expectedParticipants: String(old.record.expectedParticipants),
  state: old.record.state,
  allocations: old.record.allocations.map(a => ({ areaId: a.areaId, target: String(a.target), dueDate: a.dueDate })),
  reason: '',
  cancelAcknowledged: false,
})

export function ActivityEditor({ data, old, reload }: { data?: ActivitySnapshot; old?: ActivityDetail; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = activityCopy[locale]
  const editing = !!old
  const source = old ?? data!
  const activeAreas = source.areas.filter(a => a.state === 'ACTIVE')
  const existingAreaIds = new Set(old?.record.allocations.map(a => a.areaId) ?? [])
  const selectableAreas = editing
    ? source.areas.filter(a => a.state === 'ACTIVE' || existingAreaIds.has(a.id))
    : activeAreas
  const selectableProjects = source.projects.filter(
    p => p.state === 'PLANNED' || p.state === 'ACTIVE' || (editing && old.record.projectId === p.id),
  )

  const [initial, setInitial] = useState<FormState>(() => (old ? formFromDetail(old) : blankForm(activeAreas[0]?.id ?? '')))
  const [form, setForm] = useState<FormState>(() => (old ? formFromDetail(old) : blankForm(activeAreas[0]?.id ?? '')))
  const [review, setReview] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<
    | TranslationKey
    | 'impactBlocked'
    | 'noChange'
    | 'revertDraft'
    | 'projectLocked'
    | 'areaRemoved'
    | 'areaTarget'
    | 'areaDueDate'
    | 'complete'
    | 'cancelPending'
    | 'cancelAck'
    | null
  >(null)
  const [saved, setSaved] = useState<ActivityRecord | null>(null)
  const [blocked, setBlocked] = useState(false)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const leave = useRef(false)

  const dirty = !saved && !blocked && JSON.stringify(form) !== JSON.stringify(initial)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (error) feedback.current?.focus({ preventScroll: true }) }, [error])
  useEffect(() => {
    if (!dirty) return
    const before = (e: BeforeUnloadEvent) => { if (!leave.current) { e.preventDefault(); e.returnValue = '' } }
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
      if (!a || (a.hash && a.pathname === location.pathname)) return
      if (window.confirm(t('orgUnsaved'))) leave.current = true
      else e.preventDefault()
    }
    window.addEventListener('beforeunload', before)
    document.addEventListener('click', click)
    return () => { window.removeEventListener('beforeunload', before); document.removeEventListener('click', click) }
  }, [dirty, t])

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm(f => ({
      ...f,
      [key]: value,
      ...(key === 'state' && value !== 'CANCELLED' ? { cancelAcknowledged: false } : {}),
    }))
    setError(null)
    setConfirmed(false)
    leave.current = false
  }

  const updateAllocation = (index: number, patch: Partial<FormState['allocations'][number]>) => {
    setForm(f => ({
      ...f,
      allocations: f.allocations.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }))
    setError(null)
    setConfirmed(false)
    leave.current = false
  }

  const addAllocation = () => {
    const unused = activeAreas.find(a => !form.allocations.some(row => row.areaId === a.id))
    update('allocations', [...form.allocations, { areaId: unused?.id ?? '', target: '1', dueDate: form.endDate }])
  }

  const removeAllocation = (index: number) => {
    if (form.allocations.length <= 1) return
    update('allocations', form.allocations.filter((_, i) => i !== index))
  }

  const selectedProject = selectableProjects.find(p => p.id === form.projectId) ?? null
  const allocatedSum = form.allocations.reduce((sum, row) => {
    const n = Number(row.target)
    return Number.isSafeInteger(n) && n > 0 ? sum + n : sum
  }, 0)
  const expectedNumber = Number(form.expectedParticipants)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const toCreateInput = (key: string): ActivityInput => ({
    code: form.code,
    title: form.title,
    purpose: form.purpose,
    projectId: form.projectId || null,
    startDate: form.startDate,
    endDate: form.endDate,
    locationRequirement: form.locationRequirement,
    skills: form.skills,
    expectedParticipants: Number(form.expectedParticipants),
    state: form.state === 'DRAFT' ? 'DRAFT' : 'OPEN',
    allocations: form.allocations.map(a => ({ areaId: a.areaId, target: Number(a.target), dueDate: a.dueDate })),
    reason: form.reason,
    idempotencyKey: key,
  })

  const toEditInput = (key: string): ActivityEditInput => ({
    id: old!.record.id,
    version: old!.record.version,
    code: form.code,
    title: form.title,
    purpose: form.purpose,
    projectId: form.projectId || null,
    startDate: form.startDate,
    endDate: form.endDate,
    locationRequirement: form.locationRequirement,
    skills: form.skills,
    expectedParticipants: Number(form.expectedParticipants),
    state: form.state,
    allocations: form.allocations.map(a => ({ areaId: a.areaId, target: Number(a.target), dueDate: a.dueDate })),
    reason: form.reason,
    cancelAcknowledged: form.cancelAcknowledged,
    idempotencyKey: key,
  })

  const liveCandidateValues = {
    code: form.code.trim().toUpperCase(),
    title: form.title.trim(),
    purpose: form.purpose.trim(),
    projectId: form.projectId || null,
    startDate: form.startDate,
    endDate: form.endDate,
    locationRequirement: form.locationRequirement.trim(),
    skills: form.skills.trim(),
    expectedParticipants: Number.isSafeInteger(expectedNumber) && expectedNumber > 0 ? expectedNumber : 0,
    state: form.state,
    allocations: form.allocations.map(a => ({
      areaId: a.areaId,
      target: Number.isSafeInteger(Number(a.target)) ? Number(a.target) : 0,
      dueDate: a.dueDate,
    })),
  }

  const blockedReason = editing && old
    ? activityEditBlocked(activityValues(old.record), liveCandidateValues, old.impact, old.identity, form.cancelAcknowledged)
    : null

  const needsCancelAck = Boolean(
    editing &&
    old &&
    old.record.state !== 'CANCELLED' &&
    form.state === 'CANCELLED' &&
    old.impact.pendingAttendance === 0 &&
    (old.impact.branchAllocations > 0 || old.impact.totalAssignments > 0 || old.impact.submittedAttendance > 0),
  )

  const stateOptions = editing
    ? activityStates
      .filter(s => old!.record.state === 'DRAFT' || s !== 'DRAFT')
      .map(value => ({ value, label: c[value] }))
    : [
        { value: 'OPEN', label: c.publishOpen },
        { value: 'DRAFT', label: c.saveDraft },
      ]

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    let validatedCreate: ActivityInput | null = null
    let validatedEdit: ActivityEditInput | null = null
    try {
      if (editing && old) {
        validatedEdit = validateActivityEdit(toEditInput('validation'), {
          areas: source.areas,
          projects: source.projects,
          existingAreaIds,
          existingProjectId: old.record.projectId,
        })
      } else {
        validatedCreate = validateActivityInput(toCreateInput('validation'), { areas: source.areas, projects: source.projects })
      }
    } catch (failure) {
      const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
      setError(code === 'IMPACT_BLOCKED' ? 'impactBlocked' : 'orgValidation')
      return
    }

    if (editing && old && validatedEdit) {
      if (JSON.stringify(activityValues(old.record)) === JSON.stringify(activityValues(validatedEdit))) {
        setError('noChange')
        return
      }
      if (blockedReason) {
        if (blockedReason === 'forbidden') setError('mgrDeniedNote')
        else setError(blockedReason)
        return
      }
    }

    if (!review) {
      setError(null)
      setReview(true)
      setConfirmed(false)
      requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      return
    }
    if (!confirmed) return

    const bodyForKey = editing && validatedEdit
      ? { ...validatedEdit, idempotencyKey: undefined }
      : { ...validatedCreate!, idempotencyKey: undefined }
    const payload = JSON.stringify(bodyForKey)
    if (operation.current?.payload !== payload) operation.current = { payload, key: crypto.randomUUID() }
    flight.current = true
    setBusy(true)
    setError(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const result = editing && validatedEdit
        ? await activityService.update({ ...validatedEdit, idempotencyKey: operation.current.key }, controller.signal)
        : await activityService.create({ ...validatedCreate!, idempotencyKey: operation.current.key }, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(result.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const msg = organizationError(failure)
        setError(msg === 'orgImpactBlocked' ? 'impactBlocked' : msg)
        if (msg === 'homeSignInNote' || msg === 'mgrDeniedNote') {
          setBlocked(true)
          setForm(blankForm())
        }
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const resetForm = () => {
    const fresh = blankForm(activeAreas[0]?.id ?? '')
    setInitial(fresh)
    setForm(fresh)
    setSaved(null)
    setReview(false)
    setConfirmed(false)
    setError(null)
    operation.current = null
    leave.current = false
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }

  const blockedMessage = (reason: typeof blockedReason) =>
    reason === 'revertDraft'
      ? c.revertDraftBlocked
      : reason === 'projectLocked'
        ? c.projectLockedBlocked
        : reason === 'areaRemoved'
          ? c.areaRemovedBlocked
          : reason === 'areaTarget'
            ? c.areaTargetBlocked
            : reason === 'areaDueDate'
              ? c.areaDueDateBlocked
              : reason === 'complete'
                ? c.completeBlocked
                : reason === 'cancelPending'
                  ? c.cancelPendingBlocked
                  : reason === 'cancelAck'
                    ? c.cancelAckRequired
                    : null

  const errorText = error === 'orgValidation' ? c.invalid
    : error === 'orgDuplicate' ? c.duplicate
      : error === 'impactBlocked' ? c.impactBlocked
        : error === 'noChange' ? c.noChange
          : error === 'revertDraft' || error === 'projectLocked' || error === 'areaRemoved' || error === 'areaTarget' || error === 'areaDueDate' || error === 'complete' || error === 'cancelPending' || error === 'cancelAck'
            ? blockedMessage(error)
            : error ? t(error) : null

  return <>
    {error === 'homeSignInNote' ? <SessionNotice ref={feedback} /> : errorText && (
      <div className="feedback error" role="alert" ref={feedback} tabIndex={-1}>
        <p>{errorText}</p>
        {!blocked && (
          <Button className="secondary" disabled={busy} onClick={() => { if (!dirty || window.confirm(t('orgUnsaved'))) void reload() }}>{t('orgReload')}</Button>
        )}
      </div>
    )}

    {saved ? (
      <section className="application-card">
        <h2 tabIndex={-1} ref={heading}>{editing ? c.updated : c.saved}</h2>
        <dl className="review-facts">
          <div><dt>{c.titleField}</dt><dd>{saved.title}</dd></div>
          <div><dt>{c.code}</dt><dd>{saved.code}</dd></div>
          <div><dt>{c.status}</dt><dd>{c[saved.state]}</dd></div>
          <div><dt>{c.project}</dt><dd>{saved.projectName ?? c.standalone}</dd></div>
          <div><dt>{c.dates}</dt><dd>{projectDate(saved.startDate, locale)} – {projectDate(saved.endDate, locale)}</dd></div>
          <div><dt>{c.allocations}</dt><dd>{saved.allocations.map(a => `${a.areaName} (${number(a.target)})`).join(' · ')}</dd></div>
        </dl>
        <div className="access-actions">
          <a className="primary action-link project-open" href={`/activities/${encodeURIComponent(saved.id)}`}>{c.viewActivity}</a>
          {editing ? (
            <a className="secondary action-link" href="/activities">{c.back}</a>
          ) : (
            <Button className="secondary" onClick={resetForm}>{c.createAnother}</Button>
          )}
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy}>
        <AnimatedResults changeKey={String(review)}>
          <section className="application-card">
            <h2 tabIndex={-1} ref={heading}>{review ? (editing ? c.reviewEditTitle : c.reviewTitle) : c.details}</h2>
            {review ? <>
              {editing && old && (
                <Accordion id="activity-before" label={c.before}>
                  <dl className="review-facts">
                    <div><dt>{c.titleField}</dt><dd>{old.record.title}</dd></div>
                    <div><dt>{c.code}</dt><dd>{old.record.code}</dd></div>
                    <div><dt>{c.status}</dt><dd>{c[old.record.state]}</dd></div>
                    <div><dt>{c.project}</dt><dd>{old.record.projectName ?? c.standalone}</dd></div>
                    <div><dt>{c.dates}</dt><dd>{projectDate(old.record.startDate, locale)} – {projectDate(old.record.endDate, locale)}</dd></div>
                    <div><dt>{c.expectedParticipants}</dt><dd>{number(old.record.expectedParticipants)}</dd></div>
                  </dl>
                  <ul className="activity-allocation-review">
                    {old.record.allocations.map(a => (
                      <li key={a.id}>
                        <strong>{a.areaName}</strong>
                        <span>{c.target}: {number(a.target)} · {c.dueDate}: {projectDate(a.dueDate, locale)}</span>
                      </li>
                    ))}
                  </ul>
                </Accordion>
              )}
              {editing && <h3>{c.after}</h3>}
              <dl className="review-facts">
                <div><dt>{c.titleField}</dt><dd>{form.title.trim()}</dd></div>
                <div><dt>{c.code}</dt><dd>{form.code.trim().toUpperCase()}</dd></div>
                <div><dt>{editing ? c.status : c.initialState}</dt><dd>{c[form.state]}</dd></div>
                <div><dt>{c.project}</dt><dd>{selectedProject ? selectedProject.name : c.standalone}</dd></div>
                <div><dt>{c.startDate}</dt><dd>{projectDate(form.startDate, locale)}</dd></div>
                <div><dt>{c.endDate}</dt><dd>{projectDate(form.endDate, locale)}</dd></div>
                <div><dt>{c.locationRequirement}</dt><dd>{form.locationRequirement.trim()}</dd></div>
                <div><dt>{c.skills}</dt><dd>{form.skills.trim() || c.noSkills}</dd></div>
                <div><dt>{c.expectedParticipants}</dt><dd>{number(Number(form.expectedParticipants))}</dd></div>
                <div className="project-description"><dt>{c.purpose}</dt><dd>{form.purpose.trim()}</dd></div>
              </dl>
              <h3>{c.allocations}</h3>
              <ul className="activity-allocation-review">
                {form.allocations.map((row, idx) => (
                  <li key={`${row.areaId}-${idx}`}>
                    <strong>{selectableAreas.find(a => a.id === row.areaId)?.name ?? row.areaId}</strong>
                    <span>{c.target}: {number(Number(row.target))} · {c.dueDate}: {projectDate(row.dueDate, locale)}</span>
                  </li>
                ))}
              </ul>
              <h3>{editing ? c.changeReason : c.reason}</h3>
              <p className="project-description">{form.reason.trim()}</p>
              <div className="area-confirm">
                <input id="activity-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
                <label htmlFor="activity-confirm">{editing ? c.confirmEdit : c.confirm}</label>
              </div>
            </> : <>
              <div className="access-form-grid">
                <div className="field">
                  <label htmlFor="activity-title">{c.titleField}</label>
                  <input id="activity-title" type="text" maxLength={120} required disabled={busy} value={form.title} onChange={e => update('title', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="activity-code">{c.code}</label>
                  <input id="activity-code" type="text" maxLength={20} required disabled={busy} aria-describedby="activity-code-help" value={form.code} onChange={e => update('code', e.target.value)} />
                  <p className="field-hint" id="activity-code-help">{t('orgCodeHelp')}</p>
                </div>
                <div className="field">
                  <AccordionSelect
                    id="activity-project"
                    label={c.project}
                    value={form.projectId}
                    disabled={busy || (editing && !!old && old.impact.totalAssignments > 0)}
                    options={[
                      { value: '', label: c.standalone },
                      ...selectableProjects.map(p => ({ value: p.id, label: `${p.name} (${p.code})` })),
                    ]}
                    onChange={value => update('projectId', value)}
                  />
                  {selectedProject && (
                    <p className="field-hint">{c.projectWindow}: {projectDate(selectedProject.startDate, locale)} – {projectDate(selectedProject.endDate, locale)}</p>
                  )}
                  {editing && old && old.impact.totalAssignments > 0 && (
                    <p className="field-hint">{c.projectLockedBlocked}</p>
                  )}
                </div>
                <div className="field">
                  <AccordionSelect
                    id="activity-state"
                    label={editing ? c.status : c.initialState}
                    value={form.state}
                    disabled={busy}
                    options={stateOptions}
                    onChange={value => update('state', value as ActivityState)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="activity-startDate">{c.startDate}</label>
                  <input id="activity-startDate" type="date" min="1900-01-01" max="9999-12-31" required disabled={busy} value={form.startDate} onChange={e => update('startDate', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="activity-endDate">{c.endDate}</label>
                  <input id="activity-endDate" type="date" min="1900-01-01" max="9999-12-31" required disabled={busy} value={form.endDate} onChange={e => update('endDate', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="activity-location">{c.locationRequirement}</label>
                  <input id="activity-location" type="text" maxLength={300} required disabled={busy} value={form.locationRequirement} onChange={e => update('locationRequirement', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="activity-expected">{c.expectedParticipants}</label>
                  <input id="activity-expected" type="number" min={1} max={10000} step={1} required disabled={busy} value={form.expectedParticipants} onChange={e => update('expectedParticipants', e.target.value)} />
                </div>
              </div>

              {needsCancelAck && old && (
                <div className="activity-cancel-warning" role="status">
                  <h3>{c.cancelDownstreamTitle}</h3>
                  <p>{c.cancelDownstreamText}</p>
                  <p className="field-hint">
                    {c.branchAllocationsCount}: {number(old.impact.branchAllocations)} · {c.totalAssignmentsCount}: {number(old.impact.totalAssignments)} · {c.submittedCount}: {number(old.impact.submittedAttendance)}
                  </p>
                  <div className="area-confirm">
                    <input
                      id="activity-cancel-ack"
                      type="checkbox"
                      checked={form.cancelAcknowledged}
                      disabled={busy}
                      onChange={e => update('cancelAcknowledged', e.target.checked)}
                    />
                    <label htmlFor="activity-cancel-ack">{c.cancelAckLabel}</label>
                  </div>
                </div>
              )}

              <div className="field">
                <label htmlFor="activity-skills">{c.skills}</label>
                <input id="activity-skills" type="text" maxLength={300} disabled={busy} value={form.skills} onChange={e => update('skills', e.target.value)} />
              </div>

              <div className="field">
                <label htmlFor="activity-purpose">{c.purpose}</label>
                <textarea id="activity-purpose" rows={3} maxLength={1000} required disabled={busy} value={form.purpose} onChange={e => update('purpose', e.target.value)} />
              </div>

              <fieldset className="activity-allocations-group" disabled={busy}>
                <legend>{c.allocations}</legend>
                <p className="field-hint">{c.allocationHint}</p>
                <p className="directory-count" role="status">
                  {c.allocatedSummary}: {number(allocatedSum)}{Number.isSafeInteger(expectedNumber) && expectedNumber > 0 ? ` / ${number(expectedNumber)}` : ''}
                </p>
                {!selectableAreas.length && <p className="feedback error" role="alert">{c.noActiveAreas}</p>}
                {form.allocations.map((row, index) => {
                  const areaImpact = old?.impact.areaImpacts.find(a => a.areaId === row.areaId)
                  const lockRemoval = Boolean(areaImpact && (areaImpact.branchAllocations > 0 || areaImpact.assignedSum > 0))
                  return (
                    <div className="activity-allocation-row" key={index}>
                      <AccordionSelect
                        id={`allocation-area-${index}`}
                        label={`${c.area} ${index + 1}`}
                        value={row.areaId}
                        disabled={busy || !selectableAreas.length || lockRemoval}
                        options={[
                          { value: '', label: c.chooseArea },
                          ...selectableAreas.map(a => ({ value: a.id, label: a.name })),
                        ]}
                        onChange={value => updateAllocation(index, { areaId: value })}
                      />
                      <div className="field">
                        <label htmlFor={`allocation-target-${index}`}>{c.target}</label>
                        <input
                          id={`allocation-target-${index}`}
                          type="number"
                          min={areaImpact ? Math.max(1, areaImpact.branchTargetSum, areaImpact.assignedSum) : 1}
                          max={10000}
                          step={1}
                          required
                          disabled={busy}
                          value={row.target}
                          onChange={e => updateAllocation(index, { target: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={`allocation-due-${index}`}>{c.dueDate}</label>
                        <input id={`allocation-due-${index}`} type="date" min="1900-01-01" max="9999-12-31" required disabled={busy} value={row.dueDate} onChange={e => updateAllocation(index, { dueDate: e.target.value })} />
                      </div>
                      {form.allocations.length > 1 && (
                        <Button
                          className="secondary"
                          disabled={busy || lockRemoval}
                          aria-label={`${c.removeAllocation} ${index + 1}`}
                          onClick={() => removeAllocation(index)}
                        >
                          {c.removeAllocation}
                        </Button>
                      )}
                      {areaImpact && (areaImpact.branchAllocations > 0 || areaImpact.assignedSum > 0) && (
                        <p className="field-hint activity-allocation-row-note">
                          {c.branchAllocationsCount}: {number(areaImpact.branchTargetSum)} · {c.totalAssignmentsCount}: {number(areaImpact.assignedSum)}
                        </p>
                      )}
                    </div>
                  )
                })}
                <Button className="secondary" disabled={busy || !activeAreas.length || form.allocations.length >= selectableAreas.length} onClick={addAllocation}>{c.addAllocation}</Button>
              </fieldset>

              <div className="field">
                <label htmlFor="activity-reason">{editing ? c.changeReason : c.reason}</label>
                <textarea id="activity-reason" rows={3} maxLength={500} required disabled={busy} value={form.reason} onChange={e => update('reason', e.target.value)} />
              </div>

              {editing && old && (
                <Accordion id="activity-impact" label={c.impactSection} initialOpen>
                  <p>{c.impactNote}</p>
                  <dl className="portfolio-facts">
                    <div><dt>{c.areaAllocationsCount}</dt><dd>{number(old.impact.areaAllocations)}</dd></div>
                    <div><dt>{c.branchAllocationsCount}</dt><dd>{number(old.impact.branchAllocations)}</dd></div>
                    <div><dt>{c.activeAssignmentsCount}</dt><dd>{number(old.impact.activeAssignments)}</dd></div>
                    <div><dt>{c.totalAssignmentsCount}</dt><dd>{number(old.impact.totalAssignments)}</dd></div>
                    <div><dt>{c.submittedCount}</dt><dd>{number(old.impact.submittedAttendance)}</dd></div>
                    <div><dt>{c.pendingCount}</dt><dd>{number(old.impact.pendingAttendance)}</dd></div>
                    <div><dt>{c.verifiedCount}</dt><dd>{number(old.impact.verifiedAttendance)}</dd></div>
                    <div><dt>{c.branchDueSpan}</dt><dd>{old.impact.minBranchDueDate && old.impact.maxBranchDueDate ? `${projectDate(old.impact.minBranchDueDate, locale)} – ${projectDate(old.impact.maxBranchDueDate, locale)}` : c.noBranchDates}</dd></div>
                  </dl>
                  {blockedReason && (
                    <p className="feedback error" role="status">{blockedMessage(blockedReason)}</p>
                  )}
                </Accordion>
              )}
            </>}

            <div className="review-actions">
              {review && (
                <Button className="secondary" disabled={busy} onClick={() => { setReview(false); setConfirmed(false); setError(null); requestAnimationFrame(() => heading.current?.focus({ preventScroll: true })) }}>{c.edit}</Button>
              )}
              <Button type="submit" className="primary" disabled={busy || !selectableAreas.length || !!blockedReason || (review && !confirmed)}>
                {busy ? <><span className="spinner" aria-hidden="true" />{editing ? c.savingChanges : c.saving}</> : review ? (editing ? c.saveChanges : c.save) : (editing ? c.reviewChanges : c.review)}
              </Button>
            </div>
          </section>
        </AnimatedResults>
      </form>
    )}
  </>
}
