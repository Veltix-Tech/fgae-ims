import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { membershipService } from '@membership-adapter'
import { Button } from '../../components/Button'
import { FileUploadButton } from '../../components/FileUploadButton'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  membershipCorrectBlocked,
  validateMembershipCorrect,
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

type FieldKey = 'category' | 'branch' | 'phone' | 'statement' | 'correctionNote' | 'assistanceReason' | 'acknowledged'

export function MembershipEdit({
  snapshot,
  reload,
}: {
  snapshot: MembershipSnapshot
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = membershipCopy[locale]
  const r = snapshot.record
  const isAssisting = r.ownerId !== snapshot.identity.id
  const activeBranches = snapshot.branches.filter(b => b.state === 'ACTIVE')
  const activeCategories = snapshot.config.categories.filter(cat => cat.active)

  const [categoryId, setCategoryId] = useState(
    r.categoryId && activeCategories.some(cat => cat.id === r.categoryId)
      ? r.categoryId
      : activeCategories[0]?.id ?? '',
  )
  const [branchId, setBranchId] = useState(
    r.branchId && activeBranches.some(b => b.id === r.branchId)
      ? r.branchId
      : activeBranches[0]?.id ?? '',
  )
  const [contactPhone, setContactPhone] = useState(r.contactPhone)
  const [statement, setStatement] = useState(r.statement)
  const [documents, setDocuments] = useState<MembershipDocument[]>(r.documents)
  const [docName, setDocName] = useState('')
  const [correctionNote, setCorrectionNote] = useState('')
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

  const dirty = !saved && r.canCorrect && (
    categoryId !== (r.categoryId ?? '') ||
    branchId !== (r.branchId ?? '') ||
    contactPhone !== r.contactPhone ||
    statement !== r.statement ||
    correctionNote !== '' ||
    assistanceReason !== '' ||
    acknowledged ||
    JSON.stringify(documents.map(d => d.id)) !== JSON.stringify(r.documents.map(d => d.id))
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
  if (correctionNote.trim().length < 5 || correctionNote.trim().length > 500) fieldErrors.correctionNote = c.correctionNoteError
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
      case 'correctionNoteRequired': return c.correctionNoteError
      case 'invalidDocuments': return c.documentsInvalidError
      case 'assistanceReasonRequired': return c.assistanceReasonError
      case 'acknowledgementRequired': return c.acknowledgementError
      case 'configChanged': return c.configChangedError
      case 'notReturned': return c.cannotCorrectNote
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
      { key: 'assistanceReason', id: 'membership-edit-assistance' },
      { key: 'category', id: `membership-edit-cat-${activeCategories[0]?.id ?? 'none'}` },
      { key: 'branch', id: 'membership-edit-branch' },
      { key: 'phone', id: 'membership-edit-phone' },
      { key: 'statement', id: 'membership-edit-statement' },
      { key: 'correctionNote', id: 'membership-edit-note' },
      { key: 'acknowledged', id: 'membership-edit-ack' },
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
      id: r.id,
      version: r.version,
      categoryId,
      branchId,
      contactPhone,
      statement,
      documents,
      correctionNote,
      assistanceReason: isAssisting ? assistanceReason : '',
      acknowledged,
      configVersion: snapshot.config.version,
    }
    const blocked = membershipCorrectBlocked(payloadDraft, {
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
      const input = validateMembershipCorrect({ ...payloadDraft, idempotencyKey: operation.current.key })
      const res = await membershipService.correct(input, controller.signal)
      if (!controller.signal.aborted) {
        leave.current = true
        setSaved(res.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const key = organizationError(err)
        setFormError(key === 'homeSignInNote' ? '__session__' : t(key))
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const detailHref = `/membership/applications/${encodeURIComponent(r.id)}`

  if (saved) {
    return (
      <section className="application-card membership-saved" role="status">
        <h2 ref={heading} tabIndex={-1}>{c.correctedHeading}</h2>
        <p>{c.correctedBody}</p>
        <dl className="review-facts">
          <div><dt>{c.referenceLabel}</dt><dd>{saved.id}</dd></div>
          <div><dt>{c.membershipStatusLabel}</dt><dd>{c[saved.status]}</dd></div>
          <div><dt>{c.reviewStatusLabel}</dt><dd>{saved.review ? c[`review${saved.review}` as const] : c.noApplicationYet}</dd></div>
          <div><dt>{c.categoryLabel}</dt><dd>{saved.category ?? c.notConfigured}</dd></div>
          <div><dt>{c.duesLabel}</dt><dd>{saved.duesMinor === null ? c.notConfigured : membershipMoney(saved.duesMinor, locale)}</dd></div>
        </dl>
        <div className="review-actions">
          <a className="primary action-link" href={detailHref}>{c.viewApplicationButton}</a>
          <a className="secondary action-link" href="/membership">{c.backMembership}</a>
        </div>
      </section>
    )
  }

  if (!r.canCorrect) {
    return (
      <section className="application-card">
        <h2>{c.cannotCorrectHeading}</h2>
        <p>{c.cannotCorrectNote}</p>
        <div className="review-actions">
          <a className="primary action-link" href={detailHref}>{c.viewApplicationButton}</a>
          <a className="secondary action-link" href="/membership">{c.backMembership}</a>
        </div>
      </section>
    )
  }

  return (
    <div className="membership-stack">
      <div className="membership-banner" data-tone="warn" role="status">
        <h3>{c.returnedBannerTitle}</h3>
        <p>{r.latestReviewerNote || c.returnedBannerNoteLive}</p>
      </div>

      <section className="application-card">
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
              <label htmlFor="membership-edit-assistance">{c.assistanceReasonLabel}</label>
              <textarea
                id="membership-edit-assistance"
                name="assistanceReason"
                rows={2}
                maxLength={500}
                required
                value={assistanceReason}
                aria-invalid={showError('assistanceReason')}
                aria-describedby={showError('assistanceReason') ? 'membership-edit-assist-help membership-edit-assist-error' : 'membership-edit-assist-help'}
                onBlur={() => markTouched('assistanceReason')}
                onChange={e => setAssistanceReason(e.target.value)}
              />
              <span id="membership-edit-assist-help" className="field-hint">{c.assistanceReasonHelp}</span>
              {showError('assistanceReason') && (
                <span id="membership-edit-assist-error" className="field-error">{fieldErrors.assistanceReason}</span>
              )}
            </div>
          )}

          <fieldset className="membership-category-fieldset" aria-describedby="membership-edit-cat-help">
            <legend>{c.categoryFieldsetLegend}</legend>
            <p id="membership-edit-cat-help" className="field-hint">{c.categoryHelp}</p>
            <div className="membership-radio-grid">
              {activeCategories.map(cat => {
                const selected = categoryId === cat.id
                return (
                  <label key={cat.id} htmlFor={`membership-edit-cat-${cat.id}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                    <input
                      id={`membership-edit-cat-${cat.id}`}
                      type="radio"
                      name="categoryId"
                      value={cat.id}
                      checked={selected}
                      aria-invalid={showError('category')}
                      aria-describedby={showError('category') ? 'membership-edit-cat-error' : undefined}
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
            {showError('category') && <span id="membership-edit-cat-error" className="field-error">{fieldErrors.category}</span>}
          </fieldset>

          <div className="access-form-grid">
            <div className="field">
              <label htmlFor="membership-edit-branch">{c.branchLabel}</label>
              <select
                id="membership-edit-branch"
                name="branchId"
                required
                value={branchId}
                aria-invalid={showError('branch')}
                aria-describedby={showError('branch') ? 'membership-edit-branch-error' : undefined}
                onBlur={() => markTouched('branch')}
                onChange={e => setBranchId(e.target.value)}
              >
                <option value="">{c.selectBranchPlaceholder}</option>
                {activeBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              {showError('branch') && <span id="membership-edit-branch-error" className="field-error">{fieldErrors.branch}</span>}
            </div>

            <div className="field">
              <label htmlFor="membership-edit-phone">{c.contactPhoneLabel}</label>
              <input
                id="membership-edit-phone"
                name="contactPhone"
                type="tel"
                autoComplete="tel"
                maxLength={25}
                value={contactPhone}
                aria-invalid={showError('phone')}
                aria-describedby={showError('phone') ? 'membership-edit-phone-help membership-edit-phone-error' : 'membership-edit-phone-help'}
                onBlur={() => markTouched('phone')}
                onChange={e => setContactPhone(e.target.value)}
              />
              <span id="membership-edit-phone-help" className="field-hint">{c.contactPhoneHelp}</span>
              {showError('phone') && <span id="membership-edit-phone-error" className="field-error">{fieldErrors.phone}</span>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="membership-edit-statement">{c.statementLabel}</label>
            <textarea
              id="membership-edit-statement"
              name="statement"
              rows={4}
              maxLength={500}
              required
              value={statement}
              aria-invalid={showError('statement')}
              aria-describedby={showError('statement') ? 'membership-edit-statement-help membership-edit-statement-error' : 'membership-edit-statement-help'}
              onBlur={() => markTouched('statement')}
              onChange={e => setStatement(e.target.value)}
            />
            <span id="membership-edit-statement-help" className="field-hint">{c.statementHelp}</span>
            {showError('statement') && <span id="membership-edit-statement-error" className="field-error">{fieldErrors.statement}</span>}
          </div>

          <div className="membership-subpanel">
            <h3>{c.documentsHeading}</h3>
            <div className="membership-file-row">
              <FileUploadButton
                id="membership-edit-doc-file"
                inputRef={fileRef}
                ariaLabel={c.uploadDocumentLabel}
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

          <div className="field">
            <label htmlFor="membership-edit-note">{c.correctionNoteLabel}</label>
            <textarea
              id="membership-edit-note"
              name="correctionNote"
              rows={3}
              maxLength={500}
              required
              value={correctionNote}
              aria-invalid={showError('correctionNote')}
              aria-describedby={showError('correctionNote') ? 'membership-edit-note-help membership-edit-note-error' : 'membership-edit-note-help'}
              onBlur={() => markTouched('correctionNote')}
              onChange={e => setCorrectionNote(e.target.value)}
            />
            <span id="membership-edit-note-help" className="field-hint">{c.correctionNoteHelp}</span>
            {showError('correctionNote') && (
              <span id="membership-edit-note-error" className="field-error">{fieldErrors.correctionNote}</span>
            )}
          </div>

          <div className="membership-ack-wrap">
            <label className="membership-ack-label" htmlFor="membership-edit-ack">
              <input
                id="membership-edit-ack"
                type="checkbox"
                checked={acknowledged}
                aria-invalid={showError('acknowledged')}
                aria-describedby={showError('acknowledged') ? 'membership-edit-ack-error' : undefined}
                onChange={e => { setAcknowledged(e.target.checked); setTouched(prev => ({ ...prev, acknowledged: true })) }}
              />
              <span>{c.acknowledgeLabel}</span>
            </label>
            {showError('acknowledged') && <span id="membership-edit-ack-error" className="field-error">{fieldErrors.acknowledged}</span>}
          </div>

          <div className="review-actions">
            <a className="secondary action-link" href={detailHref}>{c.cancelAction}</a>
            <Button className="primary" type="submit" disabled={busy}>
              {busy ? c.resubmittingButton : c.resubmitButton}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}
