import { useCallback, useRef, useState, type FormEvent } from 'react'
import { evaluationService } from '@evaluations-adapter'
import { ArrowClockwiseIcon } from '@phosphor-icons/react'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canReadEvaluations,
  canSubmitEvaluation,
  evaluationDecisions,
  validateReviewEvaluationInput,
  type EvaluationDecision,
  type EvaluationDetailSnapshot,
} from '../../services/contracts/evaluations'
import { projectDate } from '../projects/Projects'
import { evaluationsCopy } from './copy'

export function EvaluationDetail({ evaluationId }: { evaluationId: string }) {
  const { locale, t } = useLocale()
  const c = evaluationsCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback(
    (signal: AbortSignal) => evaluationService.getEvaluationDetail(evaluationId, signal),
    [evaluationId],
  )
  const { data, busy, error, load } = useOrganizationSession<EvaluationDetailSnapshot>(loader, canReadEvaluations)
  const [notice, setNotice] = useState<string | null>(null)

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="eval-detail-heading">
      <a className="text-link" href="/performance-evaluations">{c.backEvaluations}</a>

      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="eval-detail-heading">{data ? `${c.detailTitle}: ${data.evaluation.taskTitle}` : c.detailTitle}</h1>
          <p className="form-subtitle">{c.detailIntro}</p>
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
                <h2>{data.evaluation.volunteerName}</h2>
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
              </div>
              <Button id="eval-detail-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>
            <dl className="supervised-task-meta">
              <div><dt>{c.projectLabel}</dt><dd>{data.evaluation.projectName}</dd></div>
              <div><dt>{c.deptLabel}</dt><dd>{data.evaluation.departmentName}</dd></div>
              <div><dt>{c.ratingCol}</dt><dd><strong>{number(data.evaluation.overallRating)} / 10</strong></dd></div>
              <div><dt>{c.versionCol}</dt><dd>v{number(data.evaluation.currentVersion)}</dd></div>
            </dl>
            {data.evaluation.status === 'RETURNED_FOR_REVISION' && canSubmitEvaluation(data.identity, data.evaluation.supervisorId) && (
              <div className="review-actions">
                <a className="primary action-link" href={`/task-assignments/${encodeURIComponent(data.evaluation.taskAssignmentId)}/evaluations`}>
                  {c.openSubmitLink}
                </a>
              </div>
            )}
          </section>

          {data.canConfirm && (
            <ConfirmEvaluationForm
              key={`${data.evaluation.id}:${data.evaluation.currentVersion}`}
              evaluationId={data.evaluation.id}
              onSaved={async message => {
                setNotice(message)
                await load()
              }}
            />
          )}

          <section className="application-card area-directory">
            <h2>{c.historyHeading}</h2>
            <ul className="supervised-task-list">
              {data.evaluation.versions.map(v => {
                const versionReviews = data.evaluation.reviews.filter(r => r.versionId === v.id)
                return (
                  <li key={v.id} className="supervised-task-card">
                    <div className="supervised-task-head">
                      <div className="supervised-task-title-wrap">
                        <h3 className="supervised-task-title">v{number(v.version)} · {number(v.overallRating)} / 10</h3>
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
            <p className="workspace-footnote">{c.detailFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}

function ConfirmEvaluationForm({
  evaluationId,
  onSaved,
}: {
  evaluationId: string
  onSaved: (message: string) => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = evaluationsCopy[locale]
  const [decision, setDecision] = useState<EvaluationDecision>('CONFIRMED')
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (decision === 'RETURNED_FOR_REVISION' && notes.trim().length < 5) {
      setFormError(c.reviewNotesInvalid)
      document.getElementById('eval-confirm-notes')?.focus({ preventScroll: true })
      return
    }
    const body = { evaluationId, decision, notes: notes.trim() || null }
    const payload = JSON.stringify(body)
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }
    setBusy(true)
    try {
      const validated = validateReviewEvaluationInput({ ...body, idempotencyKey: operation.current.key })
      await evaluationService.reviewEvaluation(validated)
      await onSaved(c.savedReview)
    } catch (err) {
      setFormError(t(organizationError(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="application-card" aria-labelledby="eval-confirm-heading">
      <h2 id="eval-confirm-heading">{c.confirmHeading}</h2>
      {formError && <div className="feedback error" role="alert"><p>{formError}</p></div>}
      <form noValidate onSubmit={e => void onSubmit(e)}>
        <fieldset className="membership-category-fieldset">
          <legend>{c.confirmDecisionLegend}</legend>
          <div className="membership-radio-grid">
            {evaluationDecisions.map(d => (
              <label key={d} htmlFor={`eval-confirm-${d}`} className={`membership-radio-card${decision === d ? ' is-selected' : ''}`}>
                <input id={`eval-confirm-${d}`} type="radio" name="confirmDecision" value={d} checked={decision === d} onChange={() => setDecision(d)} />
                <span className="membership-radio-copy">
                  <strong>{d === 'CONFIRMED' ? c.confirmAction : c.returnAction}</strong>
                  <span className="field-hint">{d === 'CONFIRMED' ? c.confirmActionHelp : c.returnActionHelp}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="eval-confirm-notes">{c.reviewNotesLabel}</label>
          <textarea id="eval-confirm-notes" rows={2} maxLength={3000} value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
        <div className="review-actions">
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.saving : c.saveConfirmButton}
          </Button>
        </div>
      </form>
    </section>
  )
}
