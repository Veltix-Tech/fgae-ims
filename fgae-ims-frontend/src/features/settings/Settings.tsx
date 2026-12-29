import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { settingsService } from '@settings-adapter'
import { Accordion } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import { conflictPolicies, type ConflictPolicy } from '../../services/contracts/assignments'
import { parseEtbMinor } from '../../services/contracts/budgets'
import {
  canManageSettings,
  validateSettingsUpdate,
  vmReviewModes,
  type SettingsSnapshot,
  type VmReviewMode,
} from '../../services/contracts/settings'
import { projectDate } from '../projects/Projects'
import { settingsCopy } from './copy'

export function Settings() {
  const { locale, t } = useLocale()
  const c = settingsCopy[locale]

  const loader = useCallback((signal: AbortSignal) => settingsService.load(signal), [])
  const { data, busy, error, load } = useOrganizationSession<SettingsSnapshot>(loader, canManageSettings)

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="settings-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="settings-heading">{c.title}</h1>
          <p className="form-subtitle">{c.intro}</p>
        </div>
      </div>

      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {c.loading}
        </p>
      )}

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
        <SettingsEditor
          key={`${data.settings.version}:${data.settings.updatedAt}`}
          snapshot={data}
          reload={load}
        />
      )}
    </section>
  )
}

