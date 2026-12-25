import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { allowanceService } from '@allowances-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { BackToFinanceDashboardLink } from '../../components/BackToFinanceDashboardLink'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { AreaError } from '../../services/contracts/areas'
import {
  allowanceStates,
  canCreateAllowance,
  canEditAllowanceRecord,
  canReadAllowances,
  type AllowanceDetail as AllowanceDetailData,
  type AllowanceOptions,
  type AllowanceSnapshot,
} from '../../services/contracts/allowances'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { AllowanceCreate } from './AllowanceCreate'
import { AllowanceDetail } from './AllowanceDetail'
import { AllowanceEdit } from './AllowanceEdit'
import { allowanceCopy } from './copy'

export function Allowances({
  id,
  mode = 'list',
}: {
  id?: string
  mode?: 'list' | 'create' | 'detail' | 'edit'
}) {
  const { locale, t } = useLocale()
  const c = allowanceCopy[locale]
  const creating = mode === 'create'
  const editing = mode === 'edit' && !!id
  const viewingDetail = mode === 'detail' && !!id

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (creating) return allowanceService.options(signal)
      if (editing && id) {
        const [detail, options] = await Promise.all([
          allowanceService.detail(id, signal),
          allowanceService.options(signal),
        ])
        if (!canEditAllowanceRecord(detail.identity, detail.record)) {
          throw new AreaError(
            detail.record.state === 'DRAFT' || detail.record.state === 'RETURNED' ? 'FORBIDDEN' : 'CONFLICT',
          )
        }
        return { ...detail, options }
      }
      if (viewingDetail && id) return allowanceService.detail(id, signal)
      return allowanceService.load(signal)
    },
    [creating, editing, id, viewingDetail],
  )

  const guard = creating || editing ? canCreateAllowance : canReadAllowances
  const { data, busy, error, load } = useOrganizationSession<
    AllowanceSnapshot | AllowanceOptions | (AllowanceDetailData & { options?: AllowanceOptions })
  >(loader, guard)

  const variant = data && 'variant' in data ? data.variant : null
  const heading = creating ? c.createTitle : editing ? c.editTitle : viewingDetail ? c.detailTitle : c.title
  const subtitle = creating
    ? c.createIntro
    : editing
      ? c.editIntro
      : viewingDetail
        ? c.detailIntro
        : variant === 'global'
          ? c.introGlobal
          : variant === 'finance'
            ? c.introFinance
            : variant === 'project'
              ? c.introProject
              : variant === 'evidence'
                ? c.introEvidence
                : c.introOwn

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="allowances-heading">
      {!viewingDetail && !creating && !editing && <BackToFinanceDashboardLink />}
      {(viewingDetail || creating) && <a className="text-link" href="/allowances">{c.backList}</a>}
      {editing && id && <a className="text-link" href={`/allowances/${encodeURIComponent(id)}`}>{c.backDetail}</a>}

      <div className="application-heading">
        <div>
          <p className="eyebrow">{t('financeNav')}</p>
          <h1 id="allowances-heading">{heading}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>

      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {creating || viewingDetail ? c.loadingDetail : c.loading}
        </p>
      )}
      {error === 'homeSignInNote' ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{editing && error === 'orgStale' ? c.notEditableError : t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
            {(viewingDetail || creating || editing) && (error === 'orgNotFound' || error === 'mgrDeniedNote' || error === 'orgStale') && (
              <a className="secondary action-link" href={editing && id ? `/allowances/${encodeURIComponent(id)}` : '/allowances'}>
                {editing && id ? c.backDetail : c.backList}
              </a>
            )}
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && creating && <AllowanceCreate options={data as AllowanceOptions} />}
      {!error && data && editing && (data as AllowanceDetailData & { options?: AllowanceOptions }).options && (
        <AllowanceEdit
          key={`${(data as AllowanceDetailData).record.id}:${(data as AllowanceDetailData).record.version}`}
          record={(data as AllowanceDetailData).record}
          options={(data as AllowanceDetailData & { options: AllowanceOptions }).options}
          reload={load}
        />
      )}
      {!error && data && viewingDetail && (
        <AllowanceDetail
          key={`${(data as AllowanceDetailData).record.id}:${(data as AllowanceDetailData).record.version}`}
          detail={data as AllowanceDetailData}
          reload={load}
        />
      )}
      {!error && data && mode === 'list' && (
        <AllowanceDirectory data={data as AllowanceSnapshot} reload={load} />
      )}
    </section>
  )
}

