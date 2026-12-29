import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { personnelService } from '@personnel-adapter'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { FileUploadButton } from '../../components/FileUploadButton'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError } from '../organization/useOrganizationSession'
import { projectDate } from '../projects/Projects'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  employmentStatuses,
  personnelEditBlocked,
  personnelEditNeedsConfirm,
  validatePersonnelEdit,
  type EmploymentStatus,
  type PersonnelDetail,
  type PersonnelDocument,
  type PersonnelRecord,
} from '../../services/contracts/personnel'
import type { TranslationKey } from '../../i18n/locales/en/auth'
import { personnelCopy } from './copy'

const allowedTypes = new Set(['application/pdf', 'image/png', 'image/jpeg'])
const allowedExt = /\.(pdf|png|jpe?g)$/i
const maxBytes = 5 * 1024 * 1024

export function PersonnelEdit({ detail, reload }: { detail: PersonnelDetail; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = personnelCopy[locale]
  const r = detail.record

  const [name, setName] = useState(r.name)
  const [jobTitle, setJobTitle] = useState(r.jobTitle)
  const [department, setDepartment] = useState(r.department)
  const [contactPhone, setContactPhone] = useState(r.contactPhone)
  const [emergencyContact, setEmergencyContact] = useState(r.emergencyContact)
  const [branchId, setBranchId] = useState(r.branchId)
  const [employment, setEmployment] = useState<EmploymentStatus>(r.employment)
  const [notes, setNotes] = useState(r.notes)
  const [documents, setDocuments] = useState<PersonnelDocument[]>(r.documents)
  const [docName, setDocName] = useState('')
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<PersonnelRecord | null>(null)
  const [blocked, setBlocked] = useState(false)

  const flight = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const leave = useRef(false)

  const baseline = JSON.stringify({
    name: r.name,
    jobTitle: r.jobTitle,
    department: r.department,
    contactPhone: r.contactPhone,
    emergencyContact: r.emergencyContact,
    branchId: r.branchId,
    employment: r.employment,
    notes: r.notes,
    documents: r.documents.map(d => ({ id: d.id, label: d.label })),
  })
  const currentSnapshot = JSON.stringify({
    name: r.linkedAccount ? r.name : name,
    jobTitle,
    department,
    contactPhone,
    emergencyContact,
    branchId,
    employment,
    notes,
    documents: documents.map(d => ({ id: d.id, label: d.label })),
  })
  const dirty = !saved && !blocked && r.canEdit && (currentSnapshot !== baseline || reason !== '' || confirmed)
  const needsConfirm = personnelEditNeedsConfirm({ branchId, employment }, r)

  useUnsavedGuard(dirty, leave)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (error) feedback.current?.focus({ preventScroll: true }) }, [error])

  if (!r.canEdit && !saved) {
    return (
      <section className="application-card">
        <div className="feedback error" role="alert"><p>{t('mgrDeniedNote')}</p></div>
        <div className="access-actions">
          <a className="primary action-link" href={`/personnel/${encodeURIComponent(r.id)}`}>{c.backRecord}</a>
          <a className="secondary action-link" href="/personnel">{c.backPersonnel}</a>
        </div>
      </section>
    )
  }

  function handleAddFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if ((!allowedTypes.has(file.type) && !allowedExt.test(file.name)) || file.size > maxBytes) {
      e.target.value = ''
      setError('documentFileError')
      return
    }
    const label = (docName.trim() || file.name).slice(0, 120)
    setDocuments(prev => [...prev, { id: `doc-${crypto.randomUUID()}`, label, uploadedAt: new Date().toISOString() }])
    setDocName('')
    e.target.value = ''
    setError(null)
  }

  function handleAddNamedDoc() {
    const label = docName.trim()
    if (!label || label.length > 120) {
      setError('invalidDocuments')
      return
    }
    setDocuments(prev => [...prev, { id: `doc-${crypto.randomUUID()}`, label, uploadedAt: new Date().toISOString() }])
    setDocName('')
    setError(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (flight.current || blocked) return

    const candidate = {
      id: r.id,
      version: r.version,
      name: r.linkedAccount ? r.name : name,
      jobTitle,
      department,
      contactPhone,
      emergencyContact,
      branchId,
      employment,
      notes,
      documents,
      reason,
      confirmed: needsConfirm ? confirmed : false,
    }
    const code = personnelEditBlocked(candidate, r, { identity: detail.identity, branches: detail.branches })
    if (code === 'forbidden') {
      setError('mgrDeniedNote')
      return
    }
    if (code) {
      setError(code)
      return
    }

    let validated
    try {
      validated = validatePersonnelEdit(
        { ...candidate, idempotencyKey: 'validation' },
        { identity: detail.identity, old: r, branches: detail.branches },
      )
    } catch {
      setError('genericFormError')
      return
    }

    const { idempotencyKey: _, ...body } = validated
    void _
    const payload = JSON.stringify(body)
    if (operation.current?.payload !== payload) operation.current = { payload, key: crypto.randomUUID() }

    flight.current = true
    setBusy(true)
    setError(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const result = await personnelService.update({ ...validated, idempotencyKey: operation.current.key }, controller.signal)
      if (!controller.signal.aborted) {
        setSaved(result.record)
        requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const msg = organizationError(failure)
        setError(msg)
        if (msg === 'homeSignInNote' || msg === 'mgrDeniedNote') setBlocked(true)
      }
    } finally {
      flight.current = false
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const localErrors: Record<string, string> = {
    nameRequired: c.nameRequiredError,
    invalidPhone: c.invalidPhoneError,
    invalidJobTitle: c.invalidJobTitleError,
    invalidDepartment: c.invalidDepartmentError,
    invalidEmergencyContact: c.invalidEmergencyError,
    invalidDocuments: c.invalidDocumentsError,
    documentFileError: c.documentFileError,
    inactiveBranch: c.inactiveBranchError,
    reasonRequired: c.reasonRequiredError,
    noChange: c.noChangeError,
    confirmRequired: c.confirmRequiredError,
    genericFormError: c.genericFormError,
  }
  const errorMessage = error === 'homeSignInNote' ? null : error ? (localErrors[error] ?? t(error as TranslationKey)) : null

  return <>
    {error === 'homeSignInNote' ? <SessionNotice ref={feedback} /> : errorMessage && (
      <div id="personnel-edit-error" className="feedback error" role="alert" ref={feedback} tabIndex={-1}>
        <p>{errorMessage}</p>
        {!blocked && (
          <Button className="secondary" disabled={busy} onClick={() => { if (!dirty || window.confirm(t('orgUnsaved'))) void reload() }}>
            {t('orgReload')}
          </Button>
        )}
      </div>
    )}

    {saved ? (
      <section className="application-card">
        <h2 tabIndex={-1} ref={heading}>{c.savedHeading}</h2>
        <dl className="review-facts">
          <div><dt>{c.nameLabel}</dt><dd>{saved.name}</dd></div>
          <div><dt>{c.jobTitleLabel}</dt><dd>{saved.jobTitle || c.missingJob}</dd></div>
          <div><dt>{c.branchCol}</dt><dd>{saved.branchName}</dd></div>
          <div><dt>{c.employmentCol}</dt><dd>{c[saved.employment]}</dd></div>
          <div><dt>{c.contactPhoneLabel}</dt><dd>{saved.contactPhone || c.noneRecorded}</dd></div>
        </dl>
        <div className="access-actions">
          <a className="primary action-link project-open" href={`/personnel/${encodeURIComponent(saved.id)}`}>{c.openRecord}</a>
          <a className="secondary action-link" href="/personnel">{c.backPersonnel}</a>
        </div>
      </section>
    ) : !blocked && (
      <form onSubmit={e => void submit(e)} noValidate aria-busy={busy} aria-labelledby="personnel-edit-form-title">
        <section className="application-card">
          <h2 id="personnel-edit-form-title" tabIndex={-1} ref={heading}>{r.name}</h2>

          <div className="personnel-ownership-card">
            <h3>{c.accountSectionTitle}</h3>
            <p className="field-hint">{c.accountOwnershipNote}</p>
            <dl className="review-facts">
              <div><dt>{c.accountStatusLabel}</dt><dd>{c[`account${r.account}` as const]}</dd></div>
              <div><dt>{c.loginEmailLabel}</dt><dd>{r.loginEmail ?? c.noAccountLinked}</dd></div>
            </dl>
          </div>

          <h3>{c.hrSectionTitle}</h3>
          <div className="access-form-grid">
            <div className="field">
              <label htmlFor="personnel-name">{c.nameLabel}</label>
              <input
                id="personnel-name"
                type="text"
                maxLength={120}
                required={!r.linkedAccount}
                disabled={busy || r.linkedAccount}
                value={r.linkedAccount ? r.name : name}
                onChange={e => { setName(e.target.value); setError(null) }}
              />
              {r.linkedAccount && <p className="field-hint">{c.linkedNameNote}</p>}
            </div>

            <div className="field">
              <label htmlFor="personnel-job">{c.jobTitleLabel}</label>
              <input
                id="personnel-job"
                type="text"
                maxLength={120}
                disabled={busy}
                value={jobTitle}
                onChange={e => { setJobTitle(e.target.value); setError(null) }}
              />
            </div>
          </div>

          <div className="access-form-grid">
            <div className="field">
              <label htmlFor="personnel-department">{c.departmentLabel}</label>
              <input
                id="personnel-department"
                type="text"
                maxLength={120}
                disabled={busy}
                value={department}
                onChange={e => { setDepartment(e.target.value); setError(null) }}
              />
            </div>

            <AccordionSelect
              id="personnel-branch"
              label={c.branchLabel}
              value={branchId}
              disabled={busy}
              options={detail.branches.filter(b => b.state === 'ACTIVE' || b.id === r.branchId).map(b => ({ value: b.id, label: b.name }))}
              onChange={v => { setBranchId(v); setConfirmed(false); setError(null) }}
            />
          </div>

          <div className="access-form-grid">
            <div className="field">
              <label htmlFor="personnel-phone">{c.contactPhoneLabel}</label>
              <input
                id="personnel-phone"
                type="tel"
                maxLength={25}
                disabled={busy}
                value={contactPhone}
                onChange={e => { setContactPhone(e.target.value); setError(null) }}
              />
            </div>

            <div className="field">
              <label htmlFor="personnel-emergency">{c.emergencyContactLabel}</label>
              <input
                id="personnel-emergency"
                type="text"
                maxLength={160}
                disabled={busy}
                value={emergencyContact}
                onChange={e => { setEmergencyContact(e.target.value); setError(null) }}
              />
            </div>
          </div>

          <fieldset className="assignment-state-group">
            <legend>{c.employmentLabel}</legend>
            {employmentStatuses.map(status => (
              <label key={status} className="assignment-radio-option" htmlFor={`personnel-emp-${status}`}>
                <input
                  id={`personnel-emp-${status}`}
                  name="employment"
                  type="radio"
                  value={status}
                  checked={employment === status}
                  disabled={busy}
                  onChange={() => { setEmployment(status); setConfirmed(false); setError(null) }}
                />
                <span>
                  <strong>{c[status]}</strong>
                  <span className="field-hint">
                    {status === 'ACTIVE' ? c.employmentActiveHelp : status === 'ON_LEAVE' ? c.employmentLeaveHelp : c.employmentEndedHelp}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          {branchId !== r.branchId && (
            <div className="activity-cancel-warning" role="region" aria-label={c.confirmTransferTitle}>
              <h3>{c.confirmTransferTitle}</h3>
              <p>{c.confirmTransferBody}</p>
            </div>
          )}

          {r.employment !== 'ENDED' && employment === 'ENDED' && (
            <div className="activity-cancel-warning" role="region" aria-label={c.confirmEndTitle}>
              <h3>{c.confirmEndTitle}</h3>
              <p>{c.confirmEndBody}</p>
            </div>
          )}

          <div className="attendance-subpanel">
            <h3>{c.documentsLabel}</h3>
            {documents.length ? (
              <ul className="project-records personnel-docs-list">
                {documents.map(doc => (
                  <li key={doc.id}>
                    <div>
                      <strong>{doc.label}</strong>
                      <span className="field-hint"> · <time dateTime={doc.uploadedAt}>{projectDate(doc.uploadedAt, locale)}</time></span>
                    </div>
                    <Button
                      className="secondary personnel-doc-remove"
                      disabled={busy}
                      aria-label={`${c.removeDocumentButton}: ${doc.label}`}
                      onClick={() => { setDocuments(prev => prev.filter(d => d.id !== doc.id)); setError(null) }}
                    >
                      {c.removeDocumentButton}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : <p className="field-hint">{c.noDocuments}</p>}

            <div className="field">
              <span className="accordion-label">{c.uploadDocumentLabel}</span>
              <div className="attendance-file-row">
                <FileUploadButton
                  id="personnel-doc-file"
                  inputRef={fileRef}
                  ariaLabel={c.uploadDocumentLabel}
                  hint=""
                  disabled={busy}
                  onChange={handleAddFile}
                />
              </div>
            </div>
            <div className="attendance-file-row">
              <label className="sr-only" htmlFor="personnel-doc-name">{c.documentNamePlaceholder}</label>
              <input
                id="personnel-doc-name"
                type="text"
                maxLength={120}
                placeholder={c.documentNamePlaceholder}
                disabled={busy}
                value={docName}
                onChange={e => { setDocName(e.target.value); setError(null) }}
              />
              <Button className="secondary" disabled={busy || !docName.trim()} onClick={handleAddNamedDoc}>
                {c.addDocumentButton}
              </Button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="personnel-notes">{c.notesLabel}</label>
            <textarea
              id="personnel-notes"
              rows={3}
              maxLength={500}
              disabled={busy}
              value={notes}
              onChange={e => { setNotes(e.target.value); setError(null) }}
            />
          </div>

          <div className="field">
            <label htmlFor="personnel-reason">{c.reasonLabel}</label>
            <textarea
              id="personnel-reason"
              rows={2}
              maxLength={500}
              required
              disabled={busy}
              value={reason}
              onChange={e => { setReason(e.target.value); setError(null) }}
            />
          </div>

          {needsConfirm && (
            <div className="area-confirm">
              <input
                id="personnel-edit-confirm"
                type="checkbox"
                checked={confirmed}
                disabled={busy}
                onChange={e => { setConfirmed(e.target.checked); setError(null) }}
              />
              <label htmlFor="personnel-edit-confirm">{c.confirmEditLabel}</label>
            </div>
          )}

          <div className="review-actions">
            <a className="secondary action-link" href={`/personnel/${encodeURIComponent(r.id)}`}>{c.cancelAction}</a>
            <Button type="submit" className="primary" disabled={busy}>
              {busy ? <><span className="spinner" aria-hidden="true" />{c.savingButton}</> : c.saveButton}
            </Button>
          </div>
        </section>
      </form>
    )}
  </>
}
