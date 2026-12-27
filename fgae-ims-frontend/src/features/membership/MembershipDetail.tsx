import { Accordion } from '../../components/Accordion'
import { useLocale } from '../../i18n/locale'
import { projectDate } from '../projects/Projects'
import type { MembershipSnapshot } from '../../services/contracts/membership'
import { membershipCopy } from './copy'
import { membershipMoney } from './Membership'

export function MembershipDetail({ snapshot }: { snapshot: MembershipSnapshot }) {
  const { locale } = useLocale()
  const c = membershipCopy[locale]
  const r = snapshot.record
  const editHref = `/membership/applications/${encodeURIComponent(r.id)}/edit`
  const overviewHref = r.ownerId !== snapshot.identity.id
    ? `/membership?owner=${encodeURIComponent(r.ownerId)}`
    : '/membership'

  return (
    <div className="membership-stack">
      {snapshot.config.provisional && (
        <div className="membership-notice" role="note">
          <h2>{c.provisionalTitle}</h2>
          <p>{c.provisionalBody}</p>
        </div>
      )}

      {r.isVolunteer && (
        <div className="membership-notice membership-notice-info" role="note">
          <h2>{c.volunteerRetainedTitle}</h2>
          <p>{c.volunteerRetainedBody}</p>
        </div>
      )}

      <section className="application-card">
        <div className="directory-toolbar activity-detail-toolbar">
          <div className="directory-toolbar-heading">
            <div className="project-heading">
              <h2>{r.ownerName}</h2>
              <span className="facility-status" data-state={r.status}><span aria-hidden="true" />{c[r.status]}</span>
              <span className="membership-review-pill" data-review={r.review ?? 'NONE'}>
                {r.review ? c[`review${r.review}` as const] : c.noApplicationYet}
              </span>
            </div>
            <p className="field-hint">{c.referenceLabel}: {r.id}</p>
          </div>
          <div className="activity-detail-actions">
            {r.canCorrect && (
              <a className="primary action-link directory-create" href={editHref}>
                {c.correctButton}
              </a>
            )}
            <a className="secondary action-link personnel-row-btn" href={overviewHref}>
              {c.backMembership}
            </a>
          </div>
        </div>

        {r.review === 'RETURNED' && (
          <div className="membership-banner" data-tone="warn" role="status">
            <h3>{c.returnedBannerTitle}</h3>
            <p>{c.returnedBannerNoteLive}</p>
            {r.latestReviewerNote && <p className="membership-reviewer-quote">{r.latestReviewerNote}</p>}
          </div>
        )}
        {r.review === 'REJECTED' && (
          <div className="membership-banner" data-tone="error" role="status">
            <h3>{c.rejectedBannerTitle}</h3>
            <p>{c.rejectedBannerNote}</p>
            {r.latestReviewerNote && <p className="membership-reviewer-quote">{r.latestReviewerNote}</p>}
          </div>
        )}
        {r.review === 'PENDING' && r.status === 'APPLIED' && (
          <div className="membership-banner" data-tone="warn" role="status">
            <h3>{c.pendingBannerTitle}</h3>
            <p>{c.pendingBannerNote}</p>
          </div>
        )}
        {r.status === 'ACTIVE_MEMBER' && (
          <div className="membership-banner" data-tone="ok" role="status">
            <h3>{c.activeBannerTitle}</h3>
            <p>{c.activeBannerNote}</p>
          </div>
        )}

        <dl className="review-facts">
          <div><dt>{c.membershipStatusLabel}</dt><dd>{c[r.status]}</dd></div>
          <div><dt>{c.reviewStatusLabel}</dt><dd>{r.review ? c[`review${r.review}` as const] : c.noApplicationYet}</dd></div>
          <div><dt>{c.categoryLabel}</dt><dd>{r.category ?? c.notConfigured}</dd></div>
          <div><dt>{c.duesLabel}</dt><dd>{r.duesMinor === null ? c.notConfigured : membershipMoney(r.duesMinor, locale)}</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{r.branchName ?? c.noneRecorded}</dd></div>
          <div><dt>{c.contactPhoneLabel}</dt><dd>{r.contactPhone || c.noneRecorded}</dd></div>
          <div><dt>{c.expiryLabel}</dt><dd>{r.expiresAt ? <time dateTime={r.expiresAt}>{projectDate(r.expiresAt, locale)}</time> : c.noExpiryConfigured}</dd></div>
          <div><dt>{c.updatedLabel}</dt><dd><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></dd></div>
          {r.statement && <div className="project-description"><dt>{c.statementLabel}</dt><dd>{r.statement}</dd></div>}
        </dl>
      </section>

      <section className="application-card project-sections">
        <Accordion id="membership-detail-documents" label={`${c.documentsHeading} (${new Intl.NumberFormat(locale).format(r.documents.length)})`} initialOpen scrollable>
          {r.documents.length ? (
            <ul className="project-records membership-docs-list">
              {r.documents.map(doc => (
                <li key={doc.id}>
                  <strong>{doc.label}</strong>
                  <time dateTime={doc.uploadedAt}>{projectDate(doc.uploadedAt, locale)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">{c.noDocuments}</p>
          )}
        </Accordion>

        <Accordion id="membership-detail-history" label={`${c.historyHeading} (${new Intl.NumberFormat(locale).format(r.history.length)})`} initialOpen scrollable>
          {r.history.length ? (
            <ul className="project-history-list review-history">
              {[...r.history]
                .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
                .map(h => (
                  <li key={h.id}>
                    <div className="project-history-head">
                      <div>
                        <strong>{c[`review${h.status}` as const]}</strong>
                        {' · '}
                        <span>{h.kind === 'RENEWAL' ? c.kindRenewal : c.kindApplication}</span>
                        {' · '}
                        <span>{h.actorName}</span>
                        {h.category && <span className="field-hint"> · {h.category}</span>}
                      </div>
                      <time dateTime={h.at}>{projectDate(h.at, locale)}</time>
                    </div>
                    {h.note && <p>{h.note}</p>}
                    {h.assistedBy && (
                      <p className="field-hint">
                        {c.assistedByLabel}: {h.assistedBy}
                        {h.assistanceReason ? ` · ${h.assistanceReason}` : ''}
                      </p>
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
