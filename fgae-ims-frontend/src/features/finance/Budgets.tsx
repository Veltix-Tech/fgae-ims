import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { budgetService } from '@budgets-adapter'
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
  budgetStatuses,
  canReadBudgets,
  canWriteBudgets,
  type BudgetDetail as BudgetDetailData,
  type BudgetOptions,
  type BudgetSnapshot,
} from '../../services/contracts/budgets'
import { membershipMoney } from '../membership/Membership'
import { BudgetDetail } from './BudgetDetail'
import { BudgetForm } from './BudgetForm'
import { budgetCopy } from './copy'

export function Budgets({
  id,
  mode = 'list',
}: {
  id?: string
  mode?: 'list' | 'create' | 'detail' | 'edit'
}) {
  const { locale, t } = useLocale()
  const c = budgetCopy[locale]
  const creating = mode === 'create'
  const editing = mode === 'edit' && !!id
  const viewingDetail = mode === 'detail' && !!id

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (creating) return budgetService.options(signal)
      if (editing && id) {
        const res = await budgetService.detail(id, signal)
        if (!canWriteBudgets(res.identity)) throw new AreaError('FORBIDDEN')
        return res
      }
      if (viewingDetail && id) return budgetService.detail(id, signal)
      return budgetService.load(signal)
    },
    [creating, editing, id, viewingDetail],
  )

  const guard = creating || editing ? canWriteBudgets : canReadBudgets
  const { data, busy, error, load } = useOrganizationSession<
    BudgetSnapshot | BudgetOptions | BudgetDetailData
  >(loader, guard)

  const heading = creating
    ? c.createTitle
    : editing
      ? c.editTitle
      : viewingDetail
        ? c.detailTitle
        : c.title
  const subtitle = creating
    ? c.createIntro
    : editing
      ? c.editIntro
      : viewingDetail
        ? c.detailIntro
        : (data as BudgetSnapshot | null)?.canWrite
          ? c.introGlobal
          : c.introScoped

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="budgets-heading">
      {!viewingDetail && !creating && !editing && <BackToFinanceDashboardLink />}
      {viewingDetail && <a className="text-link" href="/budgets">{c.backList}</a>}
      {creating && <a className="text-link" href="/budgets">{c.backList}</a>}
      {editing && id && <a className="text-link" href={`/budgets/${encodeURIComponent(id)}`}>{c.backDetail}</a>}

      <div className="application-heading">
        <div>
          <p className="eyebrow">{t('financeNav')}</p>
          <h1 id="budgets-heading">{heading}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>

      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {creating || editing || viewingDetail ? c.loadingDetail : c.loading}
        </p>
      )}
      {error === 'homeSignInNote' ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
            {(viewingDetail || editing || creating) && (error === 'orgNotFound' || error === 'mgrDeniedNote') && (
              <a className="secondary action-link" href="/budgets">{c.backList}</a>
            )}
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && creating && (
        <BudgetForm mode="create" options={{ projects: (data as BudgetOptions).projects, branches: (data as BudgetOptions).branches }} />
      )}
      {!error && data && viewingDetail && (
        <BudgetDetail detail={data as BudgetDetailData} />
      )}
      {!error && data && editing && (
        <BudgetForm
          key={`${(data as BudgetDetailData).record.id}:${(data as BudgetDetailData).record.version}`}
          mode="edit"
          record={(data as BudgetDetailData).record}
          options={(data as BudgetDetailData).options ?? { projects: [], branches: [] }}
          reload={load}
        />
      )}
      {!error && data && mode === 'list' && (
        <BudgetDirectory data={data as BudgetSnapshot} reload={load} />
      )}
    </section>
  )
}

