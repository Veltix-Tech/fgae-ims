import { useCallback, useEffect, useRef, useState } from 'react'
import { activityService } from '@activities-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  ClipboardTextIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { DirectoryToolbar } from '../../components/DirectoryToolbar'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import {
  activityStates,
  canReadBranchProgress,
  type AllocationState,
  type BranchProgressAreaRow,
  type BranchProgressSnapshot,
} from '../../services/contracts/activities'
import { canReadProjectRecord } from '../../services/contracts/projects'
import { activityCopy } from './copy'

const allocationBadgeKey: Record<AllocationState, 'ASSIGNED' | 'ALLOC_IN_PROGRESS' | 'ALLOC_COMPLETED'> = {
  ASSIGNED: 'ASSIGNED',
  IN_PROGRESS: 'ALLOC_IN_PROGRESS',
  COMPLETED: 'ALLOC_COMPLETED',
}

const gapOptions = ['unplaced', 'unfilled', 'pending-attendance', 'completed'] as const

export function BranchProgress() {
  const { locale, t } = useLocale()
  const c = activityCopy[locale]
  const loader = useCallback((signal: AbortSignal) => activityService.branchProgress(signal), [])
  const { data, busy, error, load } = useOrganizationSession<BranchProgressSnapshot>(loader, canReadBranchProgress)

  return (
    <section className="workspace-page areas-page review-page projects-page activities-page motion-enter" aria-labelledby="branch-progress-heading">
      <a className="text-link" href="/activities">{c.back}</a>
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.title}</p>
          <h1 id="branch-progress-heading">{c.progressTitle}</h1>
          <p className="form-subtitle">{c.progressIntro}</p>
        </div>
      </div>
      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.progressLoading}</p>}
      {error === 'homeSignInNote' ? <SessionNotice /> : error && (
        <div className="feedback error" role="alert">
          <p>{t(error)}</p>
          <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
        </div>
      )}
      {data && <ProgressDirectory data={data} reload={load} />}
    </section>
  )
}

