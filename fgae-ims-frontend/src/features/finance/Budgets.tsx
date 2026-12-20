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
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import {
  budgetStatuses,
  canReadBudgets,
  type BudgetSnapshot,
} from '../../services/contracts/budgets'
import { membershipMoney } from '../membership/Membership'
import { budgetCopy } from './copy'

export function Budgets() {
  const { locale, t } = useLocale()
  const c = budgetCopy[locale]
  const loader = useCallback((signal: AbortSignal) => budgetService.load(signal), [])
  const { data, busy, error, load } = useOrganizationSession<BudgetSnapshot>(loader, canReadBudgets)

  return (
    <section className="workspace-page areas-page review-page finance-page motion-enter" aria-labelledby="budgets-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{t('financeNav')}</p>
          <h1 id="budgets-heading">{c.title}</h1>
          <p className="form-subtitle">{data?.canWrite ? c.introGlobal : c.introScoped}</p>
        </div>
      </div>

      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? <SessionNotice /> : error && (
        <div className="feedback error" role="alert">
          <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
          <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
        </div>
      )}

      {!error && data && <BudgetDirectory data={data} reload={load} />}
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
  } as CSSProperties

  return (
    <section className="application-card area-directory">
      <div className="directory-toolbar">
        <div className="directory-toolbar-heading">
          <h2>{c.title}</h2>
          <p className="field-hint">{data.canWrite ? c.adminPlannedNote : c.readOnlyNote}</p>
        </div>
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
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id}>
                    <th scope="row">
                      <span>{r.title}</span>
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
