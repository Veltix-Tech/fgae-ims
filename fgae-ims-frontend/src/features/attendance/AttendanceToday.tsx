import { useCallback, useEffect, useState } from 'react'
import { attendanceOpsService } from '@attendance-ops-adapter'
import { ArrowClockwiseIcon, CalendarCheckIcon } from '@phosphor-icons/react'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import { canReadAttendanceToday, type AttendanceTodaySnapshot } from '../../services/contracts/attendance-ops'
import { projectDate } from '../projects/Projects'
import { attendanceOpsCopy } from './opsCopy'
import { volunteerAttendanceHistoryService, type VolunteerAttendanceHistoryRecord } from '../../services/adapters/live-volunteer-attendance-history'

export function AttendanceToday() {
  const { locale, t } = useLocale()
  const c = attendanceOpsCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const loader = useCallback((signal: AbortSignal) => attendanceOpsService.loadToday(signal), [])
  const { data, busy, error, load } = useOrganizationSession<AttendanceTodaySnapshot>(loader, canReadAttendanceToday)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [markingId, setMarkingId] = useState<string | null>(null)
  const [history, setHistory] = useState<VolunteerAttendanceHistoryRecord[]>([])
  const [historyBusy, setHistoryBusy] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)

  const loadHistory = useCallback(async () => {
    setHistoryBusy(true)
    setHistoryError(null)
    try { setHistory(await volunteerAttendanceHistoryService.load()) }
    catch (err) { setHistoryError(t(organizationError(err))) }
    finally { setHistoryBusy(false) }
  }, [t])

  useEffect(() => { void Promise.resolve().then(() => loadHistory()) }, [loadHistory])

  async function mark(assignmentId: string) {
    setNotice(null)
    setActionError(null)
    setMarkingId(assignmentId)
    try {
      await attendanceOpsService.markToday({ assignmentId, idempotencyKey: crypto.randomUUID() })
      setNotice(c.savedMark)
      await load()
      await loadHistory()
    } catch (err) {
      setActionError(t(organizationError(err)))
    } finally {
      setMarkingId(null)
    }
  }

  const marked = data?.assignments.filter(a => a.markedToday).length ?? 0

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="attendance-today-heading">
      <a className="text-link" href="/attendance">{c.backAttendance}</a>

      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="attendance-today-heading">{c.todayTitle}</h1>
          <p className="form-subtitle">{c.todayIntro}</p>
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
        <div className="membership-stack">
          {notice && <div className="membership-banner" data-tone="ok" role="status"><p>{notice}</p></div>}
          {actionError && <div className="feedback error" role="alert"><p>{actionError}</p></div>}

          <section className="application-card area-directory">
            <div className="task-summary-toolbar">
              <h2>{c.todayDateLabel}: {projectDate(data.todayDate, locale)}</h2>
              <Button id="att-today-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>

            <dl className="review-facts activity-metrics finance-metrics payment-metrics supervised-task-metrics">
              <div><dt>{c.totalActiveMetric}</dt><dd>{number(data.assignments.length)}</dd></div>
              <div><dt>{c.markedMetric}</dt><dd className="finance-available">{number(marked)}</dd></div>
              <div><dt>{c.remainingMetric}</dt><dd>{number(data.assignments.length - marked)}</dd></div>
            </dl>

            {data.assignments.length ? (
              <ul className="supervised-task-list">
                {data.assignments.map(a => (
                  <li key={a.assignmentId} className="supervised-task-card">
                    <div className="supervised-task-head">
                      <div className="supervised-task-title-group">
                        <span className="supervised-task-icon" aria-hidden="true">
                          <CalendarCheckIcon size={20} weight="regular" />
                        </span>
                        <div className="supervised-task-title-wrap">
                          <h3 className="supervised-task-title">{a.activityTitle}</h3>
                          <p className="supervised-task-sub">{a.projectName}</p>
                        </div>
                      </div>
                      <span className="facility-status" data-state={a.markedToday ? 'APPROVED' : 'PENDING'} style={{ whiteSpace: 'nowrap' }}>
                        <span aria-hidden="true" />{a.markedToday ? c.markedBadge : c.notMarkedBadge}
                      </span>
                    </div>

                    <dl className="supervised-task-meta">
                      <div><dt>{c.volunteerLabel}</dt><dd>{a.volunteerName}</dd></div>
                      <div><dt>{c.branchLabel}</dt><dd>{a.branchName}</dd></div>
                      <div><dt>{c.attendanceCol}</dt><dd>{a.todayStatus ? c[a.todayStatus] : '—'}</dd></div>
                      <div><dt>{c.verificationCol}</dt><dd>{a.todayVerification ? c[a.todayVerification] : '—'}</dd></div>
                    </dl>

                    {data.canMark && !a.markedToday && (
                      <div className="supervised-task-footer">
                        <Button
                          className="primary finance-row-btn"
                          type="button"
                          disabled={markingId === a.assignmentId}
                          onClick={() => void mark(a.assignmentId)}
                        >
                          {markingId === a.assignmentId ? c.marking : c.markButton}
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="workspace-empty">{c.noActiveAssignments}</p>
            )}
            <p className="workspace-footnote">{c.todayFootnote}</p>
          </section>
          <section className="application-card area-directory" aria-labelledby="attendance-history-heading">
            <h2 id="attendance-history-heading">Attendance history</h2>
            {historyBusy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />Loading history…</p>}
            {historyError && <div className="feedback error" role="alert"><p>{historyError}</p><Button className="secondary" onClick={() => void loadHistory()}>Retry</Button></div>}
            {!historyBusy && !historyError && (history.length ? <ul className="supervised-task-list">{history.map(record => <li key={`${record.id}:${record.activityDate}`} className="supervised-task-card"><div className="supervised-task-head"><div><h3 className="supervised-task-title">{record.projectName}</h3><p className="supervised-task-sub">{record.branchName} · {record.activityDate}</p></div><span className="facility-status" data-state={record.verificationStatus}><span aria-hidden="true" />{record.verificationStatus}</span></div><dl className="supervised-task-meta"><div><dt>Attendance</dt><dd>{record.status}</dd></div><div><dt>Reviewed by</dt><dd>{record.verifiedBy ?? '—'}</dd></div><div><dt>Reviewed at</dt><dd>{record.verifiedAt ? record.verifiedAt.slice(0, 10) : '—'}</dd></div></dl></li>)}</ul> : <p className="workspace-empty">No previous attendance records.</p>)}
          </section>
        </div>
      )}
    </section>
  )
}
