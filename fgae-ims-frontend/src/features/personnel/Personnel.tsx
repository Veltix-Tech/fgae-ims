import { useCallback, useEffect, useRef, useState } from 'react'
import { personnelService } from '@personnel-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  IdentificationCardIcon,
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
import { canCreateArea } from '../../services/contracts/areas'
import {
  canReadPersonnel,
  employmentStatuses,
  personnelAccountStatuses,
  type PersonnelDetail,
  type PersonnelRecord,
  type PersonnelSnapshot,
} from '../../services/contracts/personnel'
import { PersonnelDetails, PersonnelHistoryList } from './PersonnelDetails'
import { PersonnelEdit } from './PersonnelEdit'
import { PersonnelOrganization } from './PersonnelOrganization'
import { personnelCopy } from './copy'

export function Personnel({ id, mode = 'list' }: { id?: string; mode?: 'list' | 'detail' | 'edit' | 'organization' }) {
  const { locale, t } = useLocale()
  const c = personnelCopy[locale]
  const editing = mode === 'edit' && !!id
  const viewingDetail = mode === 'detail' && !!id
  const viewingOrg = mode === 'organization'

  const loader = useCallback((signal: AbortSignal) => {
    if (id && (editing || viewingDetail)) return personnelService.detail(id, signal)
    return personnelService.load(signal)
  }, [editing, id, viewingDetail])

  const { data, busy, error, load } = useOrganizationSession<PersonnelSnapshot | PersonnelDetail>(loader, canReadPersonnel)

  const backHref = editing && id ? `/personnel/${encodeURIComponent(id)}` : '/personnel'
  const backText = editing && id ? c.backRecord : c.backPersonnel
  const headingText = viewingOrg ? c.orgTitle : editing ? c.editHeading : viewingDetail ? c.detailHeading : c.title
  const subtitle = viewingOrg
    ? data && canCreateArea(data.identity) ? c.orgIntroGlobal : c.orgIntroScoped
    : editing
      ? c.editIntro
      : viewingDetail
        ? c.detailIntro
        : data && canCreateArea(data.identity)
          ? c.introGlobal
          : c.introScoped

  return (
    <section className="workspace-page areas-page review-page projects-page activities-page assignments-page personnel-page motion-enter" aria-labelledby="personnel-heading">
      {mode !== 'list' && <a className="text-link" href={backHref}>{backText}</a>}
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.title}</p>
          <h1 id="personnel-heading">{headingText}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>
      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? <SessionNotice /> : error && (
        <div className="feedback error" role="alert">
          <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
          {mode !== 'list' && (error === 'orgNotFound' || error === 'mgrDeniedNote') && (
            <a className="secondary action-link" href="/personnel">{c.backPersonnel}</a>
          )}
          <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
        </div>
      )}
      {!error && data && (
        viewingOrg ? <PersonnelOrganization data={data as PersonnelSnapshot} reload={load} />
          : editing ? <PersonnelEdit key={`${(data as PersonnelDetail).record.id}:${(data as PersonnelDetail).record.version}`} detail={data as PersonnelDetail} reload={load} />
            : viewingDetail ? <PersonnelDetails detail={data as PersonnelDetail} />
              : <Directory data={data as PersonnelSnapshot} reload={load} />
      )}
    </section>
  )
}