function SettingsEditor({ snapshot, reload }: { snapshot: SettingsSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = settingsCopy[locale]
  const initial = snapshot.settings

  const [vmReviewMode, setVmReviewMode] = useState<VmReviewMode>(initial.vmReviewMode)
  const [assignmentConflictPolicy, setConflictPolicy] = useState<ConflictPolicy>(initial.assignmentConflictPolicy)
  const [membershipRenewalEnabled, setRenewalEnabled] = useState(initial.membershipRenewalEnabled)
  const [membershipNote, setMembershipNote] = useState(initial.membershipNote)
  const [feesEnabled, setFeesEnabled] = useState(initial.feesEnabled)
  const [feeRequiredBeforeApproval, setFeeRequired] = useState(initial.feeRequiredBeforeApproval)
  const [annualFeeText, setAnnualFeeText] = useState((initial.annualFeeMinor / 100).toFixed(2))
  const [youthFeeText, setYouthFeeText] = useState((initial.youthFeeMinor / 100).toFixed(2))
  const [reason, setReason] = useState('')

  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [savedHistory, setSavedHistory] = useState(snapshot.history)
  const [savedVersion, setSavedVersion] = useState(initial.version)
  const [savedAt, setSavedAt] = useState(initial.updatedAt)
  const [savedBanner, setSavedBanner] = useState(false)

  const flight = useRef(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const baseline = JSON.stringify({
    vmReviewMode: initial.vmReviewMode,
    assignmentConflictPolicy: initial.assignmentConflictPolicy,
    membershipRenewalEnabled: initial.membershipRenewalEnabled,
    membershipNote: initial.membershipNote,
    feesEnabled: initial.feesEnabled,
    feeRequiredBeforeApproval: initial.feeRequiredBeforeApproval,
    annualFeeText: (initial.annualFeeMinor / 100).toFixed(2),
    youthFeeText: (initial.youthFeeMinor / 100).toFixed(2),
    reason: '',
  })
  const current = JSON.stringify({
    vmReviewMode,
    assignmentConflictPolicy,
    membershipRenewalEnabled,
    membershipNote,
    feesEnabled,
    feeRequiredBeforeApproval,
    annualFeeText,
    youthFeeText,
    reason,
  })
  const dirty = !savedBanner && current !== baseline
  useUnsavedGuard(dirty, leave)

  const annualMinor = parseEtbMinor(annualFeeText)
  const youthMinor = parseEtbMinor(youthFeeText)
  const annualValid = annualMinor !== null && annualMinor > 0
  const youthValid = youthMinor !== null && youthMinor > 0
  const noteValid = membershipNote.trim().length <= 500
  const reasonValid = reason.trim().length >= 5 && reason.trim().length <= 500

  const annualErr = !annualValid && (submitted || !!touched.annual)
  const youthErr = !youthValid && (submitted || !!touched.youth)
  const noteErr = !noteValid && (submitted || !!touched.note)
  const reasonErr = !reasonValid && (submitted || !!touched.reason)
  const describe = (hintId: string, errId: string, show: boolean) => (show ? `${hintId} ${errId}` : hintId)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (flight.current) return
    setSubmitted(true)
    setFormError(null)
    setStaleConflict(false)
    setSavedBanner(false)

    if (!annualValid) {
      setFormError(c.feeInvalid)
      document.getElementById('settings-annual-fee')?.focus({ preventScroll: true })
      return
    }
    if (!youthValid) {
      setFormError(c.feeInvalid)
      document.getElementById('settings-youth-fee')?.focus({ preventScroll: true })
      return
    }
    if (!noteValid) {
      setFormError(c.membershipNoteInvalid)
      document.getElementById('settings-membership-note')?.focus({ preventScroll: true })
      return
    }
    if (!reasonValid) {
      setFormError(c.reasonInvalid)
      document.getElementById('settings-reason')?.focus({ preventScroll: true })
      return
    }

    const body = {
      version: savedVersion,
      vmReviewMode,
      membershipRenewalEnabled,
      membershipNote: membershipNote.trim(),
      feesEnabled,
      annualFeeMinor: annualMinor!,
      youthFeeMinor: youthMinor!,
      feeRequiredBeforeApproval,
      assignmentConflictPolicy,
      reason: reason.trim(),
    }
    const payload = JSON.stringify(body)
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }

    flight.current = true
    setBusy(true)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const res = await settingsService.update(
        validateSettingsUpdate({ ...body, idempotencyKey: operation.current.key }),
        controller.signal,
      )
      if (!controller.signal.aborted) {
        leave.current = true
        setSavedVersion(res.settings.version)
        setSavedAt(res.settings.updatedAt)
        setSavedHistory(res.history)
        setReason('')
        setSubmitted(false)
        setTouched({})
        setSavedBanner(true)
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

  return (
    <div className="membership-stack">
      <div className="membership-notice" role="note">
        <h2>{c.provisionalTitle}</h2>
        <p>{c.provisionalBody}</p>
      </div>

      {savedBanner && (
        <section className="application-card membership-saved" role="status">
          <h2 ref={heading} tabIndex={-1}>{c.savedHeading}</h2>
          <p>{c.savedBody}</p>
          <div className="review-actions">
            <a className="primary action-link" href="/audit">{c.openAudit}</a>
          </div>
        </section>
      )}

      <section className="application-card" aria-labelledby="settings-form-heading">
        <div className="directory-toolbar activity-detail-toolbar">
          <h2 id="settings-form-heading">{c.title}</h2>
          <p className="field-hint">
            {c.versionLabel} {savedVersion} · {c.updatedLabel}: <time dateTime={savedAt}>{projectDate(savedAt, locale)}</time>
          </p>
        </div>

        {formError === '__session__' ? <SessionNotice /> : formError && (
          <div className="feedback error" role="alert">
            <p>{formError}</p>
            {staleConflict && (
              <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>
            )}
          </div>
        )}

        <form noValidate method="POST" onSubmit={e => void onSubmit(e)} aria-labelledby="settings-form-heading">
          <fieldset className="membership-category-fieldset">
            <legend>{c.p02Legend}</legend>
            <div className="membership-radio-grid">
              {vmReviewModes.map(mode => {
                const selected = vmReviewMode === mode
                return (
                  <label key={mode} htmlFor={`settings-vm-${mode}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                    <input
                      id={`settings-vm-${mode}`}
                      type="radio"
                      name="vmReviewMode"
                      value={mode}
                      checked={selected}
                      onChange={() => { setVmReviewMode(mode); setSavedBanner(false); setFormError(null) }}
                    />
                    <span className="membership-radio-copy">
                      <strong>{c[mode]}</strong>
                      <span className="field-hint">{c[`${mode}Help` as keyof typeof c]}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset className="membership-category-fieldset">
            <legend>{c.conflictLegend}</legend>
            <div className="membership-radio-grid">
              {conflictPolicies.map(pol => {
                const selected = assignmentConflictPolicy === pol
                return (
                  <label key={pol} htmlFor={`settings-conflict-${pol}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                    <input
                      id={`settings-conflict-${pol}`}
                      type="radio"
                      name="assignmentConflictPolicy"
                      value={pol}
                      checked={selected}
                      onChange={() => { setConflictPolicy(pol); setSavedBanner(false); setFormError(null) }}
                    />
                    <span className="membership-radio-copy">
                      <strong>{c[pol]}</strong>
                      <span className="field-hint">{c[`${pol}Help` as keyof typeof c]}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <h3>{c.p04Heading}</h3>
          <div className="field finance-ack-field">
            <label htmlFor="settings-renewal" className="finance-ack-label">
              <input
                id="settings-renewal"
                type="checkbox"
                checked={membershipRenewalEnabled}
                onChange={e => { setRenewalEnabled(e.target.checked); setSavedBanner(false) }}
              />
              <span>{c.renewalEnabledLabel}</span>
            </label>
          </div>
          <div className="field">
            <label htmlFor="settings-membership-note">{c.membershipNoteLabel}</label>
            <span id="settings-membership-note-help" className="field-hint">{c.membershipNoteHelp}</span>
            <textarea
              id="settings-membership-note"
              rows={2}
              maxLength={500}
              value={membershipNote}
              aria-invalid={noteErr ? 'true' : 'false'}
              aria-describedby={describe('settings-membership-note-help', 'settings-membership-note-error', noteErr)}
              onBlur={() => setTouched(p => ({ ...p, note: true }))}
              onChange={e => { setMembershipNote(e.target.value); setSavedBanner(false); setFormError(null) }}
            />
            {noteErr && <span id="settings-membership-note-error" className="field-error">{c.membershipNoteInvalid}</span>}
          </div>

          <h3>{c.p08Heading}</h3>
          <div className="field finance-ack-field">
            <label htmlFor="settings-fees-enabled" className="finance-ack-label">
              <input
                id="settings-fees-enabled"
                type="checkbox"
                checked={feesEnabled}
                onChange={e => { setFeesEnabled(e.target.checked); setSavedBanner(false) }}
              />
              <span>{c.feesEnabledLabel}</span>
            </label>
          </div>
          <div className="field finance-ack-field">
            <label htmlFor="settings-fee-required" className="finance-ack-label">
              <input
                id="settings-fee-required"
                type="checkbox"
                checked={feeRequiredBeforeApproval}
                onChange={e => { setFeeRequired(e.target.checked); setSavedBanner(false) }}
              />
              <span>{c.feeRequiredLabel}</span>
            </label>
          </div>
          <div className="finance-form-grid">
            <div className="field">
              <label htmlFor="settings-annual-fee">{c.annualFeeLabel} <span aria-hidden="true">*</span></label>
              <span id="settings-annual-fee-help" className="field-hint">{c.feeHelp}</span>
              <input
                id="settings-annual-fee"
                type="text"
                inputMode="decimal"
                autoCorrect="off"
                spellCheck={false}
                value={annualFeeText}
                aria-invalid={annualErr ? 'true' : 'false'}
                aria-describedby={describe('settings-annual-fee-help', 'settings-annual-fee-error', annualErr)}
                onBlur={() => setTouched(p => ({ ...p, annual: true }))}
                onChange={e => { setAnnualFeeText(e.target.value); setSavedBanner(false); setFormError(null) }}
              />
              {annualErr && <span id="settings-annual-fee-error" className="field-error">{c.feeInvalid}</span>}
            </div>
            <div className="field">
              <label htmlFor="settings-youth-fee">{c.youthFeeLabel} <span aria-hidden="true">*</span></label>
              <span id="settings-youth-fee-help" className="field-hint">{c.feeHelp}</span>
              <input
                id="settings-youth-fee"
                type="text"
                inputMode="decimal"
                autoCorrect="off"
                spellCheck={false}
                value={youthFeeText}
                aria-invalid={youthErr ? 'true' : 'false'}
                aria-describedby={describe('settings-youth-fee-help', 'settings-youth-fee-error', youthErr)}
                onBlur={() => setTouched(p => ({ ...p, youth: true }))}
                onChange={e => { setYouthFeeText(e.target.value); setSavedBanner(false); setFormError(null) }}
              />
              {youthErr && <span id="settings-youth-fee-error" className="field-error">{c.feeInvalid}</span>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="settings-reason">{c.reasonLabel} <span aria-hidden="true">*</span></label>
            <span id="settings-reason-help" className="field-hint">{c.reasonHelp}</span>
            <textarea
              id="settings-reason"
              rows={2}
              maxLength={500}
              required
              value={reason}
              aria-invalid={reasonErr ? 'true' : 'false'}
              aria-describedby={describe('settings-reason-help', 'settings-reason-error', reasonErr)}
              onBlur={() => setTouched(p => ({ ...p, reason: true }))}
              onChange={e => { setReason(e.target.value); setSavedBanner(false); setFormError(null) }}
            />
            {reasonErr && <span id="settings-reason-error" className="field-error">{c.reasonInvalid}</span>}
          </div>

          <div className="review-actions">
            <a className="secondary action-link" href="/audit">{c.openAudit}</a>
            <Button className="primary" type="submit" disabled={busy}>
              {busy ? c.savingButton : c.saveButton}
            </Button>
          </div>
        </form>
      </section>

      <section className="application-card project-sections">
        <Accordion
          id="settings-history"
          label={`${c.historyHeading} (${new Intl.NumberFormat(locale).format(savedHistory.length)})`}
          initialOpen
          scrollable
        >
          {savedHistory.length ? (
            <ul className="project-history-list review-history">
              {savedHistory.map(h => (
                <li key={h.id}>
                  <div className="project-history-head">
                    <div><strong>{h.actorName}</strong> · <span>{h.summary}</span></div>
                    <time dateTime={h.at}>{projectDate(h.at, locale)}</time>
                  </div>
                  <p>{h.reason}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">{c.noHistory}</p>
          )}
        </Accordion>
      </section>
      <p className="workspace-footnote">{c.footnote}</p>
    </div>
  )
}
