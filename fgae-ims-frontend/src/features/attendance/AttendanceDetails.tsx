import { Accordion } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { useLocale } from '../../i18n/locale'
import { projectDate } from '../projects/Projects'
import { canReadActivities } from '../../services/contracts/activities'
import { canReadAreas } from '../../services/contracts/areas'
import { canReadAssignments } from '../../services/contracts/assignments'
import { canReadProjectRecord } from '../../services/contracts/projects'
import { canReadVolunteerBranch } from '../../services/contracts/volunteers'
import type { AttendanceDetail } from '../../services/contracts/attendance'
import { AttendanceHistoryList, AttendanceInlineReviewForm, useAttendanceReview } from './AttendanceShared'
import { attendanceCopy } from './copy'

export function AttendanceDetails({
  detail,
  onUpdated,
  reload,
}: {
  detail: AttendanceDetail
  onUpdated: (next: AttendanceDetail) => void
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = attendanceCopy[locale]
  const r = detail.record
  const canVolunteer = canReadVolunteerBranch(detail.identity, { id: r.branchId, areaId: r.areaId, name: r.branchName, state: 'ACTIVE' })
  const review = useAttendanceReview({
    record: r,
    identity: detail.identity,
    onVerified: ({ record }) => onUpdated({ ...detail, record }),
  })
  const errorMessage = review.reviewErrorMessage(locale, t)

  return <>
    <section className="application-card">
      <div className="directory-toolbar activity-detail-toolbar">
        <div className="directory-toolbar-heading">
          <div className="project-heading">
            <h2>{r.volunteerName} — {r.activityTitle}</h2>
            <span className="facility-status" data-state={r.verification}><span aria-hidden="true" />{c[r.verification]}</span>
            <span className="workspace-badge">{c[r.attendance]}</span>
          </div>
          <p className="field-hint">{r.activityCode} · {projectDate(r.date, locale)} · {r.branchName}</p>
        </div>

        {(r.canReview || detail.canEdit) && (
          <div className="activity-detail-actions">
            {r.canReview && (
              <>
                <Button
                  className="primary attendance-row-btn"
                  disabled={review.saving}
                  onClick={() => review.handleDirectApprove(c.decisionSaved)}
                >
                  {review.saving && !review.actionMode ? c.savingDecision : c.approveAction}
                </Button>
                <Button
                  className="secondary attendance-row-btn"
                  disabled={review.saving}
                  aria-expanded={review.actionMode === 'REJECTED'}
                  onClick={review.handleOpenReject}
                >
                  {c.rejectAction}
                </Button>
              </>
            )}
            {detail.canEdit && (
              <a
                className={r.verification === 'REJECTED' && !r.canReview ? 'primary action-link directory-create' : 'secondary action-link'}
                href={`/attendance/${encodeURIComponent(r.id)}/edit`}
              >
                {r.verification === 'REJECTED' ? c.resubmitAction : r.verification === 'VERIFIED' ? c.correctApprovedAction : c.editRecordAction}
              </a>
            )}
          </div>
        )}
      </div>

      {review.notice && !review.actionMode && (
        <div className="feedback" role="status"><p>{review.notice}</p></div>
      )}

      {!review.actionMode && errorMessage && (
        <div id={`att-err-${r.id}`} className="feedback error" role="alert" tabIndex={-1}>
          <p>{errorMessage}</p>
          {review.err?.staleConflict && (
            <Button className="secondary" disabled={review.saving} onClick={() => void reload()}>
              {c.refresh}
            </Button>
          )}
        </div>
      )}

      <AttendanceInlineReviewForm record={r} identity={detail.identity} review={review} reload={reload} />

      {r.verification === 'REJECTED' && r.decisionReason && (
        <div className="activity-cancel-warning" role="region" aria-label={c.rejectedBannerTitle}>
          <h3>{c.rejectedBannerTitle}</h3>
          <p>{r.reviewedByName ? `${r.reviewedByName}: ` : ''}{r.decisionReason}</p>
        </div>
      )}

      <dl className="review-facts">
        <div>
          <dt>{c.volunteerLabel}</dt>
          <dd>
            {canVolunteer
              ? <a className="text-link" href={`/volunteers/${encodeURIComponent(r.volunteerId)}`}>{r.volunteerName}</a>
              : r.volunteerName}
          </dd>
        </div>
        <div>
          <dt>{c.openAssignment}</dt>
          <dd>
            {canReadAssignments(detail.identity)
              ? <a className="text-link" href={`/assignments/${encodeURIComponent(r.assignmentId)}`}>{r.activityTitle} ({r.activityCode})</a>
              : `${r.activityTitle} (${r.activityCode})`}
          </dd>
        </div>
        <div>
          <dt>{c.activityLabel}</dt>
          <dd>
            {canReadActivities(detail.identity)
              ? <a className="text-link" href={`/activities/${encodeURIComponent(r.activityId)}`}>{r.activityTitle}</a>
              : r.activityTitle}
          </dd>
        </div>
        <div>
          <dt>{c.projectLabel}</dt>
          <dd>
            {r.projectId ? (
              canReadProjectRecord(detail.identity, r.projectId)
                ? <a className="text-link" href={`/projects/${encodeURIComponent(r.projectId)}`}>{r.projectName}</a>
                : r.projectName
            ) : c.standaloneProject}
          </dd>
        </div>
        <div>
          <dt>{c.branchLabel}</dt>
          <dd>
            {canReadAreas(detail.identity) ? (
              <>
                <a className="text-link" href={`/areas/${encodeURIComponent(r.areaId)}`}>{r.areaName}</a>
                {' · '}
                <a className="text-link" href={`/branches/${encodeURIComponent(r.branchId)}`}>{r.branchName}</a>
                {r.facilityName ? ` · ${r.facilityName}` : ''}
              </>
            ) : `${r.areaName} · ${r.branchName}${r.facilityName ? ` · ${r.facilityName}` : ''}`}
          </dd>
        </div>
        <div><dt>{c.supervisorLabel}</dt><dd>{r.assignmentSupervisorName ?? c.noSupervisor}</dd></div>
        <div><dt>{c.workDateLabel}</dt><dd><time dateTime={r.date}>{projectDate(r.date, locale)}</time></dd></div>
        <div><dt>{c.timesLabel}</dt><dd>{r.checkInTime && r.checkOutTime ? `${r.checkInTime} – ${r.checkOutTime}` : c.noTimes}</dd></div>
        <div><dt>{c.attendanceCol}</dt><dd>{c[r.attendance]}</dd></div>
        <div><dt>{c.statusCol}</dt><dd>{c[r.verification]}</dd></div>
        {(r.locationState !== 'NOT_REQUESTED' || r.locationNote) && (
          <div><dt>{c.locationLabel}</dt><dd>{r.locationNote ? r.locationNote : c[`loc${r.locationState}` as const]}</dd></div>
        )}
        <div><dt>{c.evidenceLabel}</dt><dd>{r.evidence ? `${c.evidenceYes}${r.evidenceLabel ? `: ${r.evidenceLabel}` : ''}` : c.evidenceNo}</dd></div>
        <div>
          <dt>{c.reviewerLabel}</dt>
          <dd>
            {r.reviewedByName
              ? `${r.reviewedByName}${r.reviewedAt ? ` · ${projectDate(r.reviewedAt, locale)}` : ''}${r.overrideByAdmin ? ` (${c.adminOverrideTag})` : ''}`
              : c.pendingReviewer}
          </dd>
        </div>
        {r.decisionReason && <div><dt>{c.decisionReasonLabel}</dt><dd>{r.decisionReason}</dd></div>}
        {r.notes && <div className="project-description"><dt>{c.notesLabel}</dt><dd>{r.notes}</dd></div>}
      </dl>
    </section>

    <section className="application-card project-sections">
      <Accordion id="attendance-detail-history" label={c.historyHeading} initialOpen scrollable>
        <AttendanceHistoryList history={r.history} />
      </Accordion>
    </section>
  </>
}