function ProgressRow({ row, identity }: { row: BranchProgressAreaRow; identity: BranchProgressSnapshot['identity'] }) {
  const { locale } = useLocale()
  const c = activityCopy[locale]
  const [open, setOpen] = useState(false)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const panelId = `branch-progress-${row.areaAllocationId}-panel`
  const branchNames = row.branches.length
    ? row.branches.map(b => b.branchName).join(', ')
    : c.unassignedBranch

  return (
    <li>
      <div className="activity-row-summary">
        <div className="area-identity">
          <span className="area-symbol"><ClipboardTextIcon size={21} aria-hidden="true" /></span>
          <div>
            <h3><a className="activity-title-link" href={`/activities/${encodeURIComponent(row.activityId)}`}>{row.activityTitle}</a></h3>
            <span className="facility-code">{row.activityCode} · {row.areaName}</span>
          </div>
        </div>
        <p className="activity-project-cell">
          <span className="area-mobile-label">{c.progressFilterBranch}: </span>
          {branchNames}
        </p>
        <p className="activity-dates-cell">
          <span className="area-mobile-label">{c.dueDate}: </span>
          {projectDate(row.dueDate, locale)}
        </p>
        <div className="activity-badges">
          <span className="facility-status" data-state={row.activityState}><span aria-hidden="true" />{c[row.activityState]}</span>
          {row.needsBranchAllocation && <span className="activity-followup-pill">{c.needsBranchBadge}</span>}
          {!row.needsBranchAllocation && row.unplacedTarget > 0 && !['COMPLETED', 'CANCELLED'].includes(row.activityState) && (
            <span className="activity-followup-pill">{c.progressUnplacedNote}: {number(row.unplacedTarget)}</span>
          )}
        </div>
        <p className="activity-places-cell">
          <span className="area-mobile-label">{c.assignedOfTarget}: </span>
          {number(row.assignedTotal)} / {number(row.areaTarget)}
        </p>
        <div className="activity-toggle-cell">
          <Button
            className="secondary activity-detail-toggle"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${c.detailsToggle} (${number(row.branches.length)}): ${row.activityTitle}`}
            onClick={() => setOpen(o => !o)}
          >
            <span>{c.detailsToggle} ({number(row.branches.length)})</span>
            <CaretDownIcon size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div id={panelId} className="accordion-panel" data-open={open} aria-hidden={!open} inert={!open}>
        <div className="accordion-content">
          <div className="activity-detail-drawer">
            <dl className="review-facts">
              <div><dt>{c.progressPlacedMetric}</dt><dd>{number(row.placedTarget)} / {number(row.areaTarget)}</dd></div>
              <div><dt>{c.progressUnplacedNote}</dt><dd>{number(row.unplacedTarget)}</dd></div>
              <div><dt>{c.progressAttendanceMetric}</dt><dd>{number(row.verifiedAttendance)} / {number(row.submittedAttendance)}</dd></div>
              <div><dt>{c.pendingCount}</dt><dd>{number(row.pendingAttendance)}</dd></div>
              <div>
                <dt>{c.project}</dt>
                <dd>
                  {row.projectId ? (
                    canReadProjectRecord(identity, row.projectId)
                      ? <a className="text-link" href={`/projects/${encodeURIComponent(row.projectId)}`}>{row.projectName}</a>
                      : row.projectName
                  ) : c.standalone}
                </dd>
              </div>
              <div><dt>{c.dates}</dt><dd>{projectDate(row.startDate, locale)} – {projectDate(row.endDate, locale)}</dd></div>
            </dl>

            <div className="activity-detail-actions">
              {row.canAllocate && (
                <a className="primary action-link" href={`/activities/${encodeURIComponent(row.activityId)}/allocate`}>
                  {c.progressOpenAllocate}
                </a>
              )}
              <a className="secondary action-link" href={`/activities/${encodeURIComponent(row.activityId)}`}>
                {c.viewActivity}
              </a>
            </div>

            <h4 className="activity-allocations-heading">{c.branchAllocations}</h4>
            {row.branches.length ? (
              <ul className="activity-allocations-list">
                {row.branches.map(b => (
                  <li key={b.allocationId}>
                    <div>
                      <strong>{b.branchName}</strong>
                      <p className="field-hint">
                        {c.branchDueDate}: {projectDate(b.dueDate, locale)}
                        {b.branchState === 'ARCHIVED' ? ` · ${c.progressArchivedBranch}` : ''}
                        {b.missingSupervisorCount > 0 ? ` · ${c.progressMissingSupervisor}: ${number(b.missingSupervisorCount)}` : ''}
                      </p>
                    </div>
                    <span className="facility-status" data-state={b.state}><span aria-hidden="true" />{c[allocationBadgeKey[b.state]]}</span>
                    <p>{c.assignedOfTarget}: <strong>{number(b.assigned)} / {number(b.target)}</strong></p>
                    <p>{c.progressAttendanceMetric}: <strong>{number(b.verifiedAttendance)} / {number(b.submittedAttendance)}</strong> ({c.pendingCount}: {number(b.pendingAttendance)})</p>
                  </li>
                ))}
              </ul>
            ) : <p className="field-hint">{c.unassignedBranch}</p>}
          </div>
        </div>
      </div>
    </li>
  )
}

function ProgressDirectory({ data, reload }: { data: BranchProgressSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = activityCopy[locale]
  const params = new URLSearchParams(location.search)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [status, setStatus] = useState(() => activityStates.some(s => s === params.get('status')) ? params.get('status')! : '')
  const [area, setArea] = useState(() => params.get('area') ?? '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [gap, setGap] = useState(() => gapOptions.some(g => g === params.get('gap')) ? params.get('gap')! : '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!status) + Number(!!area) + Number(!!branch) + Number(!!gap)
  const clear = () => { setQ(''); setStatus(''); setArea(''); setBranch(''); setGap(''); setPage(1) }

  const filtered = data.records
    .filter(r => {
      if (status && r.activityState !== status) return false
      if (area && r.areaId !== area) return false
      if (branch && !r.branches.some(b => b.branchId === branch)) return false
      if (gap === 'unplaced' && !(r.unplacedTarget > 0 && !['COMPLETED', 'CANCELLED'].includes(r.activityState))) return false
      if (gap === 'unfilled' && !(r.branches.some(b => b.assigned < b.target) && !['COMPLETED', 'CANCELLED'].includes(r.activityState))) return false
      if (gap === 'pending-attendance' && r.pendingAttendance === 0) return false
      if (gap === 'completed' && r.activityState !== 'COMPLETED') return false
      const term = q.trim().toLocaleLowerCase()
      if (!term) return true
      const haystack = `${r.activityTitle} ${r.activityCode} ${r.areaName} ${r.projectName ?? ''} ${r.branches.map(b => b.branchName).join(' ')}`.toLocaleLowerCase()
      return haystack.includes(term)
    })
    .sort((a, b) =>
      Number(['COMPLETED', 'CANCELLED'].includes(a.activityState)) - Number(['COMPLETED', 'CANCELLED'].includes(b.activityState)) ||
      Number(b.needsBranchAllocation) - Number(a.needsBranchAllocation) ||
      a.dueDate.localeCompare(b.dueDate) ||
      a.activityTitle.localeCompare(b.activityTitle, locale),
    )

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const key of ['q', 'status', 'area', 'branch', 'gap', 'page']) url.searchParams.delete(key)
    for (const [key, value] of [
      ['q', q],
      ['status', status],
      ['area', area],
      ['branch', branch],
      ['gap', gap],
      ['page', current > 1 ? String(current) : ''],
    ]) if (value) url.searchParams.set(key!, value)
    history.replaceState(null, '', url)
  }, [q, status, area, branch, gap, current])

  const totalAreaTarget = data.records.reduce((s, r) => s + r.areaTarget, 0)
  const totalPlaced = data.records.reduce((s, r) => s + r.placedTarget, 0)
  const totalAssigned = data.records.reduce((s, r) => s + r.assignedTotal, 0)
  const totalSubmitted = data.records.reduce((s, r) => s + r.submittedAttendance, 0)
  const totalVerified = data.records.reduce((s, r) => s + r.verifiedAttendance, 0)
  const totalPending = data.records.reduce((s, r) => s + r.pendingAttendance, 0)
  const needingPlacement = data.records.filter(r => r.needsBranchAllocation || (r.unplacedTarget > 0 && !['COMPLETED', 'CANCELLED'].includes(r.activityState))).length

  const gapLabel = (value: string) =>
    value === 'unplaced' ? c.progressGapUnplaced
      : value === 'unfilled' ? c.progressGapUnfilled
        : value === 'pending-attendance' ? c.progressGapPendingAtt
          : c.progressGapCompleted

  const availableBranches = area ? data.branches.filter(b => b.areaId === area) : data.branches

  return (
    <section className="application-card area-directory">
      <DirectoryToolbar><h2>{c.progressTitle}</h2></DirectoryToolbar>

      <dl className="review-facts activity-metrics">
        <div><dt>{c.progressPlacedMetric}</dt><dd>{number(totalPlaced)} / {number(totalAreaTarget)}</dd></div>
        <div><dt>{c.progressAssignedMetric}</dt><dd>{number(totalAssigned)} / {number(totalPlaced)}</dd></div>
        <div><dt>{c.progressAttendanceMetric}</dt><dd>{number(totalVerified)} / {number(totalSubmitted)}</dd></div>
        <div><dt>{c.progressAttentionMetric}</dt><dd>{number(needingPlacement)} / {number(totalPending)}</dd></div>
      </dl>

      <div className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="branch-progress-search">{c.progressSearch}</label>
          <input id="branch-progress-search" type="search" maxLength={120} placeholder={c.progressSearch} value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
        </div>
        <Button id="branch-progress-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="branch-progress-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="branch-progress-refresh" className="secondary facility-refresh" aria-label={c.progressRefresh} title={c.progressRefresh} onClick={() => void reload()}><ArrowClockwiseIcon size={19} aria-hidden="true" /></Button>
      </div>

      <div id="branch-progress-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="branch-progress-status"
              label={c.status}
              value={status}
              options={[{ value: '', label: c.allStatuses }, ...activityStates.map(value => ({ value, label: c[value] }))]}
              onChange={v => { setStatus(v); setPage(1) }}
            />
            {data.areas.length > 1 && (
              <AccordionSelect
                id="branch-progress-area"
                label={c.area}
                value={area}
                options={[{ value: '', label: c.allAreas }, ...data.areas.map(a => ({ value: a.id, label: a.name }))]}
                onChange={v => { setArea(v); setBranch(''); setPage(1) }}
              />
            )}
            <AccordionSelect
              id="branch-progress-branch"
              label={c.progressFilterBranch}
              value={branch}
              options={[{ value: '', label: c.progressAllBranches }, ...availableBranches.map(b => ({ value: b.id, label: b.name }))]}
              onChange={v => { setBranch(v); setPage(1) }}
            />
            <AccordionSelect
              id="branch-progress-gap"
              label={c.progressFilterGap}
              value={gap}
              options={[
                { value: '', label: c.progressAllGaps },
                { value: 'unplaced', label: c.progressGapUnplaced },
                { value: 'unfilled', label: c.progressGapUnfilled },
                { value: 'pending-attendance', label: c.progressGapPendingAtt },
                { value: 'completed', label: c.progressGapCompleted },
              ]}
              onChange={v => { setGap(v); setPage(1) }}
            />
          </div>
        </div>
      </div>

      {filterCount > 0 && (
        <div className="facility-filter-chips">
          {status && (
            <Button className="facility-filter-chip" onClick={() => { setStatus(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.status}`}>
              <span>{c[status as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {area && (
            <Button className="facility-filter-chip" onClick={() => { setArea(''); setBranch(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.area}`}>
              <span>{data.areas.find(a => a.id === area)?.name ?? area}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {branch && (
            <Button className="facility-filter-chip" onClick={() => { setBranch(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.progressFilterBranch}`}>
              <span>{data.branches.find(b => b.id === branch)?.name ?? branch}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {gap && (
            <Button className="facility-filter-chip" onClick={() => { setGap(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.progressFilterGap}`}>
              <span>{gapLabel(gap)}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="area-result-heading facility-result-heading">
        <h3 ref={heading} tabIndex={-1}>{c.progressResults} <span className="application-count">{number(filtered.length)}</span></h3>
        <span className="sr-only" role="status">{c.progressResults}: {number(filtered.length)}</span>
        {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
      </div>

      <div className="area-columns facility-columns activity-columns" aria-hidden="true">
        <span>{c.titleField}</span><span>{c.progressFilterBranch}</span><span>{c.dueDate}</span><span>{c.status}</span><span>{c.assignedOfTarget}</span><span></span>
      </div>

      <AnimatedResults changeKey={JSON.stringify([q, status, area, branch, gap, current])}>
        <ul className="area-list activity-list">
          {filtered.slice((current - 1) * 8, current * 8).map(r => (
            <ProgressRow key={r.areaAllocationId} row={r} identity={data.identity} />
          ))}
        </ul>
        {!filtered.length && <p className="workspace-empty">{data.records.length ? c.progressEmpty : c.progressNoRecords}</p>}
      </AnimatedResults>

      <nav className="directory-pages" aria-label={t('portPage')}>
        <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
        <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
        <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
      </nav>
      <p className="workspace-footnote">{c.progressSummaryNote}</p>
    </section>
  )
}
