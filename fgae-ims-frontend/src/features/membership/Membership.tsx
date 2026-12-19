import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { membershipService } from '@membership-adapter'
import { ArrowClockwiseIcon } from '@phosphor-icons/react'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import {
  canAssistMembership,
  canReadOwnMembership,
  type MembershipSnapshot,
} from '../../services/contracts/membership'
import { MembershipApply } from './MembershipApply'
import { membershipCopy } from './copy'

export function membershipMoney(amountMinor: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'ETB' }).format(amountMinor / 100)
}

export function Membership({ mode = 'overview' }: { mode?: 'overview' | 'apply' }) {
  const { locale, t } = useLocale()
  const c = membershipCopy[locale]
  const applying = mode === 'apply'
  const [ownerId, setOwnerId] = useState<string>(() => new URLSearchParams(location.search).get('owner')?.trim() ?? '')

  const loader = useCallback((signal: AbortSignal) => {
    return membershipService.load(ownerId || undefined, signal)
  }, [ownerId])

  const { data, busy, error, load } = useOrganizationSession<MembershipSnapshot>(loader, canReadOwnMembership)

  useEffect(() => {
    const url = new URL(location.href)
    if (ownerId) url.searchParams.set('owner', ownerId)
    else url.searchParams.delete('owner')
    history.replaceState(null, '', url)
  }, [ownerId])

  const isAdmin = data ? canAssistMembership(data.identity) : false
  const subtitle = applying ? c.applyIntro : isAdmin ? c.introAdmin : c.introSelf

  return (
    <section className="workspace-page areas-page review-page membership-page motion-enter" aria-labelledby="membership-heading">
      {applying && (
        <a className="text-link" href={ownerId ? `/membership?owner=${encodeURIComponent(ownerId)}` : '/membership'}>
          {c.backMembership}
        </a>
      )}
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.title}</p>
          <h1 id="membership-heading">{applying ? c.applyTitle : c.title}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>

      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? <SessionNotice /> : error && (
        <div className="feedback error" role="alert">
          <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
          {applying && (error === 'orgNotFound' || error === 'mgrDeniedNote') && (
            <a className="secondary action-link" href="/membership">{c.backMembership}</a>
          )}
          <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
        </div>
      )}

      {!error && data && (
        applying
          ? (
            <MembershipApply
              key={`${data.targetOwnerId}:${data.record.version}:${data.config.version}`}
              snapshot={data}
              onSelectOwner={setOwnerId}
              reload={load}
            />
          )
          : (
            <MembershipOverview
              snapshot={data}
              onSelectOwner={setOwnerId}
              reload={load}
            />
          )
      )}
    </section>
  )
}

