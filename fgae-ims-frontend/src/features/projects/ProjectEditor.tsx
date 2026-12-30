import { useEffect, useRef, useState, type FormEvent } from 'react'
import { projectService } from '@projects-adapter'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { DatePicker } from '../../components/DatePicker'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import type { Identity } from '../../services/contracts/auth'
import {
  canCreateProject,
  projectEditBlocked,
  projectStates,
  projectValues,
  validateProject,
  validateProjectEdit,
  type ProjectEditInput,
  type ProjectImpact,
  type ProjectInput,
  type ProjectRecord,
} from '../../services/contracts/projects'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { projectCopy } from './copy'
import { ProjectFacts, projectDate, projectMoney } from './Projects'

const blank: ProjectEditInput = { id: '', version: 0, name: '', code: '', description: '', startDate: '', endDate: '', branchId: '', state: 'PLANNED', reason: '', idempotencyKey: '' }

export function ProjectEditor({ old, impact, identity, reload, branches = [] }: {
  old?: ProjectRecord
  impact?: ProjectImpact
  identity?: Identity
  reload?: () => Promise<void>
  branches?: { id: string; name: string }[]
}) {
  const { locale, t } = useLocale()
  const c = projectCopy[locale]
  const editing = !!old
  const isAdmin = !identity || canCreateProject(identity)
  const initial: ProjectEditInput = old
    ? { id: old.id, version: old.version, name: old.name, code: old.code, description: old.description, startDate: old.startDate, endDate: old.endDate, branchId: old.branchId ?? '', state: old.state, reason: '', idempotencyKey: '' }
    : blank

  const [form, setForm] = useState<ProjectEditInput>(initial)
  const [review, setReview] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<TranslationKey | 'dates' | 'complete' | 'cancel' | 'restore' | 'code' | 'noChange' | null>(null)
  const [saved, setSaved] = useState<ProjectRecord | null>(null)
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

  const change = <K extends keyof ProjectEditInput>(key: K, value: ProjectEditInput[K]) => {
    setForm(f => ({ ...f, [key]: value }))
    setError(null)
    setConfirmed(false)
    leave.current = false
  }

  const blockedReason = editing && old && impact && identity
    ? projectEditBlocked(projectValues(old), { ...projectValues(form), code: form.code.trim().toUpperCase(), name: form.name.trim(), description: form.description.trim() }, impact, identity)
    : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    let next: ProjectInput | ProjectEditInput
    try {
      next = editing ? validateProjectEdit({ ...form, idempotencyKey: 'validation' }) : validateProject({ ...form, idempotencyKey: 'validation' })
    } catch {
      setError('orgValidation')
      return
    }

    if (editing && old) {
      if (JSON.stringify(projectValues(old)) === JSON.stringify(projectValues(next as ProjectEditInput))) {
        setError('noChange')
        return
      }
      if (blockedReason) {
        setError(blockedReason)
        return
      }
    }

    if (!review) {
      setForm(f => ({ ...f, ...next, idempotencyKey: '' }))
      setReview(true)
      setError(null)
      requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      return
    }
    if (!confirmed) return

    const payload = JSON.stringify(next)
    if (operation.current?.payload !== payload) operation.current = { payload, key: crypto.randomUUID() }
    flight.current = true
    setBusy(true)
    setError(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const result = editing
        ? await projectService.update({ ...(next as ProjectEditInput), idempotencyKey: operation.current.key }, controller.signal)
        : await projectService.create({ ...next, idempotencyKey: operation.current.key }, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(result.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const message = organizationError(failure)
        setError(message)
        if (message === 'homeSignInNote' || message === 'mgrDeniedNote') {
          setBlocked(true)
          setForm(blank)
        }
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const errorText = error === 'orgValidation' ? c.invalid
    : error === 'orgDuplicate' ? c.duplicate
      : error === 'noChange' ? c.noChange
        : error === 'dates' ? c.datesBlocked
          : error === 'complete' ? c.completeBlocked
            : error === 'cancel' ? c.cancelBlocked
              : error === 'restore' ? c.restoreDenied
                : error === 'code' ? c.codeReadOnly
                  : error ? t(error) : null

  const stateOptions = projectStates
    .filter(value => editing && old && old.state === 'CANCELLED' && !isAdmin ? value === 'CANCELLED' : true)
    .map(value => ({ value, label: c[value] }))

  return <>
    {error === 'homeSignInNote' ? <SessionNotice ref={feedback} /> : errorText && (
      <div className="feedback error" role="alert" ref={feedback} tabIndex={-1}>
        <p>{errorText}</p>
        {editing && reload && !blocked && (
          <Button className="secondary" disabled={busy} onClick={() => { if (!dirty || window.confirm(t('orgUnsaved'))) void reload() }}>{t('orgReload')}</Button>
        )}
      </div>
    )}
    {saved ? (
      <section className="application-card">
        <h2 tabIndex={-1} ref={heading}>{editing ? c.updated : c.saved}</h2>
        <p>{saved.name}</p>
        <a className="primary action-link project-open" href={`/projects/${encodeURIComponent(saved.id)}`}>{c.view}</a>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy}>
        <AnimatedResults changeKey={String(review)}>
          <section className="application-card">
            <h2 tabIndex={-1} ref={heading}>{review ? (editing ? c.reviewChanges : c.reviewTitle) : c.details}</h2>
            {review ? <>
              {editing && old && (
                <Accordion id="project-before" label={c.before}>
                  <p><strong>{c.status}:</strong> {c[old.state]}</p>
                  <ProjectFacts record={old} />
                </Accordion>
              )}
              {editing && <h3>{c.after}</h3>}
              {editing && <p><strong>{c.status}:</strong> {c[form.state]}</p>}
              <ProjectFacts record={form} />
              <h3>{editing ? c.changeReason : c.reason}</h3>
              <p className="project-description">{form.reason}</p>
              <div className="area-confirm">
                <input id="project-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
                <label htmlFor="project-confirm">{editing ? c.confirmEdit : c.confirm}</label>
              </div>
            </> : <>
              <div className="access-form-grid">
                <div className="field">
                  <label htmlFor="project-name">{c.name}</label>
                  <input id="project-name" type="text" value={form.name} maxLength={120} required disabled={busy} onChange={e => change('name', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="project-code">{c.code}</label>
                  <input id="project-code" type="text" value={form.code} maxLength={20} required readOnly={editing && !isAdmin} disabled={busy} aria-describedby="project-code-help" onChange={e => change('code', e.target.value)} />
                  <p className="field-hint" id="project-code-help">{editing && !isAdmin ? c.codeReadOnly : t('orgCodeHelp')}</p>
                </div>
                <div className="field">
                  <label htmlFor="project-startDate">{c.startDate}</label>
                  <DatePicker id="project-startDate" min="1900-01-01" max="2100-12-31" value={form.startDate} required disabled={busy} onChange={v => change('startDate', v)} />
                </div>
                <div className="field">
                  <label htmlFor="project-endDate">{c.endDate}</label>
                  <DatePicker id="project-endDate" min="1900-01-01" max="2100-12-31" value={form.endDate} required disabled={busy} onChange={v => change('endDate', v)} />
                </div>
              </div>
              {!editing && branches.length > 0 && (
                <div className="field">
                  <AccordionSelect
                    id="project-branch"
                    label={c.branch}
                    value={form.branchId ?? ''}
                    disabled={busy}
                    options={[{ value: '', label: c.branchPlaceholder }, ...branches.map(b => ({ value: b.id, label: b.name }))]}
                    onChange={v => change('branchId', v)}
                  />
                </div>
              )}
              {editing && (
                <div className="field">
                  <AccordionSelect id="project-state" label={c.status} value={form.state} disabled={busy} options={stateOptions} onChange={v => change('state', v as ProjectEditInput['state'])} />
                  {old?.state === 'CANCELLED' && !isAdmin && <p className="field-hint">{c.restoreDenied}</p>}
                </div>
              )}
              <div className="field">
                <label htmlFor="project-description">{c.description}</label>
                <textarea id="project-description" rows={3} required value={form.description} maxLength={1000} disabled={busy} onChange={e => change('description', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="project-reason">{editing ? c.changeReason : c.reason}</label>
                <textarea id="project-reason" rows={3} required value={form.reason} maxLength={500} disabled={busy} onChange={e => change('reason', e.target.value)} />
              </div>
            </>}

            {editing && impact && (
              <Accordion id="project-impact" label={c.impact} initialOpen>
                <p>{c.impactNote}</p>
                <dl className="portfolio-facts">
                  <div><dt>{c.activitiesCount}</dt><dd>{new Intl.NumberFormat(locale).format(impact.activities)}</dd></div>
                  <div><dt>{c.activeActivities}</dt><dd>{new Intl.NumberFormat(locale).format(impact.activeActivities)}</dd></div>
                  <div><dt>{c.openAllocations}</dt><dd>{new Intl.NumberFormat(locale).format(impact.openAllocations)}</dd></div>
                  <div><dt>{c.unsettledAllowances}</dt><dd>{new Intl.NumberFormat(locale).format(impact.unsettledAllowances)}</dd></div>
                  <div><dt>{c.pendingPayments}</dt><dd>{new Intl.NumberFormat(locale).format(impact.pendingPayments)}</dd></div>
                  <div><dt>{c.availableBudget}</dt><dd>{projectMoney(impact.availableMinor, locale)}</dd></div>
                  <div><dt>{c.assignedAccounts}</dt><dd>{new Intl.NumberFormat(locale).format(impact.assignedAccounts)}</dd></div>
                  <div><dt>{c.linkedDateRange}</dt><dd>{impact.minActivityStart && impact.maxActivityEnd ? `${projectDate(impact.minActivityStart, locale)} – ${projectDate(impact.maxActivityEnd, locale)}` : c.noLinkedDates}</dd></div>
                </dl>
                {blockedReason && (
                  <p className="feedback error" role="status">
                    {blockedReason === 'dates' ? c.datesBlocked : blockedReason === 'complete' ? c.completeBlocked : blockedReason === 'cancel' ? c.cancelBlocked : blockedReason === 'restore' ? c.restoreDenied : c.codeReadOnly}
                  </p>
                )}
              </Accordion>
            )}

            <div className="review-actions">
              {review && (
                <Button className="secondary" disabled={busy} onClick={() => { setReview(false); setConfirmed(false); setError(null); requestAnimationFrame(() => heading.current?.focus({ preventScroll: true })) }}>{c.edit}</Button>
              )}
              <Button type="submit" className="primary" disabled={busy || !!blockedReason || (review && !confirmed)}>
                {busy ? <><span className="spinner" aria-hidden="true" />{editing ? c.savingChanges : c.saving}</> : review ? (editing ? c.saveChanges : c.save) : (editing ? c.reviewChanges : c.review)}
              </Button>
            </div>
          </section>
        </AnimatedResults>
      </form>
    )}
  </>
}
