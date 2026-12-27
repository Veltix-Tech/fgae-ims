import { useCallback, useRef, useState, type FormEvent } from 'react'
import { evaluationService } from '@evaluations-adapter'
import { ArrowClockwiseIcon } from '@phosphor-icons/react'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  canReadEvaluations,
  validateSubmitEvaluationInput,
  type EvaluationRecord,
  type EvaluationSubmissionContextSnapshot,
} from '../../services/contracts/evaluations'
import { projectDate } from '../projects/Projects'
import { evaluationsCopy } from './copy'

const ratings = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const

export function EvaluationSubmit({ taskAssignmentId }: { taskAssignmentId: string }) {
  const { locale, t } = useLocale()
  const c = evaluationsCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback(
    (signal: AbortSignal) => evaluationService.getAssignmentEvaluationContext(taskAssignmentId, signal),
    [taskAssignmentId],
  )
  const { data, busy, error, load } = useOrganizationSession<EvaluationSubmissionContextSnapshot>(loader, canReadEvaluations)
  const [notice, setNotice] = useState<string | null>(null)

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="eval-submit-heading">
      <a className="text-link" href="/performance-evaluations">{c.backEvaluations}</a>

      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="eval-submit-heading">{data ? `${c.submitEvalTitle}: ${data.assignment.taskTitle}` : c.submitEvalTitle}</h1>
          <p className="form-subtitle">{c.submitEvalIntro}</p>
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
            <p>{t(error === 'orgNotFound' ? 'recordNotFound' : error)}</p>
            <Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button>
          </div>
        )
      )}

      {!error && data && (
        <div className="membership-stack">
          {notice && <div className="membership-banner" data-tone="ok" role="status"><p>{notice}</p></div>}

          <section className="application-card area-directory">
            <div className="task-summary-toolbar">
              <div className="task-progress-head">
                <h2>{data.assignment.volunteerName}</h2>
                {data.evaluation && (
                  <span
                    className="facility-status"
                    data-state={
                      data.evaluation.status === 'CONFIRMED'
                        ? 'APPROVED'
                        : data.evaluation.status === 'RETURNED_FOR_REVISION'
                          ? 'RETURNED'
                          : 'PENDING'
                    }
                  >
                    <span aria-hidden="true" />{c[data.evaluation.status]}
                  </span>
                )}
              </div>
              <Button id="eval-ctx-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>
            <dl className="supervised-task-meta">
              <div><dt>{c.projectLabel}</dt><dd>{data.assignment.projectName}</dd></div>
              <div><dt>{c.deptLabel}</dt><dd>{data.assignment.departmentName}</dd></div>
              <div><dt>{c.volunteerLabel}</dt><dd>{data.assignment.volunteerName}</dd></div>
              <div><dt>{c.progressLabel}</dt><dd>{number(data.assignment.latestProgressPercent)}%</dd></div>
            </dl>
          </section>

          {data.evaluation && !data.canSubmit && (
            <div className="eval-notice" role="status">
              {data.evaluation.status === 'CONFIRMED'
                ? c.confirmedNotice
                : data.evaluation.status === 'PENDING_CONFIRMATION'
                  ? c.pendingNotice
                  : c.readOnlyNotice}
            </div>
          )}

          {data.canSubmit && (
            <EvaluationForm
              key={`${data.assignment.id}:${data.evaluation?.currentVersion ?? 0}`}
              taskAssignmentId={data.assignment.id}
              existing={data.evaluation}
              onSaved={async message => {
                setNotice(message)
                await load()
              }}
            />
          )}

          <section className="application-card area-directory">
            <h2>{c.historyHeading}</h2>
            {data.evaluation ? (
              <ul className="supervised-task-list">
                {data.evaluation.versions.map(v => {
                  const versionReviews = data.evaluation!.reviews.filter(r => r.versionId === v.id)
                  return (
                    <li key={v.id} className="supervised-task-card">
                      <div className="supervised-task-head">
                        <div className="supervised-task-title-wrap">
                          <h3 className="supervised-task-title">
                            v{number(v.version)} · {number(v.overallRating)} / 10
                          </h3>
                          <p className="supervised-task-sub">
                            {c.submittedByLabel}: {v.createdByName} · <time dateTime={v.submittedAt}>{projectDate(v.submittedAt, locale)}</time>
                          </p>
                        </div>
                      </div>
                      <div className="supervised-task-details">
                        <div className="supervised-task-detail-row">
                          <span className="supervised-task-detail-label">{c.feedbackLabel}</span>
                          <p className="supervised-task-detail-value">{v.feedback}</p>
                        </div>
                        {v.strengths && (
                          <div className="supervised-task-detail-row">
                            <span className="supervised-task-detail-label">{c.strengthsHeading}</span>
                            <p className="supervised-task-detail-value">{v.strengths}</p>
                          </div>
                        )}
                        {v.areasForImprovement && (
                          <div className="supervised-task-detail-row">
                            <span className="supervised-task-detail-label">{c.improvementsHeading}</span>
                            <p className="supervised-task-detail-value">{v.areasForImprovement}</p>
                          </div>
                        )}
                      </div>
                      {versionReviews.length > 0 && (
                        <div className="supervised-eligible-panel">
                          <h4 className="supervised-eligible-title">{c.reviewerNotesHeading}</h4>
                          <dl className="supervised-eligible-list">
                            {versionReviews.map(r => (
                              <div key={r.id} className="supervised-eligible-item">
                                <dt>
                                  <span>{r.reviewerName}</span>
                                  <span className="facility-status" data-state={r.decision === 'CONFIRMED' ? 'APPROVED' : 'RETURNED'}>
                                    <span aria-hidden="true" />{c[r.decision]}
                                  </span>
                                </dt>
                                <dd>{r.notes ?? '—'} · <time dateTime={r.reviewedAt}>{projectDate(r.reviewedAt, locale)}</time></dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="workspace-empty">{c.noHistory}</p>
            )}
          </section>
        </div>
      )}
    </section>
  )
}

function EvaluationForm({
  taskAssignmentId,
  existing,
  onSaved,
}: {
  taskAssignmentId: string
  existing: EvaluationRecord | null
  onSaved: (message: string) => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = evaluationsCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const [overallRating, setRating] = useState<number>(existing?.overallRating ?? 8)
  const [feedback, setFeedback] = useState(existing?.feedback ?? '')
  const [strengths, setStrengths] = useState(existing?.strengths ?? '')
  const [areasForImprovement, setImprovements] = useState(existing?.areasForImprovement ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)

  const dirty =
    feedback !== (existing?.feedback ?? '') ||
    strengths !== (existing?.strengths ?? '') ||
    areasForImprovement !== (existing?.areasForImprovement ?? '') ||
    overallRating !== (existing?.overallRating ?? 8)
  useUnsavedGuard(dirty, leave)

  const feedbackValid = feedback.trim().length >= 10 && feedback.trim().length <= 5000

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (!ratings.includes(overallRating as typeof ratings[number])) {
      setFormError(c.ratingInvalid)
      return
    }
    if (!feedbackValid) {
      setFormError(c.feedbackInvalid)
      document.getElementById('eval-feedback')?.focus({ preventScroll: true })
      return
    }
    const body = {
      taskAssignmentId,
      overallRating,
      feedback: feedback.trim(),
      strengths: strengths.trim() || null,
      areasForImprovement: areasForImprovement.trim() || null,
    }
    const payload = JSON.stringify(body)
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }
    setBusy(true)
    try {
      const validated = validateSubmitEvaluationInput({ ...body, idempotencyKey: operation.current.key })
      await evaluationService.submitEvaluation(validated)
      leave.current = true
      await onSaved(c.savedEval)
    } catch (err) {
      setFormError(t(organizationError(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="application-card" aria-labelledby="eval-form-heading">
      <h2 id="eval-form-heading">{existing ? c.revisedFormHeading : c.formHeading}</h2>
      {existing?.status === 'RETURNED_FOR_REVISION' && (
        <div className="eval-notice eval-form-notice" role="note">
          {c.returnedNotice}
        </div>
      )}
      {formError && <div className="feedback error" role="alert"><p>{formError}</p></div>}
      <form noValidate onSubmit={e => void onSubmit(e)}>
        <fieldset className="membership-category-fieldset">
          <legend>{c.ratingLegend}</legend>
          <div className="eval-rating-grid">
            {ratings.map(r => {
              const selected = overallRating === r
              return (
                <label key={r} htmlFor={`eval-rating-${r}`} className={`eval-rating-pill${selected ? ' is-selected' : ''}`}>
                  <input id={`eval-rating-${r}`} type="radio" name="overallRating" value={r} checked={selected} onChange={() => setRating(r)} />
                  <span>{number(r)}</span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor="eval-feedback">{c.feedbackLabel} <span aria-hidden="true">*</span></label>
          <span id="eval-feedback-help" className="field-hint">{c.feedbackHelp}</span>
          <textarea
            id="eval-feedback"
            rows={3}
            maxLength={5000}
            value={feedback}
            aria-invalid={submitted && !feedbackValid ? 'true' : 'false'}
            aria-describedby={submitted && !feedbackValid ? 'eval-feedback-help eval-feedback-err' : 'eval-feedback-help'}
            onChange={e => setFeedback(e.target.value)}
          />
          {submitted && !feedbackValid && <span id="eval-feedback-err" className="field-error">{c.feedbackInvalid}</span>}
        </div>

        <div className="finance-form-grid">
          <div className="field">
            <label htmlFor="eval-strengths">{c.strengthsLabel}</label>
            <textarea id="eval-strengths" rows={2} maxLength={3000} value={strengths} onChange={e => setStrengths(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="eval-improvements">{c.improvementsLabel}</label>
            <textarea id="eval-improvements" rows={2} maxLength={3000} value={areasForImprovement} onChange={e => setImprovements(e.target.value)} />
          </div>
        </div>

        <div className="review-actions">
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.saving : existing ? c.submitRevisedButton : c.submitButton}
          </Button>
        </div>
      </form>
    </section>
  )
}
