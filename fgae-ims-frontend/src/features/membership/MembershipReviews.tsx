import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { membershipReviewService } from '@membership-reviews-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { canCreateArea } from '../../services/contracts/areas'
import {
  membershipReviewStatuses,
  membershipStatuses,
} from '../../services/contracts/membership'
import {
  canReadMembershipReviews,
  membershipDecisionBlocked,
  membershipReviewActions,
  validateMembershipDecision,
  type MembershipReviewAction,
  type MembershipReviewDetail,
  type MembershipReviewItem,
  type MembershipReviewSnapshot,
} from '../../services/contracts/membership-reviews'
import { membershipCopy } from './copy'
import { membershipMoney } from './Membership'
import { membershipReviewCopy } from '../finance/copy'

export function MembershipReviews({ id, mode = 'list' }: { id?: string; mode?: 'list' | 'detail' }) {
  const { locale, t } = useLocale()
  const c = membershipReviewCopy[locale]
  const viewingDetail = mode === 'detail' && !!id

  const loader = useCallback((signal: AbortSignal) => {
    if (viewingDetail && id) return membershipReviewService.detail(id, signal)
    return membershipReviewService.load(signal)
  }, [id, viewingDetail])

  const { data, busy, error, load } = useOrganizationSession<MembershipReviewSnapshot | MembershipReviewDetail>(
    loader,
    canReadMembershipReviews,
  )

  const subtitle = viewingDetail
    ? c.detailIntro
    : data && canCreateArea(data.identity)
      ? c.introGlobal
      : c.introScoped

  return (
    <section className="workspace-page areas-page review-page membership-page motion-enter" aria-labelledby="memreview-heading">
      {viewingDetail && <a className="text-link" href="/membership-reviews">{c.backQueue}</a>}
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.title}</p>
          <h1 id="memreview-heading">{viewingDetail ? c.detailTitle : c.title}</h1>
          <p className="form-subtitle">{subtitle}</p>
        </div>
      </div>

      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
      {error === 'homeSignInNote' ? <SessionNotice /> : error && (
        <div className="feedback error" role="alert">
          <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
          {viewingDetail && (error === 'orgNotFound' || error === 'mgrDeniedNote') && (
            <a className="secondary action-link" href="/membership-reviews">{c.backQueue}</a>
          )}
          <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
        </div>
      )}

      {!error && data && (
        viewingDetail
          ? <ReviewDetail key={`${(data as MembershipReviewDetail).record.id}:${(data as MembershipReviewDetail).record.version}`} detail={data as MembershipReviewDetail} reload={load} />
          : <ReviewQueue data={data as MembershipReviewSnapshot} reload={load} />
      )}
    </section>
  )
}

