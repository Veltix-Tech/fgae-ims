import { useCallback, useRef, useState, type FormEvent } from 'react'
import { taskWorkflowService } from '@task-workflow-adapter'
import { ArrowClockwiseIcon, FileArrowUpIcon, PaperclipIcon } from '@phosphor-icons/react'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  allowedEvidenceTypes,
  canReadTaskWorkflow,
  maxEvidenceBytes,
  taskProgressDecisions,
  validateReviewTaskProgressInput,
  validateTaskProgressInput,
  type TaskProgressDecision,
  type TaskProgressSnapshot,
  type TaskProgressSubmissionRecord,
} from '../../services/contracts/task-workflow'
import { projectDate } from '../projects/Projects'
import { taskWorkflowCopy } from './workflowCopy'

export function TaskProgress({ taskAssignmentId }: { taskAssignmentId: string }) {
  const { locale, t } = useLocale()
  const c = taskWorkflowCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback(
    (signal: AbortSignal) => taskWorkflowService.listTaskProgress(taskAssignmentId, signal),
    [taskAssignmentId],
  )
  const { data, busy, error, load } = useOrganizationSession<TaskProgressSnapshot>(loader, canReadTaskWorkflow)
  const [notice, setNotice] = useState<string | null>(null)

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="task-progress-heading">
      <a className="text-link" href="/task-assignments">{c.backTaskAssignments}</a>

      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="task-progress-heading">{data ? `${c.progressTitle}: ${data.assignment.taskTitle}` : c.progressTitle}</h1>
          <p className="form-subtitle">{c.progressIntro}</p>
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
                <span className="facility-status" data-state={data.assignment.status === 'COMPLETED' ? 'APPROVED' : data.assignment.status === 'IN_PROGRESS' ? 'SUBMITTED' : 'PENDING'}>
                  <span aria-hidden="true" />{c[data.assignment.status]}
                </span>
              </div>
              <Button id="tprog-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>
            <dl className="supervised-task-meta">
              <div><dt>{c.projectLabel}</dt><dd>{data.assignment.projectName}</dd></div>
              <div><dt>{c.deptLabel}</dt><dd>{data.assignment.departmentName}</dd></div>
              <div><dt>{c.branchLabel}</dt><dd>{data.assignment.branchName}</dd></div>
              <div>
                <dt>{c.latestProgressLabel}</dt>
                <dd>
                  <span className="task-progress-inline">
                    <span className="task-progress-track" aria-hidden="true">
                      <span className="task-progress-fill" style={{ width: `${data.assignment.latestProgressPercent}%` }} />
                    </span>
                    <span>{number(data.assignment.latestProgressPercent)}%</span>
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          {data.canSubmit && (
            <SubmitProgressForm
              key={`${data.assignment.id}:${data.submissions.length}`}
              taskAssignmentId={data.assignment.id}
              defaultPercent={data.assignment.latestProgressPercent}
              onSaved={async message => {
                setNotice(message)
                await load()
              }}
            />
          )}

          <section className="application-card area-directory">
            <h2>{c.submissionsHeading} <span className="application-count">{number(data.submissions.length)}</span></h2>
            {data.submissions.length ? (
              <ul className="supervised-task-list">
                {data.submissions.map(sub => (
                  <SubmissionCard
                    key={sub.id}
                    submission={sub}
                    canReview={data.canReview && sub.status === 'SUBMITTED'}
                    onReviewed={async message => {
                      setNotice(message)
                      await load()
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p className="workspace-empty">{c.noSubmissions}</p>
            )}
            <p className="workspace-footnote">{c.progressFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}

function SubmitProgressForm({
  taskAssignmentId,
  defaultPercent,
  onSaved,
}: {
  taskAssignmentId: string
  defaultPercent: number
  onSaved: (message: string) => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = taskWorkflowCopy[locale]
  const [percent, setPercent] = useState(String(defaultPercent))
  const [description, setDescription] = useState('')
  const [workCompleted, setWorkCompleted] = useState('')
  const [challenges, setChallenges] = useState('')
  const [file, setFile] = useState<{ originalName: string; mediaType: string; byteSize: number } | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)

  const dirty = description.trim().length > 0 || workCompleted.trim().length > 0 || challenges.trim().length > 0 || !!file
  useUnsavedGuard(dirty, leave)

  const parsedPercent = Number(percent)
  const percentValid = /^\d+$/.test(percent.trim()) && Number.isInteger(parsedPercent) && parsedPercent >= 0 && parsedPercent <= 100
  const descValid = description.trim().length >= 3 && description.trim().length <= 5000

  function onFileChange() {
    setFileError(null)
    const selected = fileRef.current?.files?.[0]
    if (!selected) return
    if (!allowedEvidenceTypes.has(selected.type)) {
      setFileError(c.fileTypeInvalid)
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    if (selected.size <= 0 || selected.size > maxEvidenceBytes) {
      setFileError(c.fileSizeInvalid)
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setFile({ originalName: selected.name, mediaType: selected.type, byteSize: selected.size })
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (!percentValid) { setFormError(c.percentInvalid); document.getElementById('tprog-percent')?.focus({ preventScroll: true }); return }
    if (!descValid) { setFormError(c.descriptionInvalid); document.getElementById('tprog-desc')?.focus({ preventScroll: true }); return }
    if (fileError) { setFormError(fileError); return }

    const body = {
      taskAssignmentId,
      progressPercent: parsedPercent,
      description: description.trim(),
      workCompleted: workCompleted.trim() || null,
      challenges: challenges.trim() || null,
      evidence: file,
    }
    const payload = JSON.stringify(body)
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }
    setBusy(true)
    try {
      const validated = validateTaskProgressInput({ ...body, idempotencyKey: operation.current.key })
      await taskWorkflowService.submitTaskProgress(validated)
      leave.current = true
      await onSaved(c.savedProgress)
    } catch (err) {
      setFormError(t(organizationError(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="application-card" aria-labelledby="tprog-form-heading">
      <h2 id="tprog-form-heading">{c.submitHeading}</h2>
      {formError && <div className="feedback error" role="alert"><p>{formError}</p></div>}
      <form noValidate onSubmit={e => void onSubmit(e)}>
        <div className="finance-form-grid">
          <div className="field">
            <label htmlFor="tprog-percent">{c.percentLabel} <span aria-hidden="true">*</span></label>
            <input
              id="tprog-percent"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={percent}
              aria-invalid={submitted && !percentValid ? 'true' : 'false'}
              aria-describedby={submitted && !percentValid ? 'tprog-percent-err' : undefined}
              onChange={e => setPercent(e.target.value)}
            />
            {submitted && !percentValid && <span id="tprog-percent-err" className="field-error">{c.percentInvalid}</span>}
          </div>
          <div className="field">
            <label htmlFor="tprog-evidence">{c.evidenceLabel}</label>
            <div className="file-upload-control">
              <input
                ref={fileRef}
                id="tprog-evidence"
                type="file"
                className="sr-only"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={onFileChange}
              />
              <Button className="secondary file-upload-trigger" type="button" onClick={() => fileRef.current?.click()}>
                <FileArrowUpIcon size={18} aria-hidden="true" />
                <span>{c.chooseFile}</span>
              </Button>
              {file ? (
                <>
                  <span className="file-upload-hint">{file.originalName} ({Math.max(1, Math.round(file.byteSize / 1024))} KB)</span>
                  <Button className="text-button" type="button" onClick={() => { setFile(null); setFileError(null); if (fileRef.current) fileRef.current.value = '' }}>{c.clearFile}</Button>
                </>
              ) : (
                <span className="field-hint file-upload-hint">{c.evidenceHelp}</span>
              )}
            </div>
            {fileError && <span className="field-error">{fileError}</span>}
          </div>
        </div>

        <div className="field">
          <label htmlFor="tprog-desc">{c.descriptionLabel} <span aria-hidden="true">*</span></label>
          <textarea
            id="tprog-desc"
            rows={3}
            maxLength={5000}
            value={description}
            aria-invalid={submitted && !descValid ? 'true' : 'false'}
            aria-describedby={submitted && !descValid ? 'tprog-desc-err' : undefined}
            onChange={e => setDescription(e.target.value)}
          />
          {submitted && !descValid && <span id="tprog-desc-err" className="field-error">{c.descriptionInvalid}</span>}
        </div>

        <div className="finance-form-grid">
          <div className="field">
            <label htmlFor="tprog-work">{c.workCompletedLabel}</label>
            <textarea id="tprog-work" rows={2} maxLength={5000} value={workCompleted} onChange={e => setWorkCompleted(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="tprog-challenges">{c.challengesLabel}</label>
            <textarea id="tprog-challenges" rows={2} maxLength={5000} value={challenges} onChange={e => setChallenges(e.target.value)} />
          </div>
        </div>

        <div className="review-actions">
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.saving : c.submitProgressButton}
          </Button>
        </div>
      </form>
    </section>
  )
}

function SubmissionCard({
  submission,
  canReview,
  onReviewed,
}: {
  submission: TaskProgressSubmissionRecord
  canReview: boolean
  onReviewed: (message: string) => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = taskWorkflowCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const [decision, setDecision] = useState<TaskProgressDecision>('APPROVED')
  const [notes, setNotes] = useState('')
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onReview(event: FormEvent) {
    event.preventDefault()
    setReviewError(null)
    if (decision === 'REVISION_REQUESTED' && notes.trim().length < 5) {
      setReviewError(c.reviewNotesRequired)
      document.getElementById(`rev-notes-${submission.id}`)?.focus({ preventScroll: true })
      return
    }
    setBusy(true)
    try {
      const validated = validateReviewTaskProgressInput({
        submissionId: submission.id,
        decision,
        notes: notes.trim() || null,
        idempotencyKey: crypto.randomUUID(),
      })
      await taskWorkflowService.reviewTaskProgress(validated)
      await onReviewed(c.savedReview)
    } catch (err) {
      setReviewError(t(organizationError(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="supervised-task-card">
      <div className="supervised-task-head">
        <div className="supervised-task-title-wrap">
          <h3 className="supervised-task-title">{number(submission.progressPercent)}% · {c.submittedByLabel}: {submission.submittedByName}</h3>
          <p className="supervised-task-sub"><time dateTime={submission.submittedAt}>{projectDate(submission.submittedAt, locale)}</time></p>
        </div>
        <span className="facility-status" data-state={submission.status === 'APPROVED' ? 'APPROVED' : submission.status === 'REVISION_REQUESTED' ? 'RETURNED' : 'SUBMITTED'}>
          <span aria-hidden="true" />{c[`status${submission.status}` as const]}
        </span>
      </div>

      <div className="supervised-task-details">
        <div className="supervised-task-detail-row">
          <span className="supervised-task-detail-label">{c.descriptionLabel}</span>
          <p className="supervised-task-detail-value">{submission.description}</p>
        </div>
        {submission.workCompleted && (
          <div className="supervised-task-detail-row">
            <span className="supervised-task-detail-label">{c.workCompletedHeading}</span>
            <p className="supervised-task-detail-value">{submission.workCompleted}</p>
          </div>
        )}
        {submission.challenges && (
          <div className="supervised-task-detail-row">
            <span className="supervised-task-detail-label">{c.challengesHeading}</span>
            <p className="supervised-task-detail-value">{submission.challenges}</p>
          </div>
        )}
      </div>

      {submission.evidence.length > 0 && (
        <div className="supervised-task-detail-row">
          <span className="supervised-task-detail-label">{c.evidenceHeading}</span>
          <ul className="task-evidence-list">
            {submission.evidence.map(ev => (
              <li key={ev.id}>
                <PaperclipIcon size={15} aria-hidden="true" />
                <span>{ev.originalName}</span>
                <span className="field-hint">({Math.max(1, Math.round(ev.byteSize / 1024))} KB)</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {submission.reviews.length > 0 && (
        <div className="supervised-eligible-panel">
          <h4 className="supervised-eligible-title">{c.reviewsHeading}</h4>
          <dl className="supervised-eligible-list">
            {submission.reviews.map(r => (
              <div key={r.id} className="supervised-eligible-item">
                <dt>
                  <span>{r.reviewerName}</span>
                  <span className="facility-status" data-state={r.decision === 'APPROVED' ? 'APPROVED' : 'RETURNED'}>
                    <span aria-hidden="true" />{c[`status${r.decision}` as const]}
                  </span>
                </dt>
                <dd>{r.notes ?? '—'} · <time dateTime={r.reviewedAt}>{projectDate(r.reviewedAt, locale)}</time></dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {canReview && (
        <form className="supervised-eligible-panel" noValidate onSubmit={e => void onReview(e)}>
          <h4 className="supervised-eligible-title">{c.reviewHeading}</h4>
          {reviewError && <div className="feedback error" role="alert"><p>{reviewError}</p></div>}
          <fieldset className="membership-category-fieldset">
            <legend>{c.decisionLegend}</legend>
            <div className="membership-radio-grid">
              {taskProgressDecisions.map(d => (
                <label key={d} htmlFor={`rev-${submission.id}-${d}`} className={`membership-radio-card${decision === d ? ' is-selected' : ''}`}>
                  <input id={`rev-${submission.id}-${d}`} type="radio" name={`rev-${submission.id}`} value={d} checked={decision === d} onChange={() => setDecision(d)} />
                  <span className="membership-radio-copy">
                    <strong>{c[d]}</strong>
                    <span className="field-hint">{c[`${d}Help` as keyof typeof c]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor={`rev-notes-${submission.id}`}>{c.reviewNotesLabel}</label>
            <textarea id={`rev-notes-${submission.id}`} rows={2} maxLength={3000} value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
          <div className="review-actions">
            <Button className="primary" type="submit" disabled={busy}>
              {busy ? c.saving : c.submitReviewButton}
            </Button>
          </div>
        </form>
      )}
    </li>
  )
}
