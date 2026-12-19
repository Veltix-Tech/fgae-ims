import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { membershipService } from '@membership-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  canAssistMembership,
  membershipApplyBlocked,
  validateMembershipApply,
  type MembershipBlockCode,
  type MembershipDocument,
  type MembershipRecord,
  type MembershipSnapshot,
} from '../../services/contracts/membership'
import { membershipCopy } from './copy'
import { membershipMoney } from './Membership'

const allowedTypes = new Set(['application/pdf', 'image/png', 'image/jpeg'])
const allowedExt = /\.(pdf|png|jpe?g)$/i
const maxBytes = 5 * 1024 * 1024
const phonePattern = /^[+\d][\d\s()-]{6,24}$/

type FieldKey = 'category' | 'branch' | 'phone' | 'statement' | 'assistanceReason' | 'acknowledged'

export function MembershipApply({
  snapshot,
  onSelectOwner,
  reload,
}: {
  snapshot: MembershipSnapshot
  onSelectOwner: (id: string) => void
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = membershipCopy[locale]
  const r = snapshot.record
  const isAdmin = canAssistMembership(snapshot.identity)
  const isAssisting = isAdmin && r.ownerId !== snapshot.identity.id
  const activeBranches = snapshot.branches.filter(b => b.state === 'ACTIVE')
  const activeCategories = snapshot.config.categories.filter(cat => cat.active)

  const [categoryId, setCategoryId] = useState(activeCategories[0]?.id ?? '')
  const [branchId, setBranchId] = useState(r.branchId && activeBranches.some(b => b.id === r.branchId) ? r.branchId : activeBranches[0]?.id ?? '')
  const [contactPhone, setContactPhone] = useState(r.contactPhone)
  const [statement, setStatement] = useState('')
  const [documents, setDocuments] = useState<MembershipDocument[]>([])
  const [docName, setDocName] = useState('')
  const [assistanceReason, setAssistanceReason] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({})
  const [submittedOnce, setSubmittedOnce] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [docError, setDocError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<MembershipRecord | null>(null)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const announceTimer = useRef<number | null>(null)
  const leave = useRef(false)

  const dirty = !saved && r.canApply && (
    statement !== '' ||
    documents.length > 0 ||
    assistanceReason !== '' ||
    acknowledged ||
    contactPhone !== r.contactPhone
  )
  useUnsavedGuard(dirty, leave)

  useEffect(() => () => {
    request.current?.abort()
    if (announceTimer.current) window.clearTimeout(announceTimer.current)
  }, [])

  const announce = (msg: string) => {
    if (announceTimer.current) window.clearTimeout(announceTimer.current)
    setAnnouncement('')
    announceTimer.current = window.setTimeout(() => setAnnouncement(msg), 250)
  }

  const fieldErrors: Partial<Record<FieldKey, string>> = {}
  if (!categoryId || !activeCategories.some(cat => cat.id === categoryId)) fieldErrors.category = c.categoryRequiredError
  if (!branchId || !activeBranches.some(b => b.id === branchId)) fieldErrors.branch = c.branchRequiredError
  if (contactPhone.trim() && !phonePattern.test(contactPhone.trim())) fieldErrors.phone = c.invalidPhoneError
  if (statement.trim().length < 10 || statement.trim().length > 500) fieldErrors.statement = c.statementRequiredError
  if (isAssisting && (assistanceReason.trim().length < 5 || assistanceReason.trim().length > 500)) {
    fieldErrors.assistanceReason = c.assistanceReasonError
  }
  if (!acknowledged) fieldErrors.acknowledged = c.acknowledgementError

  const showError = (field: FieldKey) => Boolean((submittedOnce || touched[field]) && fieldErrors[field])
  const markTouched = (field: FieldKey) => {
    setTouched(prev => ({ ...prev, [field]: true }))
    if (fieldErrors[field]) announce(fieldErrors[field]!)
  }

  function blockMessage(code: MembershipBlockCode): string {
    switch (code) {
      case 'invalidCategory': return c.categoryRequiredError
      case 'invalidBranch': return c.branchRequiredError
      case 'invalidPhone': return c.invalidPhoneError
      case 'statementRequired': return c.statementRequiredError
      case 'invalidDocuments': return c.documentsInvalidError
      case 'assistanceReasonRequired': return c.assistanceReasonError
      case 'acknowledgementRequired': return c.acknowledgementError
      case 'configChanged': return c.configChangedError
      case 'alreadyApplied': return c.alreadyAppliedError
      case 'forbidden': return t('mgrDeniedNote')
      default: return c.genericFormError
    }
  }

  function addFile(event: ChangeEvent<HTMLInputElement>) {
    setDocError(null)
    const file = event.target.files?.[0]
    if (!file) return
    if ((!allowedTypes.has(file.type) && !allowedExt.test(file.name)) || file.size > maxBytes) {
      setDocError(c.documentFileError)
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    const label = (docName.trim() || file.name).slice(0, 120)
    setDocuments(prev => [...prev, { id: `mem-doc-${crypto.randomUUID().slice(0, 8)}`, label, uploadedAt: new Date().toISOString() }])
    setDocName('')
    if (fileRef.current) fileRef.current.value = ''
  }

  function addNamedDoc() {
    setDocError(null)
    const label = docName.trim()
    if (!label || label.length > 120) {
      setDocError(c.documentsInvalidError)
      return
    }
    setDocuments(prev => [...prev, { id: `mem-doc-${crypto.randomUUID().slice(0, 8)}`, label, uploadedAt: new Date().toISOString() }])
    setDocName('')
  }

  function focusFirstInvalid() {
    const order: { key: FieldKey; id: string }[] = [
      { key: 'assistanceReason', id: 'membership-assistance-reason' },
      { key: 'category', id: `membership-cat-${activeCategories[0]?.id ?? 'none'}` },
      { key: 'branch', id: 'membership-branch' },
      { key: 'phone', id: 'membership-phone' },
      { key: 'statement', id: 'membership-statement' },
      { key: 'acknowledged', id: 'membership-ack' },
    ]
    for (const item of order) {
      if (fieldErrors[item.key]) {
        document.getElementById(item.id)?.focus({ preventScroll: true })
        return
      }
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setSubmittedOnce(true)
    setFormError(null)

    const payloadDraft = {
      targetOwnerId: r.ownerId,
      categoryId,
      branchId,
      contactPhone,
      statement,
      documents,
      assistanceReason: isAssisting ? assistanceReason : '',
      acknowledged,
      configVersion: snapshot.config.version,
    }
    const blocked = membershipApplyBlocked(payloadDraft, {
      identity: snapshot.identity,
      record: r,
      config: snapshot.config,
      branches: snapshot.branches,
    })
    if (blocked) {
      setFormError(blockMessage(blocked))
      requestAnimationFrame(focusFirstInvalid)
      return
    }

    const signature = JSON.stringify(payloadDraft)
    if (!operation.current || operation.current.payload !== signature) {
      operation.current = { payload: signature, key: crypto.randomUUID() }
    }

    flight.current = true
    setBusy(true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller

    try {
      const input = validateMembershipApply({ ...payloadDraft, idempotencyKey: operation.current.key })
      const res = await membershipService.apply(input, controller.signal)
      if (!controller.signal.aborted) {
        leave.current = true
        setSaved(res.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const key = organizationError(err)
        if (key === 'homeSignInNote') {
          setFormError('__session__')
        } else {
          setFormError(t(key))
        }
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  if (saved) {
    const viewHref = saved.ownerId !== snapshot.identity.id
      ? `/membership?owner=${encodeURIComponent(saved.ownerId)}`
      : '/membership'
    return (
      <section className="application-card membership-saved" role="status">
        <h2 ref={heading} tabIndex={-1}>{c.savedHeading}</h2>
        <p>{c.savedBody}</p>
        <dl className="review-facts">
          <div><dt>{c.referenceLabel}</dt><dd>{saved.id}</dd></div>
          <div><dt>{c.membershipStatusLabel}</dt><dd>{c[saved.status]}</dd></div>
          <div><dt>{c.reviewStatusLabel}</dt><dd>{saved.review ? c[`review${saved.review}` as const] : c.noApplicationYet}</dd></div>
          <div><dt>{c.categoryLabel}</dt><dd>{saved.category ?? c.notConfigured}</dd></div>
          <div><dt>{c.duesLabel}</dt><dd>{saved.duesMinor === null ? c.notConfigured : membershipMoney(saved.duesMinor, locale)}</dd></div>
        </dl>
        <div className="access-actions">
          <a className="primary action-link" href={viewHref}>{c.viewMembershipButton}</a>
        </div>
      </section>
    )
  }

  const backHref = r.ownerId !== snapshot.identity.id
    ? `/membership?owner=${encodeURIComponent(r.ownerId)}`
    : '/membership'

  return (
    <div className="membership-stack">
      {isAdmin && snapshot.eligibleOwners.length > 1 && (
        <section className="application-card membership-assist-bar" aria-label={c.ownerSelectLabel}>
          <AccordionSelect
            id="membership-apply-owner"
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

      {!r.canApply ? (
        <section className="application-card">
          <h2>{c.cannotApplyHeading}</h2>
          <p>
            {r.status === 'ACTIVE_MEMBER'
              ? c.cannotApplyActive
              : r.review === 'RETURNED'
                ? c.cannotApplyReturned
                : c.cannotApplyPending}
          </p>
          <div className="access-actions">
            <a className="primary action-link" href={backHref}>{c.viewMembershipButton}</a>
          </div>
        </section>
      ) : (
        <section className="application-card">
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

          <div className="sr-only" aria-live="polite" role="status">{announcement}</div>

          {formError === '__session__' ? <SessionNotice /> : formError && (
            <div className="feedback error" role="alert">
              <p>{formError}</p>
              <Button className="secondary" type="button" onClick={() => void reload()}>{t('appRetry')}</Button>
            </div>
          )}

          <form noValidate onSubmit={e => void onSubmit(e)} aria-labelledby="membership-heading">
            {isAssisting && (
              <div className="field">
                <label htmlFor="membership-assistance-reason">{c.assistanceReasonLabel}</label>
                <textarea
                  id="membership-assistance-reason"
                  name="assistanceReason"
                  rows={2}
                  maxLength={500}
                  required
                  value={assistanceReason}
                  aria-invalid={showError('assistanceReason')}
                  aria-describedby={showError('assistanceReason') ? 'membership-assistance-help membership-assistance-error' : 'membership-assistance-help'}
                  onBlur={() => markTouched('assistanceReason')}
                  onChange={e => setAssistanceReason(e.target.value)}
                />
                <span id="membership-assistance-help" className="field-hint">{c.assistanceReasonHelp}</span>
                {showError('assistanceReason') && (
                  <span id="membership-assistance-error" className="field-error">{fieldErrors.assistanceReason}</span>
                )}
              </div>
            )}

            <fieldset className="membership-category-fieldset" aria-describedby="membership-cat-help">
              <legend>{c.categoryFieldsetLegend}</legend>
              <p id="membership-cat-help" className="field-hint">{c.categoryHelp}</p>
              {activeCategories.length ? (
                <div className="membership-radio-grid">
                  {activeCategories.map(cat => {
                    const selected = categoryId === cat.id
                    return (
                      <label key={cat.id} htmlFor={`membership-cat-${cat.id}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                        <input
                          id={`membership-cat-${cat.id}`}
                          type="radio"
                          name="categoryId"
                          value={cat.id}
                          checked={selected}
                          aria-invalid={showError('category')}
                          aria-describedby={showError('category') ? 'membership-cat-error' : undefined}
                          onChange={() => { setCategoryId(cat.id); setTouched(prev => ({ ...prev, category: true })) }}
                        />
                        <span className="membership-radio-copy">
                          <strong>{cat.name}</strong>
                          <span className="membership-radio-dues">
                            {cat.duesMinor === null ? c.notConfigured : membershipMoney(cat.duesMinor, locale)}
                          </span>
                          <span className="field-hint">{cat.description}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              ) : (
                <p className="field-error">{c.noCategoriesConfigured}</p>
              )}
              {showError('category') && <span id="membership-cat-error" className="field-error">{fieldErrors.category}</span>}
            </fieldset>

            <div className="access-form-grid">
              <div className="field">
                <label htmlFor="membership-branch">{c.branchLabel}</label>
                {activeBranches.length ? (
                  <select
                    id="membership-branch"
                    name="branchId"
                    required
                    value={branchId}
                    aria-invalid={showError('branch')}
                    aria-describedby={showError('branch') ? 'membership-branch-error' : undefined}
                    onBlur={() => markTouched('branch')}
                    onChange={e => setBranchId(e.target.value)}
                  >
                    <option value="">{c.selectBranchPlaceholder}</option>
                    {activeBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                ) : (
                  <p className="field-error">{c.noActiveBranches}</p>
                )}
                {showError('branch') && <span id="membership-branch-error" className="field-error">{fieldErrors.branch}</span>}
              </div>

              <div className="field">
                <label htmlFor="membership-phone">{c.contactPhoneLabel}</label>
                <input
                  id="membership-phone"
                  name="contactPhone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={25}
                  value={contactPhone}
                  aria-invalid={showError('phone')}
                  aria-describedby={showError('phone') ? 'membership-phone-help membership-phone-error' : 'membership-phone-help'}
                  onBlur={() => markTouched('phone')}
                  onChange={e => setContactPhone(e.target.value)}
                />
                <span id="membership-phone-help" className="field-hint">{c.contactPhoneHelp}</span>
                {showError('phone') && <span id="membership-phone-error" className="field-error">{fieldErrors.phone}</span>}
              </div>
            </div>

            <div className="field">
              <label htmlFor="membership-statement">{c.statementLabel}</label>
              <textarea
                id="membership-statement"
                name="statement"
                rows={4}
                maxLength={500}
                required
                value={statement}
                aria-invalid={showError('statement')}
                aria-describedby={showError('statement') ? 'membership-statement-help membership-statement-error' : 'membership-statement-help'}
                onBlur={() => markTouched('statement')}
                onChange={e => setStatement(e.target.value)}
              />
              <span id="membership-statement-help" className="field-hint">{c.statementHelp}</span>
              {showError('statement') && <span id="membership-statement-error" className="field-error">{fieldErrors.statement}</span>}
            </div>

            <div className="membership-subpanel">
              <h3>{c.documentsHeading}</h3>
              <div className="membership-file-row">
                <input
                  ref={fileRef}
                  id="membership-doc-file"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  aria-label={c.uploadDocumentLabel}
                  onChange={addFile}
                />
                <input
                  type="text"
                  maxLength={120}
                  value={docName}
                  aria-label={c.documentNamePlaceholder}
                  placeholder={c.documentNamePlaceholder}
                  onChange={e => setDocName(e.target.value)}
                />
                <Button className="secondary" type="button" onClick={addNamedDoc}>{c.addDocumentButton}</Button>
              </div>
              {docError && <p className="field-error">{docError}</p>}
              {documents.length > 0 && (
                <ul className="project-records membership-docs-list">
                  {documents.map(doc => (
                    <li key={doc.id}>
                      <strong>{doc.label}</strong>
                      <Button
                        className="secondary membership-doc-remove"
                        type="button"
                        onClick={() => setDocuments(prev => prev.filter(item => item.id !== doc.id))}
                      >
                        {c.removeDocumentButton}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="membership-ack-wrap">
              <label className="membership-ack-label" htmlFor="membership-ack">
                <input
                  id="membership-ack"
                  type="checkbox"
                  checked={acknowledged}
                  aria-invalid={showError('acknowledged')}
                  aria-describedby={showError('acknowledged') ? 'membership-ack-error' : undefined}
                  onChange={e => { setAcknowledged(e.target.checked); setTouched(prev => ({ ...prev, acknowledged: true })) }}
                />
                <span>{c.acknowledgeLabel}</span>
              </label>
              {showError('acknowledged') && <span id="membership-ack-error" className="field-error">{fieldErrors.acknowledged}</span>}
            </div>

            <div className="access-actions">
              <a className="secondary action-link" href={backHref}>{c.cancelAction}</a>
              <Button className="primary" type="submit" disabled={busy}>
                {busy ? c.submittingButton : c.submitButton}
              </Button>
            </div>
          </form>
        </section>
      )}
    </div>
  )
}
