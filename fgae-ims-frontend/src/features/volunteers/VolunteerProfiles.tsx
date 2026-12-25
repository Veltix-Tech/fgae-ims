import { Fragment, useCallback, useState, type CSSProperties } from 'react'
import { volunteerExtrasService } from '@volunteer-extras-adapter'
import { ArrowClockwiseIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { formatDisplayDate } from '../../lib/formatters'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canReadVolunteerProfilesOrRequests,
  type VolunteerProfilesSnapshot,
} from '../../services/contracts/volunteer-extras'
import { volunteerExtrasCopy } from './extrasCopy'

export function VolunteerProfiles() {
  const { locale, t } = useLocale()
  const c = volunteerExtrasCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const [search, setSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [unassignedOnly, setUnassignedOnly] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const loader = useCallback(
    (signal: AbortSignal) =>
      volunteerExtrasService.loadProfiles({ search, departmentId, projectId, unassignedOnly }, signal),
    [search, departmentId, projectId, unassignedOnly],
  )
  const { data, busy, error, load } = useOrganizationSession<VolunteerProfilesSnapshot>(
    loader,
    canReadVolunteerProfilesOrRequests,
  )

  const unassignedCount = data?.profiles.filter(p => p.activeAssignmentCount === 0).length ?? 0
  const totalActiveDeployments = data?.profiles.reduce((s, p) => s + p.activeAssignmentCount, 0) ?? 0

  const tableLabels = {
    '--label-2': `"${c.departmentCol}"`,
    '--label-3': `"${c.projectCol}"`,
    '--label-4': `"${c.skillsCol}"`,
    '--label-5': `"${c.deploymentCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="vol-profiles-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.profilesEyebrow}</p>
          <h1 id="vol-profiles-heading">{c.profilesTitle}</h1>
          <p className="form-subtitle">{c.profilesIntro}</p>
        </div>
      </div>

      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{t(error)}</p>
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && (
        <div className="membership-stack">
          <section className="application-card area-directory">
            <div className="task-summary-toolbar">
              <h2>{c.profilesTitle}</h2>
              <Button id="vol-profiles-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>

            <div className="finance-shortcuts" role="group" aria-label={c.profilesTitle}>
              <Button
                className={unassignedOnly ? 'secondary finance-shortcut-link' : 'primary finance-shortcut-link'}
                aria-pressed={!unassignedOnly}
                onClick={() => setUnassignedOnly(false)}
              >
                {c.allTab}
              </Button>
              <Button
                className={unassignedOnly ? 'primary finance-shortcut-link' : 'secondary finance-shortcut-link'}
                aria-pressed={unassignedOnly}
                onClick={() => setUnassignedOnly(true)}
              >
                {c.unassignedTab}
              </Button>
            </div>

            <div className="facility-tools" style={{ marginTop: 0, marginBottom: '16px' }}>
              <div className="facility-search">
                <MagnifyingGlassIcon size={18} aria-hidden="true" />
                <label className="sr-only" htmlFor="vol-prof-search">{c.searchLabel}</label>
                <input
                  id="vol-prof-search"
                  type="search"
                  placeholder={c.searchPlaceholder}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="finance-form-grid" style={{ marginBottom: '18px' }}>
              <AccordionSelect
                id="vol-prof-dept"
                label={c.departmentFilter}
                value={departmentId}
                options={[{ value: '', label: c.allDepartments }, ...data.departments.map(d => ({ value: d.id, label: d.name }))]}
                onChange={v => setDepartmentId(v)}
              />
              <AccordionSelect
                id="vol-prof-project"
                label={c.projectFilter}
                value={projectId}
                options={[{ value: '', label: c.allProjects }, ...data.projects.map(p => ({ value: p.id, label: p.name }))]}
                onChange={v => setProjectId(v)}
              />
            </div>

            <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics supervised-task-metrics">
              <div><dt>{c.totalProfiles}</dt><dd>{number(data.profiles.length)}</dd></div>
              <div><dt>{c.unassignedMetric}</dt><dd>{number(unassignedCount)}</dd></div>
              <div><dt>{c.activeDeployments}</dt><dd className="finance-available">{number(totalActiveDeployments)}</dd></div>
            </dl>

            {data.profiles.length ? (
              <div tabIndex={0} role="region" aria-labelledby="vol-prof-caption" className="table-wrapper finance-table-wrap">
                <table className="finance-table task-table finance-queue-table" style={tableLabels}>
                  <caption id="vol-prof-caption">{c.tableCaptionProfiles}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.volunteerCol}</th>
                      <th scope="col">{c.departmentCol}</th>
                      <th scope="col">{c.projectCol}</th>
                      <th scope="col">{c.skillsCol}</th>
                      <th scope="col">{c.deploymentCol}</th>
                      <th scope="col" className="task-actions-col">{c.actionsCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.profiles.map(p => (
                      <Fragment key={p.id}>
                        <tr>
                          <th scope="row">
                            <span>{p.fullName}</span>
                            <span className="field-hint finance-cell-sub">{p.email}</span>
                          </th>
                          <td>{p.departmentName}</td>
                          <td>{p.preferredProjectName ?? '—'}</td>
                          <td>{p.skills.length ? p.skills.join(', ') : c.noSkills}</td>
                          <td className="task-status-cell">
                            <span className="facility-status" data-state={p.activeAssignmentCount > 0 ? 'APPROVED' : 'PENDING'}>
                              <span aria-hidden="true" />
                              {p.activeAssignmentCount > 0 ? c.assignedBadge : c.unassignedBadge}
                            </span>
                          </td>
                          <td className="task-actions-col">
                            <div className="finance-row-actions">
                              <Button
                                className="secondary finance-row-btn"
                                aria-expanded={expandedId === p.id}
                                onClick={() => setExpandedId(prev => (prev === p.id ? null : p.id))}
                              >
                                {expandedId === p.id ? c.hideDetailsButton : c.detailsButton}
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {expandedId === p.id && (
                          <tr>
                            <td colSpan={6} style={{ background: 'var(--canvas)' }}>
                              <dl className="supervised-task-meta" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginBottom: '12px' }}>
                                <div><dt>{c.contactCol}</dt><dd>{p.phone}</dd></div>
                                <div><dt>{c.departmentCol}</dt><dd>{p.departmentName}</dd></div>
                                <div><dt>{c.skillsCol}</dt><dd>{p.skills.length ? p.skills.join(', ') : c.noSkills}</dd></div>
                              </dl>
                              <h3 style={{ margin: '0 0 8px', fontSize: '13px', color: 'var(--muted)' }}>{c.deploymentsHeading}</h3>
                              {p.assignments.length ? (
                                <dl className="supervised-task-meta" style={{ gridTemplateColumns: '1fr' }}>
                                  {p.assignments.map(a => (
                                    <div key={a.id}>
                                      <dt>{a.projectName} · {a.branchName}</dt>
                                      <dd>
                                        <time dateTime={a.startDate}>{formatDisplayDate(a.startDate, locale, false)}</time>
                                        {a.endDate ? <> – <time dateTime={a.endDate}>{formatDisplayDate(a.endDate, locale, false)}</time></> : ''}
                                      </dd>
                                    </div>
                                  ))}
                                </dl>
                              ) : (
                                <p className="field-hint" style={{ margin: 0 }}>{c.noDeployments}</p>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="workspace-empty">{c.emptyProfiles}</p>
            )}
            <p className="workspace-footnote">{c.profilesFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}