function AllowanceDirectory({ data, reload }: { data: AllowanceSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = allowanceCopy[locale]
  const params = new URLSearchParams(location.search)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [stateFilter, setStateFilter] = useState(() =>
    allowanceStates.some(s => s === params.get('state')) ? params.get('state')! : '',
  )
  const [project, setProject] = useState(() => params.get('project') ?? '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!stateFilter) + Number(!!project) + Number(!!branch)
  const clear = () => {
    setQ('')
    setStateFilter('')
    setProject('')
    setBranch('')
    setPage(1)
  }

  const filtered = data.records.filter(r => {
    if (stateFilter && r.state !== stateFilter) return false
    if (project && r.projectId !== project) return false
    if (branch && r.branchId !== branch) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.title} ${r.volunteerName} ${r.supervisorName} ${r.projectName} ${r.branchName} ${r.id}`
      .toLocaleLowerCase()
      .includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'state', 'project', 'branch', 'page']) url.searchParams.delete(k)
    for (const [k, v] of [
      ['q', q],
      ['state', stateFilter],
      ['project', project],
      ['branch', branch],
      ['page', current > 1 ? String(current) : ''],
    ]) if (v) url.searchParams.set(k!, v)
    history.replaceState(null, '', url)
  }, [q, stateFilter, project, branch, current])

  const tableLabels = {
    '--label-2': `"${c.peopleCol}"`,
    '--label-3': `"${c.amountCol}"`,
    '--label-4': `"${c.stateCol}"`,
    '--label-5': `"${c.updatedCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="application-card area-directory">
      <div className="directory-toolbar activity-detail-toolbar">
        <div className="directory-toolbar-heading">
          <h2>{c.title}</h2>
        </div>
        {data.canCreate && (
          <div className="activity-detail-actions">
            <a className="primary action-link" href="/allowances/new">{c.createButton}</a>
          </div>
        )}
      </div>

      <dl className="review-facts activity-metrics finance-metrics">
        <div><dt>{c.totalMetric}</dt><dd>{number(data.records.length)}</dd></div>
        <div><dt>{c.submittedMetric}</dt><dd>{number(data.records.filter(r => r.state === 'SUBMITTED').length)}</dd></div>
        <div><dt>{c.verifiedMetric}</dt><dd>{number(data.records.filter(r => r.state === 'VERIFIED').length)}</dd></div>
        <div><dt>{c.approvedMetric}</dt><dd>{number(data.records.filter(r => r.state === 'APPROVED' || r.state === 'PAID').length)}</dd></div>
      </dl>

      <search className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="allowances-search">{c.search}</label>
          <input
            id="allowances-search"
            type="search"
            maxLength={120}
            placeholder={c.search}
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
          />
        </div>
        <Button id="allowances-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="allowances-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="allowances-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
          <ArrowClockwiseIcon size={19} aria-hidden="true" />
        </Button>
      </search>

      <div id="allowances-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="allowances-state-filter"
              label={c.stateFilter}
              value={stateFilter}
              options={[{ value: '', label: c.allStates }, ...allowanceStates.map(s => ({ value: s, label: c[s] }))]}
              onChange={v => { setStateFilter(v); setPage(1) }}
            />
            {data.projects.length > 1 && (
              <AccordionSelect
                id="allowances-project-filter"
                label={c.projectFilter}
                value={project}
                options={[{ value: '', label: c.allProjects }, ...data.projects.map(p => ({ value: p.id, label: p.name }))]}
                onChange={v => { setProject(v); setPage(1) }}
              />
            )}
            {data.branches.length > 1 && (
              <AccordionSelect
                id="allowances-branch-filter"
                label={c.branchFilter}
                value={branch}
                options={[{ value: '', label: c.allBranches }, ...data.branches.map(b => ({ value: b.id, label: b.name }))]}
                onChange={v => { setBranch(v); setPage(1) }}
              />
            )}
          </div>
        </div>
      </div>

      {filterCount > 0 && (
        <div className="facility-filter-chips">
          {stateFilter && (
            <Button className="facility-filter-chip" onClick={() => { setStateFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.stateFilter}`}>
              <span>{c[stateFilter as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {project && (
            <Button className="facility-filter-chip" onClick={() => { setProject(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.projectFilter}`}>
              <span>{data.projects.find(p => p.id === project)?.name ?? project}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {branch && (
            <Button className="facility-filter-chip" onClick={() => { setBranch(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.branchFilter}`}>
              <span>{data.branches.find(b => b.id === branch)?.name ?? branch}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="area-result-heading facility-result-heading">
        <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
        <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
        {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
      </div>

      <AnimatedResults changeKey={JSON.stringify([q, stateFilter, project, branch, current])}>
        {filtered.length ? (
          <div tabIndex={0} role="region" aria-labelledby="allowances-table-caption" className="table-wrapper finance-table-wrap">
            <table className="finance-table allowances-table" style={tableLabels}>
              <caption id="allowances-table-caption">{c.tableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{c.allowanceCol}</th>
                  <th scope="col">{c.peopleCol}</th>
                  <th scope="col">{c.amountCol}</th>
                  <th scope="col">{c.stateCol}</th>
                  <th scope="col">{c.updatedCol}</th>
                  <th scope="col">{c.actionsCol}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice((current - 1) * 8, current * 8).map(r => (
                  <tr key={r.id}>
                    <th scope="row">
                      <a className="activity-title-link" href={`/allowances/${encodeURIComponent(r.id)}`}>
                        {r.title}
                      </a>
                      <span className="field-hint finance-cell-sub">{r.projectName} · {r.branchName}</span>
                    </th>
                    <td>
                      <span>{r.volunteerName}</span>
                      <span className="field-hint finance-cell-sub">{r.supervisorName}</span>
                    </td>
                    <td className="personnel-org-num">
                      {data.amountsVisible && r.amountMinor !== null
                        ? membershipMoney(r.amountMinor, locale)
                        : <span className="field-hint">{c.amountHidden}</span>}
                    </td>
                    <td>
                      <span className="facility-status" data-state={r.state}><span aria-hidden="true" />{c[r.state]}</span>
                    </td>
                    <td><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></td>
                    <td>
                      <a
                        className={r.allowedActions.length > 0 ? 'primary action-link finance-row-btn' : 'secondary action-link finance-row-btn'}
                        href={`/allowances/${encodeURIComponent(r.id)}`}
                        aria-label={`${c.viewAction}: ${r.title}`}
                      >
                        {c.viewAction}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="workspace-empty">{data.records.length ? c.empty : c.noRecords}</p>
        )}
      </AnimatedResults>

      <nav className="directory-pages" aria-label={t('portPage')}>
        <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
        <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
        <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
      </nav>
      <p className="workspace-footnote">{c.footnote}</p>
    </section>
  )
}