function ReviewQueue({ data, reload }: { data: MembershipReviewSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = membershipReviewCopy[locale]
  const m = membershipCopy[locale]
  const params = new URLSearchParams(location.search)

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => params.get('q')?.slice(0, 120) ?? '')
  const [review, setReview] = useState(() => membershipReviewStatuses.some(s => s === params.get('review')) ? params.get('review')! : '')
  const [membership, setMembership] = useState(() => membershipStatuses.some(s => s === params.get('membership')) ? params.get('membership')! : '')
  const [branch, setBranch] = useState(() => params.get('branch') ?? '')
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(params.get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const filterCount = Number(!!review) + Number(!!membership) + Number(!!branch)
  const clear = () => {
    setQ('')
    setReview('')
    setMembership('')
    setBranch('')
    setPage(1)
  }

  const filtered = data.records.filter(r => {
    if (review && r.review !== review) return false
    if (membership && r.status !== membership) return false
    if (branch && r.branchId !== branch) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.ownerName} ${r.ownerEmail} ${r.category ?? ''} ${r.branchName ?? ''} ${r.id}`.toLocaleLowerCase().includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'review', 'membership', 'branch', 'page']) url.searchParams.delete(k)
    for (const [k, v] of [
      ['q', q],
      ['review', review],
      ['membership', membership],
      ['branch', branch],
      ['page', current > 1 ? String(current) : ''],
    ]) if (v) url.searchParams.set(k!, v)
    history.replaceState(null, '', url)
  }, [q, review, membership, branch, current])

  const tableLabels = {
    '--label-2': `"${c.categoryBranchCol}"`,
    '--label-3': `"${c.membershipCol}"`,
    '--label-4': `"${c.reviewCol}"`,
    '--label-5': `"${c.updatedCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="application-card area-directory">
      <div className="directory-toolbar">
        <h2>{c.title}</h2>
      </div>

      <dl className="review-facts activity-metrics">
        <div><dt>{c.totalMetric}</dt><dd>{number(data.records.length)}</dd></div>
        <div><dt>{c.pendingMetric}</dt><dd>{number(data.records.filter(r => r.review === 'PENDING').length)}</dd></div>
        <div><dt>{c.returnedMetric}</dt><dd>{number(data.records.filter(r => r.review === 'RETURNED').length)}</dd></div>
        <div><dt>{c.approvedMetric}</dt><dd>{number(data.records.filter(r => r.review === 'APPROVED').length)}</dd></div>
      </dl>

      <search className="facility-tools">
        <div className="facility-search">
          <MagnifyingGlassIcon size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="memreview-search">{c.search}</label>
          <input
            id="memreview-search"
            type="search"
            maxLength={120}
            placeholder={c.search}
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
          />
        </div>
        <Button id="memreview-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="memreview-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontalIcon size={18} aria-hidden="true" />
          {c.filters}
          {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
          <CaretDownIcon size={16} aria-hidden="true" />
        </Button>
        <Button id="memreview-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
          <ArrowClockwiseIcon size={19} aria-hidden="true" />
        </Button>
      </search>

      <div id="memreview-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
        <div className="accordion-content">
          <div className="facility-filter-fields">
            <AccordionSelect
              id="memreview-review-filter"
              label={c.reviewFilter}
              value={review}
              options={[{ value: '', label: c.allReviews }, ...membershipReviewStatuses.map(s => ({ value: s, label: m[`review${s}` as const] }))]}
              onChange={v => { setReview(v); setPage(1) }}
            />
            <AccordionSelect
              id="memreview-membership-filter"
              label={c.membershipFilter}
              value={membership}
              options={[{ value: '', label: c.allMemberships }, ...membershipStatuses.map(s => ({ value: s, label: m[s] }))]}
              onChange={v => { setMembership(v); setPage(1) }}
            />
            {data.branches.length > 1 && (
              <AccordionSelect
                id="memreview-branch-filter"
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
          {review && (
            <Button className="facility-filter-chip" onClick={() => { setReview(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.reviewFilter}`}>
              <span>{m[`review${review}` as keyof typeof m]}</span><XIcon size={14} aria-hidden="true" />
            </Button>
          )}
          {membership && (
            <Button className="facility-filter-chip" onClick={() => { setMembership(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.membershipFilter}`}>
              <span>{m[membership as keyof typeof m]}</span><XIcon size={14} aria-hidden="true" />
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

      <AnimatedResults changeKey={JSON.stringify([q, review, membership, branch, current])}>
        {filtered.length ? (
          <div tabIndex={0} role="region" aria-labelledby="memreview-table-caption" className="table-wrapper finance-table-wrap">
            <table className="finance-table memreview-table" style={tableLabels}>
              <caption id="memreview-table-caption">{c.tableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{c.applicantCol}</th>
                  <th scope="col">{c.categoryBranchCol}</th>
                  <th scope="col">{c.membershipCol}</th>
                  <th scope="col">{c.reviewCol}</th>
                  <th scope="col">{c.updatedCol}</th>
                  <th scope="col">{c.actionsCol}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice((current - 1) * 8, current * 8).map(r => (
                  <tr key={r.id}>
                    <th scope="row">
                      <a className="activity-title-link" href={`/membership-reviews/${encodeURIComponent(r.id)}`}>
                        {r.ownerName}
                      </a>
                      <span className="field-hint finance-cell-sub">{r.ownerEmail}</span>
                    </th>
                    <td>
                      <span>{r.category ?? m.notConfigured}</span>
                      <span className="field-hint finance-cell-sub">{r.branchName} · {r.lastKind === 'RENEWAL' ? c.kindRenewal : c.kindApplication}</span>
                    </td>
                    <td>
                      <span className="facility-status" data-state={r.status}><span aria-hidden="true" />{m[r.status]}</span>
                    </td>
                    <td>
                      <span className="membership-review-pill" data-review={r.review ?? 'NONE'}>
                        {r.review ? m[`review${r.review}` as const] : m.noApplicationYet}
                      </span>
                    </td>
                    <td><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></td>
                    <td>
                      <a
                        className={r.canDecide ? 'primary action-link finance-row-btn' : 'secondary action-link finance-row-btn'}
                        href={`/membership-reviews/${encodeURIComponent(r.id)}`}
                        aria-label={`${r.canDecide ? c.reviewAction : c.viewAction}: ${r.ownerName}`}
                      >
                        {r.canDecide ? c.reviewAction : c.viewAction}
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

function ReviewDetail({ detail, reload }: { detail: MembershipReviewDetail; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = membershipReviewCopy[locale]
  const m = membershipCopy[locale]
  const r = detail.record

  const [action, setAction] = useState<MembershipReviewAction>('APPROVE')
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<MembershipReviewItem | null>(null)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const needsReason = action === 'RETURN' || action === 'REJECT'
  const reasonInvalid = needsReason && (reason.trim().length < 5 || reason.trim().length > 500)

  async function submitDecision(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setTouched(true)
    setFormError(null)
    setStaleConflict(false)

    const draft = { id: r.id, version: r.version, action, reason }
    const blocked = membershipDecisionBlocked(draft, r)
    if (blocked) {
      setFormError(blocked === 'reasonRequired' ? c.reasonRequiredError : blocked === 'notPending' ? c.alreadyDecidedNote : t('mgrDeniedNote'))
      if (blocked === 'reasonRequired') document.getElementById('memreview-reason')?.focus({ preventScroll: true })
      return
    }

    const sig = JSON.stringify(draft)
    if (!operation.current || operation.current.payload !== sig) {
      operation.current = { payload: sig, key: crypto.randomUUID() }
    }

    flight.current = true
    setBusy(true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller

    try {
      const input = validateMembershipDecision({ ...draft, idempotencyKey: operation.current.key }, r)
      const res = await membershipReviewService.decide(input, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(res.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const key = organizationError(err)
        if (key === 'orgStale') {
          setStaleConflict(true)
          setFormError(c.staleConflictNote)
        } else {
          setFormError(key === 'homeSignInNote' ? '__session__' : t(key))
        }
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const currentRecord = saved ?? r

  return (
    <div className="membership-stack">
      {currentRecord.isVolunteer && (
        <div className="membership-notice membership-notice-info" role="note">
          <h2>{m.volunteerRetainedTitle}</h2>
          <p>{m.volunteerRetainedBody}</p>
        </div>
      )}

      {saved && (
        <section className="application-card membership-saved" role="status">
          <h2 ref={heading} tabIndex={-1}>{c.savedHeading}</h2>
          <p>{c.savedBody}</p>
          <div className="review-actions">
            <a className="primary action-link" href="/membership-reviews">{c.backQueue}</a>
          </div>
        </section>
      )}

      <section className="application-card">
        <div className="directory-toolbar activity-detail-toolbar">
          <div className="directory-toolbar-heading">
            <div className="project-heading">
              <h2>{currentRecord.ownerName}</h2>
              <span className="facility-status" data-state={currentRecord.status}><span aria-hidden="true" />{m[currentRecord.status]}</span>
              <span className="membership-review-pill" data-review={currentRecord.review ?? 'NONE'}>
                {currentRecord.review ? m[`review${currentRecord.review}` as const] : m.noApplicationYet}
              </span>
            </div>
            <p className="field-hint">{currentRecord.ownerEmail} · {currentRecord.lastKind === 'RENEWAL' ? c.kindRenewal : c.kindApplication}</p>
          </div>
          <div className="activity-detail-actions">
            <a className="secondary action-link" href="/membership-reviews">{c.backQueue}</a>
          </div>
        </div>

        <dl className="review-facts">
          <div><dt>{m.membershipStatusLabel}</dt><dd>{m[currentRecord.status]}</dd></div>
          <div><dt>{m.reviewStatusLabel}</dt><dd>{currentRecord.review ? m[`review${currentRecord.review}` as const] : m.noApplicationYet}</dd></div>
          <div><dt>{m.categoryLabel}</dt><dd>{currentRecord.category ?? m.notConfigured}</dd></div>
          <div><dt>{m.duesLabel}</dt><dd>{currentRecord.duesMinor === null ? m.notConfigured : membershipMoney(currentRecord.duesMinor, locale)}</dd></div>
          <div><dt>{m.branchLabel}</dt><dd>{currentRecord.branchName ?? m.noneRecorded}</dd></div>
          <div><dt>{m.contactPhoneLabel}</dt><dd>{currentRecord.contactPhone || m.noneRecorded}</dd></div>
          <div><dt>{m.updatedLabel}</dt><dd><time dateTime={currentRecord.updatedAt}>{projectDate(currentRecord.updatedAt, locale)}</time></dd></div>
          {currentRecord.statement && <div className="project-description"><dt>{m.statementLabel}</dt><dd>{currentRecord.statement}</dd></div>}
        </dl>
      </section>

      {!saved && (
        r.canDecide ? (
          <section className="application-card" aria-labelledby="memreview-decision-heading">
            <h2 id="memreview-decision-heading">{c.decisionHeading}</h2>
            <p className="step-intro">{c.decisionIntro}</p>

            {formError === '__session__' ? <SessionNotice /> : formError && (
              <div className="feedback error" role="alert">
                <p>{formError}</p>
                {staleConflict && (
                  <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>
                )}
              </div>
            )}

            <form noValidate onSubmit={e => void submitDecision(e)} aria-labelledby="memreview-decision-heading">
              <fieldset className="membership-category-fieldset">
                <legend>{c.decisionLegend}</legend>
                <div className="membership-radio-grid">
                  {membershipReviewActions.map(option => {
                    const selected = action === option
                    const title = option === 'APPROVE' ? c.actionApprove : option === 'RETURN' ? c.actionReturn : c.actionReject
                    const help = option === 'APPROVE' ? c.actionApproveHelp : option === 'RETURN' ? c.actionReturnHelp : c.actionRejectHelp
                    return (
                      <label key={option} htmlFor={`memreview-action-${option}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                        <input
                          id={`memreview-action-${option}`}
                          type="radio"
                          name="decisionAction"
                          value={option}
                          checked={selected}
                          onChange={() => { setAction(option); setFormError(null) }}
                        />
                        <span className="membership-radio-copy">
                          <strong>{title}</strong>
                          <span className="field-hint">{help}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              <div className="field">
                <label htmlFor="memreview-reason">{c.reasonLabel}</label>
                <textarea
                  id="memreview-reason"
                  rows={3}
                  maxLength={500}
                  required={needsReason}
                  value={reason}
                  aria-invalid={touched && reasonInvalid}
                  aria-describedby={touched && reasonInvalid ? 'memreview-reason-help memreview-reason-error' : 'memreview-reason-help'}
                  onBlur={() => setTouched(true)}
                  onChange={e => { setReason(e.target.value); setFormError(null) }}
                />
                <span id="memreview-reason-help" className="field-hint">
                  {needsReason ? c.reasonRequiredHelp : c.reasonOptionalHelp}
                </span>
                {touched && reasonInvalid && (
                  <span id="memreview-reason-error" className="field-error">{c.reasonRequiredError}</span>
                )}
              </div>

              <div className="review-actions">
                <a className="secondary action-link" href="/membership-reviews">{c.cancelAction}</a>
                <Button className="primary" type="submit" disabled={busy}>
                  {busy ? c.submittingDecision : c.submitDecision}
                </Button>
              </div>
            </form>
          </section>
        ) : (
          <section className="application-card">
            <h2>{c.alreadyDecidedTitle}</h2>
            <p>{c.alreadyDecidedNote}</p>
            {r.latestReviewerNote && <p className="membership-reviewer-quote">{r.latestReviewerNote}</p>}
          </section>
        )
      )}

      <section className="application-card project-sections">
        <Accordion id="memreview-documents" label={`${m.documentsHeading} (${new Intl.NumberFormat(locale).format(currentRecord.documents.length)})`} initialOpen scrollable>
          {currentRecord.documents.length ? (
            <ul className="project-records membership-docs-list">
              {currentRecord.documents.map(doc => (
                <li key={doc.id}>
                  <strong>{doc.label}</strong>
                  <time dateTime={doc.uploadedAt}>{projectDate(doc.uploadedAt, locale)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">{m.noDocuments}</p>
          )}
        </Accordion>

        <Accordion id="memreview-history" label={`${m.historyHeading} (${new Intl.NumberFormat(locale).format(currentRecord.history.length)})`} initialOpen scrollable>
          {currentRecord.history.length ? (
            <ul className="project-history-list review-history">
              {[...currentRecord.history]
                .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
                .map(h => (
                  <li key={h.id}>
                    <div className="project-history-head">
                      <div>
                        <strong>{m[`review${h.status}` as const]}</strong>
                        {' · '}
                        <span>{h.kind === 'RENEWAL' ? c.kindRenewal : c.kindApplication}</span>
                        {' · '}
                        <span>{h.actorName}</span>
                      </div>
                      <time dateTime={h.at}>{projectDate(h.at, locale)}</time>
                    </div>
                    {h.note && <p>{h.note}</p>}
                  </li>
                ))}
            </ul>
          ) : (
            <p className="field-hint">{m.noHistory}</p>
          )}
        </Accordion>
      </section>
    </div>
  )
}
