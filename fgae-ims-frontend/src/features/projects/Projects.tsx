import { useCallback, useEffect, useRef, useState } from 'react'
import { projectService } from '@projects-adapter'
import { FolderOpenIcon, MagnifyingGlassIcon, ArrowClockwiseIcon, ArrowUpRightIcon } from '@phosphor-icons/react'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { DirectoryToolbar } from '../../components/DirectoryToolbar'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { AreaError } from '../../services/contracts/areas'
import {
  canCreateProject,
  canEditProject,
  canReadProjects,
  projectStates,
  type ProjectDetail,
  type ProjectImpact,
  type ProjectRecord,
  type ProjectSnapshot,
} from '../../services/contracts/projects'
import { ProjectEditor } from './ProjectEditor'
import { projectCopy } from './copy'

export const projectDate = (value: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Africa/Addis_Ababa', calendar: 'gregory' }).format(
    new Date(value.length === 10 ? `${value}T12:00:00+03:00` : value),
  )
export const projectMoney = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: 'ETB' }).format(value / 100)

export function Projects({ id, create = false, edit = false }: { id?: string; create?: boolean; edit?: boolean }) {
  const { locale, t } = useLocale()
  const c = projectCopy[locale]
  const loader = useCallback(async (signal: AbortSignal): Promise<ProjectSnapshot | (ProjectDetail & { impact?: ProjectImpact })> => {
    if (create) {
      const s = await projectService.load(signal)
      if (!canCreateProject(s.identity)) throw new AreaError('FORBIDDEN')
      return s
    }
    if (id && edit) {
      const detail = await projectService.detail(id, signal)
      if (!canEditProject(detail.identity, id)) throw new AreaError('FORBIDDEN')
      const impact = await projectService.impact(id, signal)
      if (impact.version !== detail.record.version) throw new AreaError('CONFLICT')
      return { ...detail, impact }
    }
    return id ? projectService.detail(id, signal) : projectService.load(signal)
  }, [id, create, edit])

  const { data, busy, error, load } = useOrganizationSession(loader, canReadProjects)

  return <section className="workspace-page areas-page review-page projects-page motion-enter" aria-labelledby="projects-heading">
    {(id || create) && (
      <a className="text-link" href={edit && id ? `/projects/${encodeURIComponent(id)}` : '/projects'}>
        {edit ? c.backProject : c.back}
      </a>
    )}
    <div className="application-heading">
      <div>
        <p className="eyebrow">{c.title}</p>
        <h1 id="projects-heading">{create ? c.create : edit ? c.editProject : id ? c.details : c.title}</h1>
        <p className="form-subtitle">{create ? c.createNote : edit ? c.editIntro : !id ? c.intro : c.lifecycle}</p>
      </div>
    </div>
    {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
    {error === 'homeSignInNote' ? <SessionNotice /> : error && (
      <div className="feedback error" role="alert">
        <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
        <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
      </div>
    )}
    {data && (
      create ? <ProjectEditor /> :
        id && 'record' in data ? (
          edit ? <ProjectEditor key={`${id}:${data.record.version}`} old={data.record} impact={data.impact} identity={data.identity} reload={load} /> : <Details data={data} />
        ) : <Directory data={data} reload={load} />
    )}
  </section>
}

function Directory({ data, reload }: { data: ProjectSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = projectCopy[locale]
  const params = new URLSearchParams(location.search)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [state, setState] = useState(() => projectStates.some(s => s === params.get('status')) ? params.get('status')! : '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const filtered = data.records
    .filter(r => (!state || r.state === state) && `${r.name} ${r.code}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, locale))
  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const key of ['q', 'status', 'page']) url.searchParams.delete(key)
    for (const [key, value] of [['q', q], ['status', state], ['page', current > 1 ? String(current) : '']]) if (value) url.searchParams.set(key!, value)
    history.replaceState(null, '', url)
  }, [q, state, current])

  return <section className="application-card area-directory">
    <DirectoryToolbar href={canCreateProject(data.identity) ? '/projects/new' : undefined} label={c.create}><h2>{c.title}</h2></DirectoryToolbar>
    <div className="facility-tools">
      <div className="facility-search">
        <MagnifyingGlassIcon size={20} aria-hidden="true" />
        <label className="sr-only" htmlFor="project-search">{c.search}</label>
        <input id="project-search" type="search" maxLength={120} placeholder={c.search} value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
      </div>
      <Button className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}><ArrowClockwiseIcon size={20} aria-hidden="true" /></Button>
    </div>
    <Accordion id="project-filters" label={c.filters}>
      <AccordionSelect id="project-status" label={c.status} value={state} options={[{ value: '', label: c.all }, ...projectStates.map(value => ({ value, label: c[value] }))]} onChange={v => { setState(v); setPage(1) }} />
    </Accordion>
    <div className="area-result-heading">
      <h3 tabIndex={-1} ref={heading}>{c.title} <span className="application-count">{number(filtered.length)}</span></h3>
      <span className="sr-only" role="status">{c.title}: {number(filtered.length)}</span>
      {(q || state) && <Button className="text-button" onClick={() => { setQ(''); setState(''); setPage(1) }}>{t('portClear')}</Button>}
    </div>
    <div className="area-columns project-columns" aria-hidden="true"><span>{c.name}</span><span>{c.dates}</span><span>{c.status}</span><span>{c.activities}</span><span /></div>
    <AnimatedResults changeKey={JSON.stringify([q, state, current])}>
      <ul className="area-list project-list">
        {filtered.slice((current - 1) * 8, current * 8).map(r => (
          <li key={r.id}>
            <div className="area-identity">
              <span className="area-symbol"><FolderOpenIcon size={21} aria-hidden="true" /></span>
              <div><h3><a className="area-name-link" href={`/projects/${encodeURIComponent(r.id)}`}>{r.name}</a></h3><span className="field-hint">{r.code}</span></div>
            </div>
            <p><span className="area-mobile-label">{c.dates}: </span>{projectDate(r.startDate, locale)} – {projectDate(r.endDate, locale)}</p>
            <span className="workspace-badge">{c[r.state]}</span>
            <p><span className="area-mobile-label">{c.activities}: </span>{number(r.summary.work.length)}</p>
            <ArrowUpRightIcon className="area-row-arrow" size={19} aria-hidden="true" />
          </li>
        ))}
      </ul>
      {!filtered.length && <p className="workspace-empty">{c.empty}</p>}
    </AnimatedResults>
    <nav className="directory-pages" aria-label={t('portPage')}>
      <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
      <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
      <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
    </nav>
  </section>
}

export function ProjectFacts({ record: r }: { record: Pick<ProjectRecord, 'name' | 'code' | 'description' | 'startDate' | 'endDate'> }) {
  const { locale } = useLocale()
  const c = projectCopy[locale]
  return <dl className="review-facts">
    {(['name', 'code', 'startDate', 'endDate', 'description'] as const).map(k => (
      <div key={k} className={k === 'description' ? 'project-description' : undefined}>
        <dt>{c[k]}</dt>
        <dd>{k === 'startDate' || k === 'endDate' ? projectDate(r[k], locale) : r[k] || c.noDescription}</dd>
      </div>
    ))}
  </dl>
}

const auditLabel = { CREATE: 'auditCreate', UPDATE: 'auditUpdate', ACTIVATE: 'auditActivate', COMPLETE: 'auditComplete', CANCEL: 'auditCancel', RESTORE: 'auditRestore' } as const

function Details({ data }: { data: ProjectDetail }) {
  const { locale } = useLocale()
  const c = projectCopy[locale]
  const r = data.record
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  return <>
    <section className="application-card">
      <DirectoryToolbar href={canEditProject(data.identity, r.id) ? `/projects/${encodeURIComponent(r.id)}/edit` : undefined} label={c.editProject}>
        <div className="project-heading"><h2>{r.name}</h2><span className="workspace-badge">{c[r.state]}</span></div>
      </DirectoryToolbar>
      <ProjectFacts record={r} />
      <div className="project-metrics">
        {[[c.activities, number(r.summary.work.length)], [c.people, number(data.people.length)], [c.available, projectMoney(r.summary.availableMinor, locale)]].map(([label, value]) => (
          <div key={label}><span>{label}</span><strong>{value}</strong></div>
        ))}
      </div>
    </section>
    <section className="application-card project-sections">
      <Accordion id="project-activities" label={c.activities} initialOpen scrollable>
        <ul className="project-records">
          {r.summary.work.map(w => (
            <li key={w.id}><h3>{w.title}</h3><span className="workspace-badge">{c[w.state]}</span><p>{projectDate(w.dueAt, locale)}</p><p>{c.people}: {number(w.volunteerIds.length)}</p></li>
          ))}
        </ul>
        {!r.summary.work.length && <p>{c.none}</p>}
      </Accordion>
      <Accordion id="project-people" label={c.people} scrollable>
        <ul className="project-records">
          {data.people.map(p => (
            <li key={p.id}><h3>{p.name}</h3><p>{p.workIds.map(wid => r.summary.work.find(w => w.id === wid)!.title).join(' · ')}</p></li>
          ))}
        </ul>
        {!data.people.length && <p>{c.none}</p>}
      </Accordion>
      <Accordion id="project-evidence" label={c.evidence} scrollable>
        <p className="field-hint">{c.evidenceNote}</p>
        <ul className="project-records">
          {data.evidence.map(e => (
            <li key={e.id}>
              <h3>{data.people.find(p => p.id === e.volunteerId)?.name}</h3>
              <p>{r.summary.work.find(w => w.id === e.workId)?.title} · {projectDate(e.date, locale)}</p>
              <p>{c[e.attendance]} · {c[e.verification]}</p>
              <p>{e.available ? c.availableEvidence : c.missingEvidence}</p>
            </li>
          ))}
        </ul>
        {!data.evidence.length && <p>{c.none}</p>}
      </Accordion>
      <Accordion id="project-budgets" label={c.budget} scrollable>
        <p className="field-hint">{c.moneyNote}</p>
        <ul className="project-records">
          {data.budgets.map(b => <li key={b.id}><h3>{b.title}</h3><p>{c.available}: <strong>{projectMoney(b.availableMinor, locale)}</strong></p></li>)}
        </ul>
        {!data.budgets.length && <p>{c.none}</p>}
      </Accordion>
      <Accordion id="project-allowances" label={c.allowances} scrollable>
        <ul className="project-records">
          {r.summary.allowances.map(a => <li key={a.id}><h3>{a.id}</h3><span className="workspace-badge">{c[a.state]}</span><p>{projectMoney(a.amountMinor, locale)} · {projectDate(a.updatedAt, locale)}</p></li>)}
        </ul>
        {!r.summary.allowances.length && <p>{c.none}</p>}
      </Accordion>
      <Accordion id="project-history" label={c.history} scrollable>
        <ol className="review-history">
          {[...r.history].reverse().map(h => (
            <li key={h.id}>
              <h3>{c[auditLabel[h.action ?? 'CREATE']]}</h3>
              <p>{h.actor} · <time dateTime={h.at}>{projectDate(h.at, locale)}</time></p>
              <p>{h.reason}</p>
              {h.before && h.after && (
                <Accordion id={`project-audit-${h.id}`} label={c.changes}>
                  <h4>{c.before}</h4>
                  <p><strong>{c.status}:</strong> {c[h.before.state]}</p>
                  <ProjectFacts record={h.before} />
                  <h4>{c.after}</h4>
                  <p><strong>{c.status}:</strong> {c[h.after.state]}</p>
                  <ProjectFacts record={h.after} />
                </Accordion>
              )}
            </li>
          ))}
        </ol>
        {!r.history.length && <p>{c.none}</p>}
      </Accordion>
    </section>
  </>
}