function BudgetDirectory({ data, reload }: { data: BudgetSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = budgetCopy[locale]
  const params = new URLSearchParams(location.search)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [project, setProject] = useState(() => params.get('project') ?? '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [status, setStatus] = useState(() => budgetStatuses.some(s => s === params.get('status')) ? params.get('status')! : '')
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!project) + Number(!!branch) + Number(!!status)
  const clear = () => {
    setQ('')
    setProject('')
    setBranch('')
    setStatus('')
  }

  const filtered = data.records.filter(r => {
    if (project && r.projectId !== project) return false
    if (branch && r.branchId !== branch) return false
    if (status && r.status !== status) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.code} ${r.title} ${r.projectName} ${r.branchName} ${r.areaName} ${r.fiscalYear}`.toLocaleLowerCase().includes(term)
  })

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'project', 'branch', 'status']) url.searchParams.delete(k)
    for (const [k, v] of [
      ['q', q],
      ['project', project],
      ['branch', branch],
      ['status', status],
    ]) if (v) url.searchParams.set(k!, v)
    history.replaceState(null, '', url)
  }, [q, project, branch, status])

  const tableLabels = {
    '--label-2': `"${c.projectBranchCol}"`,
    '--label-3': `"${c.allocatedCol}"`,
    '--label-4': `"${c.committedCol}"`,
    '--label-5': `"${c.availableCol}"`,
    '--label-6': `"${c.statusCol}"`,
    '--label-7': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="application-card area-directory">
      <div className="directory-toolbar activity-detail-toolbar">
        <div className="directory-toolbar-heading">
          <h2>{c.title}</h2>
          <p className="field-hint">{data.canWrite ? c.adminManageNote : c.readOnlyNote}</p>
        </div>
        {data.canWrite && (
          <div className="activity-detail-actions">
            <a className="primary action-link" href="/budgets/new">{c.createButton}</a>
          </div>
        )}
      </div>

      {/* Totals come directly from the service snapshot DTO — never invented client-side */}
      <dl className="review-facts activity-metrics finance-metrics">
        <div><dt>{c.countMetric}</dt><dd>{number(data.totals.count)}</dd></div>
        <div><dt>{c.allocatedMetric}</dt><dd>{membershipMoney(data.totals.allocatedMinor, locale)}</dd></div>
        <div><dt>{c.committedMetric}</dt><dd>{membershipMoney(data.totals.committedMinor, locale)}</dd></div>
        <div><dt>{c.availableMetric}</dt><dd>{membershipMoney(data.totals.availableMinor, locale)}</dd></div>
      </dl>

      <search className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="budgets-search">{c.search}</label>
          <input
            id="budgets-search"
            type="search"
            maxLength={120}
            placeholder={c.search}
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </div>
        <Button id="budgets-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="budgets-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="budgets-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
          <ArrowClockwiseIcon size={19} aria-hidden="true" />
        </Button>
      </search>

      <div id="budgets-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            {data.projects.length > 1 && (
              <AccordionSelect
                id="budgets-project-filter"
                label={c.projectFilter}
                value={project}
                options={[{ value: '', label: c.allProjects }, ...data.projects.map(p => ({ value: p.id, label: p.name }))]}
                onChange={setProject}
              />
            )}
            {data.branches.length > 1 && (
              <AccordionSelect
                id="budgets-branch-filter"
                label={c.branchFilter}
                value={branch}
                options={[{ value: '', label: c.allBranches }, ...data.branches.map(b => ({ value: b.id, label: b.name }))]}
                onChange={setBranch}
              />
            )}
            <AccordionSelect
              id="budgets-status-filter"
              label={c.statusFilter}
              value={status}
              options={[{ value: '', label: c.allStatuses }, ...budgetStatuses.map(s => ({ value: s, label: c[s] }))]}
              onChange={setStatus}
            />
          </div>
        </div>
      </div>

      {filterCount > 0 && (
        <div className="facility-filter-chips">
          {project && (
            <Button className="facility-filter-chip" onClick={() => setProject('')} aria-label={`${c.removeFilter}: ${c.projectFilter}`}>
              <span>{data.projects.find(p => p.id === project)?.name ?? project}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {branch && (
            <Button className="facility-filter-chip" onClick={() => setBranch('')} aria-label={`${c.removeFilter}: ${c.branchFilter}`}>
              <span>{data.branches.find(b => b.id === branch)?.name ?? branch}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {status && (
            <Button className="facility-filter-chip" onClick={() => setStatus('')} aria-label={`${c.removeFilter}: ${c.statusFilter}`}>
              <span>{c[status as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="area-result-heading facility-result-heading">
        <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
        <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
        {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
      </div>

      <AnimatedResults changeKey={JSON.stringify([q, project, branch, status])}>
        {filtered.length ? (
          <div tabIndex={0} role="region" aria-labelledby="budgets-table-caption" className="table-wrapper finance-table-wrap">
            <table className="finance-table budgets-table" style={tableLabels}>
              <caption id="budgets-table-caption">{c.tableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{c.allocationCol}</th>
                  <th scope="col">{c.projectBranchCol}</th>
                  <th scope="col">{c.allocatedCol}</th>
                  <th scope="col">{c.committedCol}</th>
                  <th scope="col">{c.availableCol}</th>
                  <th scope="col">{c.statusCol}</th>
                  <th scope="col">{c.actionsCol}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id}>
                    <th scope="row">
                      <a className="activity-title-link" href={`/budgets/${encodeURIComponent(r.id)}`}>
                        {r.title}
                      </a>
                      <span className="field-hint finance-cell-sub">{r.code} · {c.yearCol} {r.fiscalYear}</span>
                    </th>
                    <td>
                      <span>{r.projectName}</span>
                      <span className="field-hint finance-cell-sub">{r.branchName} · {r.areaName}</span>
                    </td>
                    <td className="personnel-org-num">{membershipMoney(r.allocatedMinor, locale)}</td>
                    <td className="personnel-org-num">{membershipMoney(r.committedMinor, locale)}</td>
                    <td className="personnel-org-num finance-available">{membershipMoney(r.availableMinor, locale)}</td>
                    <td>
                      <span className="facility-status" data-state={r.status}><span aria-hidden="true" />{c[r.status]}</span>
                    </td>
                    <td>
                      <div className="finance-row-actions">
                        <a
                          className="secondary action-link finance-row-btn"
                          href={`/budgets/${encodeURIComponent(r.id)}`}
                          aria-label={`${c.viewAction}: ${r.title}`}
                        >
                          {c.viewAction}
                        </a>
                        {data.canWrite && (
                          <a
                            className="secondary action-link finance-row-btn"
                            href={`/budgets/${encodeURIComponent(r.id)}/edit`}
                            aria-label={`${c.editButton}: ${r.title}`}
                          >
                            {c.editAction}
                          </a>
                        )}
                      </div>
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

      <p className="workspace-footnote">{c.readOnlyNote} {c.footnote}</p>
    </section>
  )
}
