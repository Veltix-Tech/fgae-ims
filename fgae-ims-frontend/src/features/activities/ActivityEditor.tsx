import { useEffect, useRef, useState, type FormEvent } from 'react'
import { activityService } from '@activities-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import {
  validateActivityInput,
  type ActivityInput,
  type ActivityRecord,
  type ActivitySnapshot,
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
  state: 'OPEN' | 'DRAFT'
  allocations: { areaId: string; target: string; dueDate: string }[]
  reason: string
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
})

export function ActivityEditor({ data, reload }: { data: ActivitySnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = activityCopy[locale]
  const activeAreas = data.areas.filter(a => a.state === 'ACTIVE')
  const selectableProjects = data.projects.filter(p => p.state === 'PLANNED' || p.state === 'ACTIVE')

  const [initial, setInitial] = useState<FormState>(() => blankForm(activeAreas[0]?.id ?? ''))
  const [form, setForm] = useState<FormState>(() => blankForm(activeAreas[0]?.id ?? ''))
  const [review, setReview] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<TranslationKey | 'impactBlocked' | null>(null)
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
    setForm(f => ({ ...f, [key]: value }))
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

  const toInput = (key: string): ActivityInput => ({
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
    idempotencyKey: key,
  })

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return
    let next: ActivityInput
    try {
      next = validateActivityInput(toInput('validation'), { areas: data.areas, projects: data.projects })
    } catch (failure) {
      const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
      setError(code === 'IMPACT_BLOCKED' ? 'impactBlocked' : 'orgValidation')
      return
    }

    if (!review) {
      setError(null)
      setReview(true)
      setConfirmed(false)
      requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      return
    }
    if (!confirmed) return

    const { idempotencyKey: _, ...payloadBody } = next
    void _
    const payload = JSON.stringify(payloadBody)
    if (operation.current?.payload !== payload) operation.current = { payload, key: crypto.randomUUID() }
    flight.current = true
    setBusy(true)
    setError(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const result = await activityService.create({ ...next, idempotencyKey: operation.current.key }, controller.signal)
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

  const errorText = error === 'orgValidation' ? c.invalid
    : error === 'orgDuplicate' ? c.duplicate
      : error === 'impactBlocked' ? c.impactBlocked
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
        <h2 tabIndex={-1} ref={heading}>{c.saved}</h2>
        <dl className="review-facts">
          <div><dt>{c.titleField}</dt><dd>{saved.title}</dd></div>
          <div><dt>{c.code}</dt><dd>{saved.code}</dd></div>
          <div><dt>{c.status}</dt><dd>{c[saved.state]}</dd></div>
          <div><dt>{c.project}</dt><dd>{saved.projectName ?? c.standalone}</dd></div>
          <div><dt>{c.dates}</dt><dd>{projectDate(saved.startDate, locale)} – {projectDate(saved.endDate, locale)}</dd></div>
          <div><dt>{c.allocations}</dt><dd>{saved.allocations.map(a => `${a.areaName} (${number(a.target)})`).join(' · ')}</dd></div>
        </dl>
        <div className="access-actions">
          <a className="primary action-link project-open" href="/activities">{c.back}</a>
          <Button className="secondary" onClick={resetForm}>{c.createAnother}</Button>
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy}>
        <AnimatedResults changeKey={String(review)}>
          <section className="application-card">
            <h2 tabIndex={-1} ref={heading}>{review ? c.reviewTitle : c.details}</h2>
            {review ? <>
              <dl className="review-facts">
                <div><dt>{c.titleField}</dt><dd>{form.title.trim()}</dd></div>
                <div><dt>{c.code}</dt><dd>{form.code.trim().toUpperCase()}</dd></div>
                <div><dt>{c.initialState}</dt><dd>{c[form.state]}</dd></div>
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
                    <strong>{activeAreas.find(a => a.id === row.areaId)?.name ?? row.areaId}</strong>
                    <span>{c.target}: {number(Number(row.target))} · {c.dueDate}: {projectDate(row.dueDate, locale)}</span>
                  </li>
                ))}
              </ul>
              <h3>{c.reason}</h3>
              <p className="project-description">{form.reason.trim()}</p>
              <div className="area-confirm">
                <input id="activity-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
                <label htmlFor="activity-confirm">{c.confirm}</label>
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
                    disabled={busy}
                    options={[
                      { value: '', label: c.standalone },
                      ...selectableProjects.map(p => ({ value: p.id, label: `${p.name} (${p.code})` })),
                    ]}
                    onChange={value => update('projectId', value)}
                  />
                  {selectedProject && (
                    <p className="field-hint">{c.projectWindow}: {projectDate(selectedProject.startDate, locale)} – {projectDate(selectedProject.endDate, locale)}</p>
                  )}
                </div>
                <div className="field">
                  <AccordionSelect
                    id="activity-state"
                    label={c.initialState}
                    value={form.state}
                    disabled={busy}
                    options={[
                      { value: 'OPEN', label: c.publishOpen },
                      { value: 'DRAFT', label: c.saveDraft },
                    ]}
                    onChange={value => update('state', value as 'OPEN' | 'DRAFT')}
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
                {!activeAreas.length && <p className="feedback error" role="alert">{c.noActiveAreas}</p>}
                {form.allocations.map((row, index) => (
                  <div className="activity-allocation-row" key={index}>
                    <AccordionSelect
                      id={`allocation-area-${index}`}
                      label={`${c.area} ${index + 1}`}
                      value={row.areaId}
                      disabled={busy || !activeAreas.length}
                      options={[
                        { value: '', label: c.chooseArea },
                        ...activeAreas.map(a => ({ value: a.id, label: a.name })),
                      ]}
                      onChange={value => updateAllocation(index, { areaId: value })}
                    />
                    <div className="field">
                      <label htmlFor={`allocation-target-${index}`}>{c.target}</label>
                      <input id={`allocation-target-${index}`} type="number" min={1} max={10000} step={1} required disabled={busy} value={row.target} onChange={e => updateAllocation(index, { target: e.target.value })} />
                    </div>
                    <div className="field">
                      <label htmlFor={`allocation-due-${index}`}>{c.dueDate}</label>
                      <input id={`allocation-due-${index}`} type="date" min="1900-01-01" max="9999-12-31" required disabled={busy} value={row.dueDate} onChange={e => updateAllocation(index, { dueDate: e.target.value })} />
                    </div>
                    {form.allocations.length > 1 && (
                      <Button className="secondary" disabled={busy} aria-label={`${c.removeAllocation} ${index + 1}`} onClick={() => removeAllocation(index)}>{c.removeAllocation}</Button>
                    )}
                  </div>
                ))}
                <Button className="secondary" disabled={busy || !activeAreas.length || form.allocations.length >= activeAreas.length} onClick={addAllocation}>{c.addAllocation}</Button>
              </fieldset>

              <div className="field">
                <label htmlFor="activity-reason">{c.reason}</label>
                <textarea id="activity-reason" rows={3} maxLength={500} required disabled={busy} value={form.reason} onChange={e => update('reason', e.target.value)} />
              </div>
            </>}

            <div className="review-actions">
              {review && (
                <Button className="secondary" disabled={busy} onClick={() => { setReview(false); setConfirmed(false); setError(null); requestAnimationFrame(() => heading.current?.focus({ preventScroll: true })) }}>{c.edit}</Button>
              )}
              <Button type="submit" className="primary" disabled={busy || !activeAreas.length || (review && !confirmed)}>
                {busy ? <><span className="spinner" aria-hidden="true" />{c.saving}</> : review ? c.save : c.review}
              </Button>
            </div>
          </section>
        </AnimatedResults>
      </form>
    )}
  </>
}
