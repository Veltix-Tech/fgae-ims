import { Accordion } from '../../components/Accordion'
import { useLocale } from '../../i18n/locale'
import { canReadActivities } from '../../services/contracts/activities'
import { canCreateArea, canReadAreas } from '../../services/contracts/areas'
import { canManageAssignment, type AssignmentDetail } from '../../services/contracts/assignments'
import { canReadAttendance, canSubmitAttendance } from '../../services/contracts/attendance'
import { canReadProjectRecord } from '../../services/contracts/projects'
import { canReadVolunteerBranch } from '../../services/contracts/volunteers'
import { projectDate } from '../projects/Projects'
import { AssignmentHistoryList } from './AssignmentShared'
import { assignmentCopy } from './copy'

export function AssignmentDetails({ detail }: { detail: AssignmentDetail }) {
  const { locale } = useLocale()
  const c = assignmentCopy[locale]
  const r = detail.record
  const imp = detail.impact
  const canEdit = canManageAssignment(detail.identity, r.branchId) && r.state === 'ACTIVE'
  const canAtt = canReadAttendance(detail.identity)
  const canSubmitOwn = canSubmitAttendance(detail.identity) && r.state === 'ACTIVE' && (canCreateArea(detail.identity) || r.volunteerId === detail.identity.id)
  const canVolunteer = canReadVolunteerBranch(detail.identity, { id: r.branchId, areaId: r.areaId, name: r.branchName, state: 'ACTIVE' })
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const attLabel = (v: AssignmentDetail['attendance'][number]['attendance']) =>
    c[`att${v}` as const]
  const verLabel = (v: AssignmentDetail['attendance'][number]['verification']) =>
    c[`ver${v}` as const]
  const locLabel = (v: AssignmentDetail['attendance'][number]['locationState']) =>
    c[`loc${v}` as const]

  return <>
    <section className="application-card">
      <div className="directory-toolbar activity-detail-toolbar">
        <div className="directory-toolbar-heading">
          <div className="project-heading">
            <h2>{r.volunteerName} — {r.activityTitle}</h2>
            <span className="facility-status" data-state={r.state}><span aria-hidden="true" />{c[r.state]}</span>
            {r.needsSupervisor && <span className="activity-followup-pill">{c.needsSupervisorBadge}</span>}
          </div>
          <p className="field-hint">{r.activityCode} · {r.branchName}</p>
        </div>
        {(canEdit || canAtt || canSubmitOwn) && (
          <div className="activity-detail-actions">
            {canAtt && (
              <a
                className={canEdit || canSubmitOwn ? 'secondary action-link' : 'primary action-link directory-create'}
                href={`/attendance?assignment=${encodeURIComponent(r.id)}`}
              >
                {c.viewAttendanceLink}
              </a>
            )}
            {canSubmitOwn && (
              <a
                className={canEdit ? 'secondary action-link' : 'primary action-link directory-create'}
                href={`/attendance/new?assignment=${encodeURIComponent(r.id)}`}
              >
                {c.submitAttendanceLink}
              </a>
            )}
            {canEdit && (
              <a className="primary action-link directory-create" href={`/assignments/${encodeURIComponent(r.id)}/edit`}>
                {c.editAction}
              </a>
            )}
          </div>
        )}
      </div>

      <dl className="review-facts">
        <div>
          <dt>{c.volunteerCol}</dt>
          <dd>
            {canVolunteer
              ? <a className="text-link" href={`/volunteers/${encodeURIComponent(r.volunteerId)}`}>{r.volunteerName}</a>
              : r.volunteerName}
          </dd>
        </div>
        <div>
          <dt>{c.activityLabel}</dt>
          <dd>
            {canReadActivities(detail.identity)
              ? <a className="text-link" href={`/activities/${encodeURIComponent(r.activityId)}`}>{r.activityTitle} ({r.activityCode})</a>
              : `${r.activityTitle} (${r.activityCode})`}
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
              </>
            ) : `${r.areaName} · ${r.branchName}`}
          </dd>
        </div>
        <div>
          <dt>{c.facilityLabel}</dt>
          <dd>
            {r.facilityId && canReadAreas(detail.identity)
              ? <a className="text-link" href={`/facilities/${encodeURIComponent(r.facilityId)}`}>{r.facilityName}</a>
              : (r.facilityName ?? c.branchLocationDefault)}
          </dd>
        </div>
        <div><dt>{c.supervisorLabel}</dt><dd>{r.supervisorName ?? c.noSupervisor}</dd></div>
        <div><dt>{c.datesCol}</dt><dd>{projectDate(r.startDate, locale)} – {projectDate(r.endDate, locale)}</dd></div>
        <div><dt>{c.conflictDecisionLabel}</dt><dd>{r.conflictAcknowledged ? c.conflictRecorded : c.noOverlapRecorded}</dd></div>
      </dl>

      <div className="project-metrics activity-metrics">
        <div><span>{c.submittedAttendanceLabel}</span><strong>{number(r.submittedAttendance)}</strong></div>
        <div><span>{c.verifiedAttendanceLabel}</span><strong>{number(r.verifiedAttendance)}</strong></div>
        <div><span>{c.pendingAttendanceLabel}</span><strong>{number(r.pendingAttendance)}</strong></div>
        <div><span>{c.rejectedAttendanceLabel}</span><strong>{number(r.rejectedAttendance)}</strong></div>
      </div>
    </section>

    <section className="application-card project-sections">
      <Accordion id="assignment-attendance" label={c.attendanceSection} initialOpen scrollable>
        <p className="field-hint">{c.participationNote}</p>
        {detail.attendance.length ? (
          <ul className="project-records assignment-attendance-list">
            {detail.attendance.map(item => (
              <li key={item.id}>
                <div className="assignment-att-head">
                  <div>
                    <strong>
                      <a
                        className="text-link"
                        href={`/attendance/${encodeURIComponent(item.id)}`}
                        aria-label={`${c.viewAttendanceLink}: ${r.volunteerName} (${projectDate(item.date, locale)})`}
                      >
                        <time dateTime={item.date}>{projectDate(item.date, locale)}</time>
                      </a>
                    </strong>
                    <span className="field-hint">
                      {' · '}
                      {item.checkInTime && item.checkOutTime ? `${item.checkInTime} – ${item.checkOutTime}` : c.noTimes}
                    </span>
                  </div>
                  <div className="activity-badges">
                    <span className="workspace-badge">{attLabel(item.attendance)}</span>
                    <span className="facility-status" data-state={item.verification}><span aria-hidden="true" />{verLabel(item.verification)}</span>
                  </div>
                </div>
                <dl className="review-facts">
                  {(item.locationState !== 'NOT_REQUESTED' || item.locationNote) && (
                    <div><dt>{c.locationLabel}</dt><dd>{item.locationNote ? item.locationNote : locLabel(item.locationState)}</dd></div>
                  )}
                  <div><dt>{c.evidenceLabel}</dt><dd>{item.evidence ? (item.evidenceLabel ?? c.evidenceYes) : c.evidenceNo}</dd></div>
                  {item.notes && <div><dt>{c.notesLabel}</dt><dd>{item.notes}</dd></div>}
                  {item.reviewedByName && (
                    <div>
                      <dt>{c.reviewerLabel}</dt>
                      <dd>
                        {item.reviewedByName}
                        {item.reviewedAt ? ` · ${projectDate(item.reviewedAt, locale)}` : ''}
                        {item.overrideByAdmin ? ` (${c.adminOverrideTag})` : ''}
                      </dd>
                    </div>
                  )}
                  {item.decisionReason && <div><dt>{c.decisionReasonLabel}</dt><dd>{item.decisionReason}</dd></div>}
                </dl>
              </li>
            ))}
          </ul>
        ) : <p>{c.noAttendanceItems}</p>}
      </Accordion>

      <Accordion id="assignment-limits" label={c.scheduleLimitsSection} scrollable>
        <dl className="review-facts">
          <div><dt>{c.branchTargetProgress}</dt><dd>{number(imp.branchAssigned)} / {number(imp.branchTarget)}</dd></div>
          <div><dt>{c.parentWindowLabel}</dt><dd>{projectDate(imp.activityStartDate, locale)} – {projectDate(imp.branchDueDate, locale)}</dd></div>
          <div><dt>{c.conflictPolicyLabel}</dt><dd>{detail.conflictPolicy === 'BLOCK' ? c.conflictPolicyBlock : c.conflictPolicyWarn}</dd></div>
          <div><dt>{c.historicalSupervisorsLabel}</dt><dd>{r.historicalSupervisorIds.length ? number(r.historicalSupervisorIds.length) : c.noneRecorded}</dd></div>
        </dl>
        {imp.activeConflicts.length > 0 && (
          <ul className="assignment-conflict-list">
            {imp.activeConflicts.map(item => (
              <li key={item.id}>
                <strong>{item.activityTitle}</strong> · {item.branchName} ({projectDate(item.startDate, locale)} – {projectDate(item.endDate, locale)})
              </li>
            ))}
          </ul>
        )}
      </Accordion>

      <Accordion id="assignment-history" label={c.historyHeading} scrollable>
        <AssignmentHistoryList history={r.history} ordered />
      </Accordion>
    </section>
  </>
}
