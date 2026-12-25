import { Accordion } from '../../components/Accordion'
import { useLocale } from '../../i18n/locale'
import { projectDate } from '../projects/Projects'
import { canReadAreas } from '../../services/contracts/areas'
import { canReadPortfolio } from '../../services/contracts/portfolio'
import type { PersonnelDetail, PersonnelHistoryEntry } from '../../services/contracts/personnel'
import { personnelCopy } from './copy'

const auditActionKey = {
  UPDATE: 'auditUPDATE',
  TRANSFER: 'auditTRANSFER',
  END_EMPLOYMENT: 'auditEND_EMPLOYMENT',
  REACTIVATE: 'auditREACTIVATE',
} as const

export function PersonnelHistoryList({ history, ordered = false }: { history: PersonnelHistoryEntry[]; ordered?: boolean }) {
  const { locale } = useLocale()
  const c = personnelCopy[locale]
  if (!history.length) return <p className="field-hint">{c.noHistory}</p>
  const items = ordered ? [...history].reverse() : history

  return (
    <ul className="project-history-list review-history">
      {items.map(entry => (
        <li key={entry.id}>
          <div className="project-history-head">
            <div>
              <strong>{c[auditActionKey[entry.action]]}</strong>
              {' · '}
              <span>{entry.actor}</span>
            </div>
            <time dateTime={entry.at}>{projectDate(entry.at, locale)}</time>
          </div>
          <p>{entry.reason}</p>
          <details className="personnel-diff-details">
            <summary>{c.changesToggle}</summary>
            <div className="assignment-diff-grid">
              <div>
                <h4>{c.beforeLabel}</h4>
                <dl className="review-facts">
                  <div><dt>{c.nameLabel}</dt><dd>{entry.before.name}</dd></div>
                  <div><dt>{c.jobTitleLabel}</dt><dd>{entry.before.jobTitle || c.noneRecorded}</dd></div>
                  <div><dt>{c.employmentCol}</dt><dd>{c[entry.before.employment]}</dd></div>
                  <div><dt>{c.contactPhoneLabel}</dt><dd>{entry.before.contactPhone || c.noneRecorded}</dd></div>
                  <div><dt>{c.documentsLabel}</dt><dd>{new Intl.NumberFormat(locale).format(entry.before.documentCount)}</dd></div>
                </dl>
              </div>
              <div>
                <h4>{c.afterLabel}</h4>
                <dl className="review-facts">
                  <div><dt>{c.nameLabel}</dt><dd>{entry.after.name}</dd></div>
                  <div><dt>{c.jobTitleLabel}</dt><dd>{entry.after.jobTitle || c.noneRecorded}</dd></div>
                  <div><dt>{c.employmentCol}</dt><dd>{c[entry.after.employment]}</dd></div>
                  <div><dt>{c.contactPhoneLabel}</dt><dd>{entry.after.contactPhone || c.noneRecorded}</dd></div>
                  <div><dt>{c.documentsLabel}</dt><dd>{new Intl.NumberFormat(locale).format(entry.after.documentCount)}</dd></div>
                </dl>
              </div>
            </div>
          </details>
        </li>
      ))}
    </ul>
  )
}

export function PersonnelDetails({ detail }: { detail: PersonnelDetail }) {
  const { locale } = useLocale()
  const c = personnelCopy[locale]
  const r = detail.record
  const canUsers = canReadPortfolio(detail.identity, 'users')
  const isOwnAccount = r.linkedUserId === detail.identity.id
  const canOrg = canReadAreas(detail.identity)

  return <>
    <section className="application-card">
      <div className="directory-toolbar activity-detail-toolbar">
        <div className="directory-toolbar-heading">
          <div className="project-heading">
            <h2>{r.name}</h2>
            <span className="facility-status" data-state={r.employment}><span aria-hidden="true" />{c[r.employment]}</span>
            {r.needsContact && <span className="activity-followup-pill">{c.needsContactBadge}</span>}
            {r.needsJob && <span className="activity-followup-pill">{c.needsJobBadge}</span>}
          </div>
          <p className="field-hint">{r.jobTitle || c.missingJob} · {r.branchName}</p>
        </div>
        {r.canEdit && (
          <div className="activity-detail-actions">
            <a className="primary action-link directory-create" href={`/personnel/${encodeURIComponent(r.id)}/edit`}>
              {c.editAction}
            </a>
          </div>
        )}
      </div>

      <h3>{c.hrSectionTitle}</h3>
      <dl className="review-facts">
        <div><dt>{c.nameLabel}</dt><dd>{r.name}</dd></div>
        <div><dt>{c.jobTitleLabel}</dt><dd>{r.jobTitle || c.missingJob}</dd></div>
        <div><dt>{c.departmentLabel}</dt><dd>{r.department || c.noneRecorded}</dd></div>
        <div>
          <dt>{c.branchLabel}</dt>
          <dd>
            {canOrg ? (
              <>
                <a className="text-link" href={`/areas/${encodeURIComponent(r.areaId)}`}>{r.areaName}</a>
                {' · '}
                <a className="text-link" href={`/branches/${encodeURIComponent(r.branchId)}`}>{r.branchName}</a>
              </>
            ) : `${r.areaName} · ${r.branchName}`}
          </dd>
        </div>
        <div><dt>{c.contactPhoneLabel}</dt><dd>{r.contactPhone || c.noneRecorded}</dd></div>
        <div><dt>{c.emergencyContactLabel}</dt><dd>{r.emergencyContact || c.noneRecorded}</dd></div>
        <div><dt>{c.employmentCol}</dt><dd>{c[r.employment]}</dd></div>
        <div><dt>{c.updatedLabel}</dt><dd><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></dd></div>
        {r.notes && <div className="project-description"><dt>{c.notesLabel}</dt><dd>{r.notes}</dd></div>}
      </dl>

      <div className="personnel-ownership-card">
        <h3>{c.accountSectionTitle}</h3>
        <p className="field-hint">{c.accountOwnershipNote}</p>
        <dl className="review-facts">
          <div><dt>{c.accountStatusLabel}</dt><dd>{c[`account${r.account}` as const]}</dd></div>
          <div><dt>{c.loginEmailLabel}</dt><dd>{r.loginEmail ?? c.noAccountLinked}</dd></div>
        </dl>
        {r.linkedUserId && (canUsers || isOwnAccount) && (
          <div className="activity-detail-actions">
            {canUsers && (
              <a className="secondary action-link" href={`/users/${encodeURIComponent(r.linkedUserId)}`}>
                {c.openUserAccount}
              </a>
            )}
            {isOwnAccount && (
              <a className="secondary action-link" href="/account">
                {c.openMyAccount}
              </a>
            )}
          </div>
        )}
      </div>
    </section>

    <section className="application-card project-sections">
      <Accordion id="personnel-documents" label={`${c.documentsLabel} (${new Intl.NumberFormat(locale).format(r.documents.length)})`} initialOpen scrollable>
        {r.documents.length ? (
          <ul className="project-records personnel-docs-list">
            {r.documents.map(doc => (
              <li key={doc.id}>
                <strong>{doc.label}</strong>
                <time dateTime={doc.uploadedAt}>{projectDate(doc.uploadedAt, locale)}</time>
              </li>
            ))}
          </ul>
        ) : <p className="field-hint">{c.noDocuments}</p>}
      </Accordion>

      <Accordion id="personnel-history" label={c.historyHeading} scrollable>
        <PersonnelHistoryList history={r.history} ordered />
      </Accordion>
    </section>
  </>
}
