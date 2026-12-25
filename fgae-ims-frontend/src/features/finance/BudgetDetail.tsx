import { Accordion } from '../../components/Accordion'
import { useLocale } from '../../i18n/locale'
import { canReadProjectRecord } from '../../services/contracts/projects'
import type { BudgetDetail as BudgetDetailData, BudgetHistoryEntry } from '../../services/contracts/budgets'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { budgetCopy } from './copy'

export function BudgetDetail({ detail }: { detail: BudgetDetailData }) {
  const { locale } = useLocale()
  const c = budgetCopy[locale]
  const r = detail.record
  const canOpenProject = canReadProjectRecord(detail.identity, r.projectId)
  const history = [...detail.history].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  const labelFor = (action: BudgetHistoryEntry['action']) =>
    c[`action${action}` as keyof typeof c] as string

  return (
    <div className="membership-stack">
      <section className="application-card">
        <div className="directory-toolbar activity-detail-toolbar">
          <div className="directory-toolbar-heading">
            <div className="project-heading">
              <h2>{r.title}</h2>
              <span className="facility-status" data-state={r.status}><span aria-hidden="true" />{c[r.status]}</span>
            </div>
            <p className="field-hint">{r.code} · {c.yearCol} {r.fiscalYear}</p>
          </div>
          <div className="activity-detail-actions">
            {canOpenProject && (
              <a className="secondary action-link" href={`/projects/${encodeURIComponent(r.projectId)}`}>
                {c.openProject}
              </a>
            )}
            {detail.canWrite && (
              <a className="primary action-link" href={`/budgets/${encodeURIComponent(r.id)}/edit`}>
                {c.editButton}
              </a>
            )}
          </div>
        </div>

        <dl className="review-facts activity-metrics finance-metrics">
          <div><dt>{c.allocatedCol}</dt><dd>{membershipMoney(r.allocatedMinor, locale)}</dd></div>
          <div><dt>{c.committedCol}</dt><dd>{membershipMoney(r.committedMinor, locale)}</dd></div>
          <div><dt>{c.availableCol}</dt><dd className="finance-available">{membershipMoney(r.availableMinor, locale)}</dd></div>
          <div><dt>{c.statusCol}</dt><dd>{c[r.status]}</dd></div>
        </dl>

        <h3>{c.detailSummaryHeading}</h3>
        <dl className="review-facts">
          <div><dt>{c.codeLabel}</dt><dd>{r.code}</dd></div>
          <div><dt>{c.yearLabel}</dt><dd>{r.fiscalYear}</dd></div>
          <div><dt>{c.projectLabel}</dt><dd>{r.projectName}</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{r.branchName}</dd></div>
          <div><dt>{c.areaLabel}</dt><dd>{r.areaName}</dd></div>
          <div><dt>{c.currencyLabel}</dt><dd>{r.currency}</dd></div>
          <div><dt>{c.updatedLabel}</dt><dd><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></dd></div>
          {r.notes && <div className="project-description"><dt>{c.notesLabel}</dt><dd>{r.notes}</dd></div>}
        </dl>

        <p className="workspace-footnote">
          {detail.canWrite ? c.adminManageNote : c.readOnlyNote} {c.footnote}
        </p>
      </section>

      <section className="application-card project-sections">
        <Accordion
          id="budget-history"
          label={`${c.historyHeading} (${new Intl.NumberFormat(locale).format(history.length)})`}
          initialOpen
          scrollable
        >
          {history.length ? (
            <ul className="project-history-list review-history">
              {history.map(h => (
                <li key={h.id}>
                  <div className="project-history-head">
                    <div>
                      <strong>{labelFor(h.action)}</strong>
                      {' · '}
                      <span>{h.actorName}</span>
                    </div>
                    <time dateTime={h.at}>{projectDate(h.at, locale)}</time>
                  </div>
                  {h.reason && <p>{h.reason}</p>}
                  {(h.before || h.after) && (
                    <dl className="finance-diff-grid">
                      {h.before && (
                        <div>
                          <dt>{c.beforeLabel}</dt>
                          <dd>
                            {h.before.title} ({h.before.code}) · {membershipMoney(h.before.allocatedMinor, locale)} · {c[h.before.status]} · {h.before.fiscalYear}
                          </dd>
                        </div>
                      )}
                      {h.after && (
                        <div>
                          <dt>{c.afterLabel}</dt>
                          <dd>
                            {h.after.title} ({h.after.code}) · {membershipMoney(h.after.allocatedMinor, locale)} · {c[h.after.status]} · {h.after.fiscalYear}
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">{c.noHistory}</p>
          )}
        </Accordion>
      </section>
    </div>
  )
}