function MembershipOverview({
  snapshot,
  onSelectOwner,
  reload,
}: {
  snapshot: MembershipSnapshot
  onSelectOwner: (id: string) => void
  reload: () => Promise<void>
}) {
  const { locale } = useLocale()
  const c = membershipCopy[locale]
  const r = snapshot.record
  const isAdmin = canAssistMembership(snapshot.identity)
  const applyHref = r.ownerId !== snapshot.identity.id
    ? `/membership/apply?owner=${encodeURIComponent(r.ownerId)}`
    : '/membership/apply'

  const tableLabels = {
    '--label-2': `"${c.paymentStateCol}"`,
    '--label-3': `"${c.dateCol}"`,
  } as CSSProperties

  return (
    <div className="membership-stack">
      {isAdmin && snapshot.eligibleOwners.length > 1 && (
        <section className="application-card membership-assist-bar" aria-label={c.ownerSelectLabel}>
          <AccordionSelect
            id="membership-owner-select"
            label={c.ownerSelectLabel}
            value={snapshot.targetOwnerId}
            options={snapshot.eligibleOwners.map(o => ({
              value: o.id,
              label: `${o.name} · ${c[o.status]} (${o.email})`,
            }))}
            onChange={id => onSelectOwner(id === snapshot.identity.id ? '' : id)}
          />
          <p className="field-hint">{c.ownerSelectHelp}</p>
        </section>
      )}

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
            <p className="field-hint">{r.ownerEmail}</p>
          </div>
          <div className="activity-detail-actions">
            {r.canApply && (
              <a className="primary action-link directory-create" href={applyHref}>
                {c.applyButton}
              </a>
            )}
            <Button className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
              <ArrowClockwiseIcon size={19} aria-hidden="true" />
            </Button>
          </div>
        </div>

        {r.status === 'ACTIVE_MEMBER' && (
          <div className="membership-banner" data-tone="ok" role="status">
            <h3>{c.activeBannerTitle}</h3>
            <p>{c.activeBannerNote}</p>
          </div>
        )}
        {r.review === 'PENDING' && r.status === 'APPLIED' && (
          <div className="membership-banner" data-tone="warn" role="status">
            <h3>{c.pendingBannerTitle}</h3>
            <p>{c.pendingBannerNote}</p>
          </div>
        )}
        {r.review === 'RETURNED' && (
          <div className="membership-banner" data-tone="warn" role="status">
            <h3>{c.returnedBannerTitle}</h3>
            <p>{c.returnedBannerNote}</p>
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

        <dl className="review-facts">
          <div><dt>{c.membershipStatusLabel}</dt><dd>{c[r.status]}</dd></div>
          <div><dt>{c.reviewStatusLabel}</dt><dd>{r.review ? c[`review${r.review}` as const] : c.noApplicationYet}</dd></div>
          <div><dt>{c.categoryLabel}</dt><dd>{r.category ?? c.notConfigured}</dd></div>
          <div><dt>{c.duesLabel}</dt><dd>{r.duesMinor === null ? c.notConfigured : membershipMoney(r.duesMinor, locale)}</dd></div>
          <div><dt>{c.branchLabel}</dt><dd>{r.branchName ?? c.noneRecorded}</dd></div>
          <div><dt>{c.expiryLabel}</dt><dd>{r.expiresAt ? <time dateTime={r.expiresAt}>{projectDate(r.expiresAt, locale)}</time> : c.noExpiryConfigured}</dd></div>
          <div><dt>{c.renewalLabel}</dt><dd>{r.renewalEligible ? c.renewalYes : c.renewalNo}</dd></div>
          <div><dt>{c.updatedLabel}</dt><dd><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></dd></div>
          {r.statement && <div className="project-description"><dt>{c.statementLabel}</dt><dd>{r.statement}</dd></div>}
        </dl>
      </section>

      <section className="application-card" aria-labelledby="membership-payments-heading">
        <h2 id="membership-payments-heading">{c.paymentsHeading}</h2>
        <p className="step-intro">{c.paymentsNote}</p>
        {r.payments.length ? (
          <div tabIndex={0} role="region" aria-labelledby="membership-payments-caption" className="table-wrapper membership-table-wrap">
            <table className="membership-table" style={tableLabels}>
              <caption id="membership-payments-caption">{c.paymentsCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{c.amountCol}</th>
                  <th scope="col">{c.paymentStateCol}</th>
                  <th scope="col">{c.dateCol}</th>
                </tr>
              </thead>
              <tbody>
                {[...r.payments]
                  .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
                  .map(p => (
                    <tr key={p.id}>
                      <th scope="row" className="personnel-org-num">{membershipMoney(p.amountMinor, locale)}</th>
                      <td>
                        <span className="membership-payment-pill" data-state={p.state}>{c[`pay${p.state}` as const]}</span>
                      </td>
                      <td><time dateTime={p.at}>{projectDate(p.at, locale)}</time></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="field-hint">{c.noPayments}</p>
        )}
        <p className="workspace-footnote">{c.footnote}</p>
      </section>

      <section className="application-card project-sections">
        <Accordion id="membership-history" label={`${c.historyHeading} (${new Intl.NumberFormat(locale).format(r.history.length)})`} initialOpen scrollable>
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

        <Accordion id="membership-documents" label={`${c.documentsHeading} (${new Intl.NumberFormat(locale).format(r.documents.length)})`} scrollable>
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
      </section>
    </div>
  )
}