function PersonnelRow({ record: r }: { record: PersonnelRecord }) {
  const { locale } = useLocale()
  const c = personnelCopy[locale]
  const [open, setOpen] = useState(false)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const panelId = `personnel-detail-${r.id}-panel`

  return (
    <li>
      <div className="activity-row-summary personnel-row-summary">
        <div className="area-identity">
          <span className="area-symbol"><IdentificationCardIcon size={21} aria-hidden="true" /></span>
          <div>
            <h3>
              <a className="activity-title-link" href={`/personnel/${encodeURIComponent(r.id)}`} aria-label={`${r.name} — ${r.jobTitle || c.missingJob}`}>
                {r.name}
              </a>
            </h3>
            <span className="field-hint">{r.jobTitle || c.missingJob}</span>
          </div>
        </div>
        <div className="personnel-branch-cell">
          <p>{r.branchName}</p>
          {r.department && <p className="field-hint">{r.department}</p>}
        </div>
        <div className="personnel-emp-cell">
          <span className="facility-status" data-state={r.employment}><span aria-hidden="true" />{c[r.employment]}</span>
        </div>
        <div className="personnel-account-cell">
          <p className="personnel-account-primary">{c[`account${r.account}` as const]}</p>
          {(r.needsContact || r.needsJob) && (
            <p className="field-hint">
              {[r.needsContact ? c.needsContactBadge : '', r.needsJob ? c.needsJobBadge : ''].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <div className="personnel-actions-cell">
          <a className="secondary action-link personnel-row-btn" href={`/personnel/${encodeURIComponent(r.id)}`} aria-label={`${c.viewAction}: ${r.name}`}>
            {c.viewAction}
          </a>
          {r.canEdit && (
            <a className="secondary action-link personnel-row-btn" href={`/personnel/${encodeURIComponent(r.id)}/edit`} aria-label={`${c.editAction}: ${r.name}`}>
              {c.editAction}
            </a>
          )}
          <Button
            className="secondary activity-detail-toggle"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${c.detailsToggle}: ${r.name}`}
            onClick={() => setOpen(o => !o)}
          >
            <span>{c.detailsToggle} ({number(r.history.length)})</span>
            <CaretDownIcon size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div id={panelId} className="accordion-panel" data-open={open} aria-hidden={!open} inert={!open}>
        <div className="accordion-content">
          <div className="activity-detail-drawer" role="region" aria-label={c.detailsRegion}>
            <dl className="review-facts">
              <div><dt>{c.contactPhoneLabel}</dt><dd>{r.contactPhone || c.noneRecorded}</dd></div>
              <div><dt>{c.emergencyContactLabel}</dt><dd>{r.emergencyContact || c.noneRecorded}</dd></div>
              <div><dt>{c.loginEmailLabel}</dt><dd>{r.loginEmail ?? c.noAccountLinked}</dd></div>
              <div><dt>{c.documentsLabel}</dt><dd>{number(r.documents.length)}</dd></div>
              <div><dt>{c.updatedLabel}</dt><dd><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></dd></div>
              {r.notes && <div className="project-description"><dt>{c.notesLabel}</dt><dd>{r.notes}</dd></div>}
            </dl>
            <h4 className="activity-allocations-heading">{c.historyHeading}</h4>
            <PersonnelHistoryList history={r.history} ordered />
          </div>
        </div>
      </div>
    </li>
  )
}

function Directory({ data, reload }: { data: PersonnelSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = personnelCopy[locale]
  const params = new URLSearchParams(location.search)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [employment, setEmployment] = useState(() => employmentStatuses.some(s => s === params.get('employment')) ? params.get('employment')! : '')
  const [account, setAccount] = useState(() => personnelAccountStatuses.some(s => s === params.get('account')) ? params.get('account')! : '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [followup, setFollowup] = useState(() => ['needs-contact', 'needs-job'].includes(params.get('followup') ?? '') ? params.get('followup')! : '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!employment) + Number(!!account) + Number(!!branch) + Number(!!followup)
  const clear = () => {
    setQ('')
    setEmployment('')
    setAccount('')
    setBranch('')
    setFollowup('')
    setPage(1)
  }

  const filtered = data.records.filter(r => {
    if (employment && r.employment !== employment) return false
    if (account && r.account !== account) return false
    if (branch && r.branchId !== branch) return false
    if (followup === 'needs-contact' && !r.needsContact) return false
    if (followup === 'needs-job' && !r.needsJob) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.name} ${r.jobTitle} ${r.department} ${r.branchName} ${r.areaName}`.toLocaleLowerCase().includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'employment', 'account', 'branch', 'followup', 'page']) url.searchParams.delete(k)
    for (const [k, v] of [
      ['q', q],
      ['employment', employment],
      ['account', account],
      ['branch', branch],
      ['followup', followup],
      ['page', current > 1 ? String(current) : ''],
    ]) if (v) url.searchParams.set(k!, v)
    history.replaceState(null, '', url)
  }, [q, employment, account, branch, followup, current])

  return (
    <section className="application-card area-directory">
      <DirectoryToolbar href="/personnel/organization" label={c.orgTitle}>
        <h2>{c.title}</h2>
      </DirectoryToolbar>

      <dl className="review-facts activity-metrics">
        <div><dt>{c.totalMetric}</dt><dd>{number(data.records.length)}</dd></div>
        <div><dt>{c.activeMetric}</dt><dd>{number(data.records.filter(r => r.employment === 'ACTIVE').length)}</dd></div>
        <div><dt>{c.needsContactMetric}</dt><dd>{number(data.records.filter(r => r.needsContact).length)}</dd></div>
        <div><dt>{c.needsJobMetric}</dt><dd>{number(data.records.filter(r => r.needsJob).length)}</dd></div>
      </dl>

      <search className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="personnel-search">{c.search}</label>
          <input
            id="personnel-search"
            type="search"
            maxLength={120}
            placeholder={c.search}
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
          />
        </div>
        <Button id="personnel-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="personnel-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="personnel-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
          <ArrowClockwiseIcon size={19} aria-hidden="true" />
        </Button>
      </search>

      <div id="personnel-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="personnel-employment-filter"
              label={c.employmentFilter}
              value={employment}
              options={[{ value: '', label: c.allEmployment }, ...employmentStatuses.map(s => ({ value: s, label: c[s] }))]}
              onChange={v => { setEmployment(v); setPage(1) }}
            />
            <AccordionSelect
              id="personnel-account-filter"
              label={c.accountFilter}
              value={account}
              options={[{ value: '', label: c.allAccounts }, ...personnelAccountStatuses.map(s => ({ value: s, label: c[`account${s}` as const] }))]}
              onChange={v => { setAccount(v); setPage(1) }}
            />
            {data.branches.length > 1 && (
              <AccordionSelect
                id="personnel-branch-filter"
                label={c.branchFilter}
                value={branch}
                options={[{ value: '', label: c.allBranches }, ...data.branches.map(b => ({ value: b.id, label: b.name }))]}
                onChange={v => { setBranch(v); setPage(1) }}
              />
            )}
            <AccordionSelect
              id="personnel-followup-filter"
              label={c.followupFilter}
              value={followup}
              options={[
                { value: '', label: c.allFollowups },
                { value: 'needs-contact', label: c.needsContactOnly },
                { value: 'needs-job', label: c.needsJobOnly },
              ]}
              onChange={v => { setFollowup(v); setPage(1) }}
            />
          </div>
        </div>
      </div>

      {filterCount > 0 && (
        <div className="facility-filter-chips">
          {employment && (
            <Button className="facility-filter-chip" onClick={() => { setEmployment(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.employmentFilter}`}>
              <span>{c[employment as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {account && (
            <Button className="facility-filter-chip" onClick={() => { setAccount(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.accountFilter}`}>
              <span>{c[`account${account}` as keyof typeof c]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {branch && (
            <Button className="facility-filter-chip" onClick={() => { setBranch(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.branchFilter}`}>
              <span>{data.branches.find(b => b.id === branch)?.name ?? branch}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {followup && (
            <Button className="facility-filter-chip" onClick={() => { setFollowup(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.followupFilter}`}>
              <span>{followup === 'needs-contact' ? c.needsContactOnly : c.needsJobOnly}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <div className="area-result-heading facility-result-heading">
        <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
        <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
        {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
      </div>

      <div className="area-columns facility-columns activity-columns personnel-columns" aria-hidden="true">
        <span>{c.nameCol}</span><span>{c.branchCol}</span><span>{c.employmentCol}</span><span>{c.accountCol}</span><span>{c.actionsCol}</span>
      </div>

      <AnimatedResults changeKey={JSON.stringify([q, employment, account, branch, followup, current])}>
        <ul className="area-list activity-list">
          {filtered.slice((current - 1) * 8, current * 8).map(r => (
            <PersonnelRow key={r.id} record={r} />
          ))}
        </ul>
        {!filtered.length && <p className="workspace-empty">{data.records.length ? c.empty : c.noRecords}</p>}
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
