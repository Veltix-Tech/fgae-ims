import { useEffect, useRef, useState, type FormEvent } from 'react'
import { activityService } from '@activities-adapter'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { DatePicker } from '../../components/DatePicker'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import {
  branchAllocationBlocked,
  canAllocateAreaId,
  validateBranchAllocation,
  type ActivityDetail,
  type ActivityRecord,
  type BranchAllocationInput,
} from '../../services/contracts/activities'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { activityCopy } from './copy'

interface BranchFormRow {
  branchId: string
  target: string
  dueDate: string
}

function initialRows(detail: ActivityDetail, areaId: string): BranchFormRow[] {
  const parent = detail.record.allocations.find(a => a.areaId === areaId)
  if (!parent) return []
  const existing = parent.branchAllocations ?? []
  if (existing.length) {
    return existing.map(b => ({ branchId: b.branchId, target: String(b.target), dueDate: b.dueDate }))
  }
  const active = detail.branches.filter(b => b.areaId === areaId && b.state === 'ACTIVE')
  return active.length
    ? [{ branchId: active[0]!.id, target: String(parent.target), dueDate: parent.dueDate }]
    : []
}

export function ActivityAllocator({ detail, reload }: { detail: ActivityDetail; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = activityCopy[locale]
  const permittedAreas = detail.record.allocations.filter(a => canAllocateAreaId(detail.identity, a.areaId))
  const [selectedAreaId, setSelectedAreaId] = useState(() => permittedAreas[0]?.areaId ?? '')
  const [initialState, setInitialState] = useState<{ rows: BranchFormRow[]; reason: string }>(() => ({
    rows: initialRows(detail, permittedAreas[0]?.areaId ?? ''),
    reason: '',
  }))
  const [rows, setRows] = useState<BranchFormRow[]>(() => initialRows(detail, permittedAreas[0]?.areaId ?? ''))
  const [reason, setReason] = useState('')
  const [review, setReview] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<
    TranslationKey | 'invalidAllocation' | 'noChange' | 'removeAssigned' | 'targetBelowAssigned' | 'closedActivity' | 'impactBlocked' | null
  >(null)
  const [saved, setSaved] = useState<ActivityRecord | null>(null)
  const [blocked, setBlocked] = useState(false)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const leave = useRef(false)

  const dirty = !saved && !blocked && (JSON.stringify(rows) !== JSON.stringify(initialState.rows) || reason !== initialState.reason)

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

  if (!permittedAreas.length) {
    return (
      <div className="feedback error" role="alert">
        <p>{t('mgrDeniedNote')}</p>
      </div>
    )
  }

  if (['DRAFT', 'COMPLETED', 'CANCELLED'].includes(detail.record.state)) {
    return (
      <section className="application-card">
        <h2>{c.allocateWork}</h2>
        <p className="feedback error" role="alert">{c.allocClosed}</p>
        <a className="secondary action-link" href={`/activities/${encodeURIComponent(detail.record.id)}`}>{c.backActivity}</a>
      </section>
    )
  }

  const parentAlloc = permittedAreas.find(a => a.areaId === selectedAreaId) ?? permittedAreas[0]!
  const existingBranches = parentAlloc.branchAllocations ?? []
  const existingBranchIds = new Set(existingBranches.map(b => b.branchId))
  const areaBranches = detail.branches.filter(b => b.areaId === parentAlloc.areaId)
  const activeBranches = areaBranches.filter(b => b.state === 'ACTIVE')
  const selectableBranches = areaBranches.filter(b => b.state === 'ACTIVE' || existingBranchIds.has(b.id))
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const selectArea = (nextAreaId: string) => {
    if (nextAreaId === selectedAreaId) return
    if (dirty && !window.confirm(t('orgUnsaved'))) return
    const nextRows = initialRows(detail, nextAreaId)
    setSelectedAreaId(nextAreaId)
    setInitialState({ rows: nextRows, reason: '' })
    setRows(nextRows)
    setReason('')
    setReview(false)
    setConfirmed(false)
    setError(null)
    operation.current = null
    leave.current = false
  }

  const updateRow = (index: number, patch: Partial<BranchFormRow>) => {
    setRows(curr => curr.map((r, i) => (i === index ? { ...r, ...patch } : r)))
    setError(null)
    setConfirmed(false)
    leave.current = false
  }

  const addRow = () => {
    const unused = activeBranches.find(b => !rows.some(r => r.branchId === b.id))
    setRows(curr => [...curr, { branchId: unused?.id ?? '', target: '1', dueDate: parentAlloc.dueDate }])
    setError(null)
    setConfirmed(false)
    leave.current = false
  }

  const removeRow = (index: number) => {
    setRows(curr => curr.filter((_, i) => i !== index))
    setError(null)
    setConfirmed(false)
    leave.current = false
  }

  const allocatedSum = rows.reduce((sum, r) => {
    const n = Number(r.target)
    return Number.isSafeInteger(n) && n > 0 ? sum + n : sum
  }, 0)
  const remainingPlaces = Math.max(0, parentAlloc.target - allocatedSum)

  const toInput = (key: string): BranchAllocationInput => ({
    activityId: detail.record.id,
    version: detail.record.version,
    areaId: parentAlloc.areaId,
    branches: rows.map(r => ({ branchId: r.branchId, target: Number(r.target), dueDate: r.dueDate })),
    reason,
    idempotencyKey: key,
  })

  const candidateBlocked = branchAllocationBlocked(
    {
      activityId: detail.record.id,
      version: detail.record.version,
      areaId: parentAlloc.areaId,
      branches: rows.map(r => ({
        branchId: r.branchId,
        target: Number.isSafeInteger(Number(r.target)) ? Number(r.target) : 0,
        dueDate: r.dueDate,
      })),
      reason,
      idempotencyKey: 'preview',
    },
    detail.record,
    detail.impact,
    detail.identity,
  )

  const blockedMessage = (code: typeof candidateBlocked) =>
    code === 'removeAssigned'
      ? c.removeAssignedBlocked
      : code === 'targetBelowAssigned'
        ? c.targetBelowAssignedBlocked
        : code === 'closedActivity'
          ? c.allocClosed
          : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    let validated: BranchAllocationInput
    try {
      validated = validateBranchAllocation(toInput('validation'), {
        activity: detail.record,
        branches: detail.branches,
        existingBranches,
      })
    } catch (failure) {
      const code = failure instanceof Error && 'code' in failure ? String(failure.code) : ''
      setError(code === 'IMPACT_BLOCKED' ? 'impactBlocked' : 'invalidAllocation')
      return
    }

    const prevSnapshot = existingBranches.map(b => ({ branchId: b.branchId, target: b.target, dueDate: b.dueDate }))
    if (JSON.stringify(prevSnapshot) === JSON.stringify(validated.branches)) {
      setError('noChange')
      return
    }

    if (candidateBlocked) {
      if (candidateBlocked === 'forbidden') setError('mgrDeniedNote')
      else setError(candidateBlocked)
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

    const { idempotencyKey: _, ...body } = validated
    void _
    const payload = JSON.stringify(body)
    if (operation.current?.payload !== payload) operation.current = { payload, key: crypto.randomUUID() }
    flight.current = true
    setBusy(true)
    setError(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const result = await activityService.allocate({ ...validated, idempotencyKey: operation.current.key }, controller.signal)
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
          setRows([])
        }
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const errorText = error === 'invalidAllocation' ? c.invalidAllocation
    : error === 'noChange' ? c.noChange
      : error === 'removeAssigned' || error === 'targetBelowAssigned' || error === 'closedActivity' ? blockedMessage(error)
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
        <h2 tabIndex={-1} ref={heading}>{c.allocatedSaved}</h2>
        <p>{saved.title} · {parentAlloc.areaName}</p>
        <ul className="activity-allocation-review">
          {(saved.allocations.find(a => a.areaId === parentAlloc.areaId)?.branchAllocations ?? []).map(b => (
            <li key={b.id}>
              <strong>{b.branchName}</strong>
              <span>{c.branchTarget}: {number(b.target)} · {c.branchDueDate}: {projectDate(b.dueDate, locale)}</span>
            </li>
          ))}
        </ul>
        <div className="access-actions">
          <a className="primary action-link project-open" href={`/activities/${encodeURIComponent(saved.id)}`}>{c.backActivity}</a>
          <a className="secondary action-link" href="/activities">{c.back}</a>
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy}>
        <AnimatedResults changeKey={`${parentAlloc.areaId}:${review}`}>
          <section className="application-card">
            <h2 tabIndex={-1} ref={heading}>{review ? c.reviewAllocateTitle : c.allocateWork}</h2>

            {!review && permittedAreas.length > 1 && (
              <div className="field">
                <AccordionSelect
                  id="allocate-area"
                  label={c.parentAreaLabel}
                  value={parentAlloc.areaId}
                  disabled={busy}
                  options={permittedAreas.map(a => ({ value: a.areaId, label: `${a.areaName} (${number(a.target)})` }))}
                  onChange={selectArea}
                />
              </div>
            )}

            <dl className="review-facts">
              <div><dt>{c.area}</dt><dd>{parentAlloc.areaName}</dd></div>
              <div><dt>{c.branchAllocatedSummary}</dt><dd>{number(allocatedSum)} / {number(parentAlloc.target)}</dd></div>
              <div><dt>{c.remainingPlaces}</dt><dd>{number(remainingPlaces)}</dd></div>
              <div><dt>{c.parentLimits}</dt><dd>{projectDate(detail.record.startDate, locale)} – {projectDate(parentAlloc.dueDate, locale)}</dd></div>
            </dl>

            {review ? <>
              <Accordion id="allocate-before" label={c.beforeAllocation}>
                {existingBranches.length ? (
                  <ul className="activity-allocation-review">
                    {existingBranches.map(b => (
                      <li key={b.id}>
                        <strong>{b.branchName}</strong>
                        <span>{c.branchTarget}: {number(b.target)} · {c.branchDueDate}: {projectDate(b.dueDate, locale)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="field-hint">{c.unassignedBranch}</p>}
              </Accordion>
              <h3>{c.afterAllocation}</h3>
              {rows.length ? (
                <ul className="activity-allocation-review">
                  {rows.map((row, idx) => (
                    <li key={`${row.branchId}-${idx}`}>
                      <strong>{selectableBranches.find(b => b.id === row.branchId)?.name ?? row.branchId}</strong>
                      <span>{c.branchTarget}: {number(Number(row.target))} · {c.branchDueDate}: {projectDate(row.dueDate, locale)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="field-hint">{c.unassignedBranch}</p>}
              <h3>{c.allocateReason}</h3>
              <p className="project-description">{reason.trim()}</p>
              <div className="area-confirm">
                <input id="allocate-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
                <label htmlFor="allocate-confirm">{c.confirmAllocate}</label>
              </div>
            </> : <>
              <fieldset className="activity-allocations-group" disabled={busy}>
                <legend>{c.branchAllocations}</legend>
                <p className="field-hint">{c.allocateIntro}</p>
                {!selectableBranches.length && <p className="feedback error" role="alert">{c.noActiveBranches}</p>}
                {rows.map((row, index) => {
                  const existing = existingBranches.find(b => b.branchId === row.branchId)
                  const rowImpact = detail.impact.branchImpacts.find(b => b.areaId === parentAlloc.areaId && b.branchId === row.branchId)
                  const lockRemoval = Boolean(rowImpact && (rowImpact.assigned > 0 || rowImpact.attendanceCount > 0))
                  return (
                    <div className="activity-allocation-row" key={index}>
                      <AccordionSelect
                        id={`branch-alloc-branch-${index}`}
                        label={`${c.branch} ${index + 1}`}
                        value={row.branchId}
                        disabled={busy || !selectableBranches.length || lockRemoval}
                        options={[
                          { value: '', label: c.chooseBranch },
                          ...selectableBranches.map(b => ({ value: b.id, label: b.name })),
                        ]}
                        onChange={value => updateRow(index, { branchId: value })}
                      />
                      <div className="field">
                        <label htmlFor={`branch-alloc-target-${index}`}>{c.branchTarget}</label>
                        <input
                          id={`branch-alloc-target-${index}`}
                          type="number"
                          min={rowImpact ? Math.max(1, rowImpact.assigned) : 1}
                          max={parentAlloc.target}
                          step={1}
                          required
                          disabled={busy}
                          value={row.target}
                          onChange={e => updateRow(index, { target: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={`branch-alloc-due-${index}`}>{c.branchDueDate}</label>
                        <DatePicker
                          id={`branch-alloc-due-${index}`}
                          min={detail.record.startDate}
                          max={parentAlloc.dueDate}
                          required
                          disabled={busy}
                          value={row.dueDate}
                          onChange={v => updateRow(index, { dueDate: v })}
                        />
                      </div>
                      <Button
                        className="secondary"
                        disabled={busy || lockRemoval}
                        aria-label={`${c.removeBranch} ${index + 1}`}
                        onClick={() => removeRow(index)}
                      >
                        {c.removeBranch}
                      </Button>
                      {(existing || rowImpact) && (
                        <p className="field-hint activity-allocation-row-note">
                          {c.assignedOfTarget}: {number(rowImpact?.assigned ?? existing?.assigned ?? 0)} / {number(Number(row.target) || existing?.target || 0)}
                          {' · '}{c.submittedCount}: {number(rowImpact?.attendanceCount ?? existing?.attendanceCount ?? 0)}
                          {lockRemoval ? ` · ${c.removeAssignedBlocked}` : ''}
                        </p>
                      )}
                    </div>
                  )
                })}
                <Button className="secondary" disabled={busy || !activeBranches.length || rows.length >= selectableBranches.length} onClick={addRow}>
                  {c.addBranchAllocation}
                </Button>
              </fieldset>

              {candidateBlocked && (
                <p className="feedback error" role="status">{blockedMessage(candidateBlocked)}</p>
              )}

              <div className="field">
                <label htmlFor="allocate-reason">{c.allocateReason}</label>
                <textarea id="allocate-reason" rows={3} maxLength={500} required disabled={busy} value={reason} onChange={e => { setReason(e.target.value); setError(null); setConfirmed(false) }} />
              </div>
            </>}

            <div className="review-actions">
              {review && (
                <Button className="secondary" disabled={busy} onClick={() => { setReview(false); setConfirmed(false); setError(null); requestAnimationFrame(() => heading.current?.focus({ preventScroll: true })) }}>{c.edit}</Button>
              )}
              <Button type="submit" className="primary" disabled={busy || !selectableBranches.length || !!candidateBlocked || (review && !confirmed)}>
                {busy ? <><span className="spinner" aria-hidden="true" />{c.savingAllocation}</> : review ? c.saveAllocation : c.reviewAllocation}
              </Button>
            </div>
          </section>
        </AnimatedResults>
      </form>
    )}
  </>
}
