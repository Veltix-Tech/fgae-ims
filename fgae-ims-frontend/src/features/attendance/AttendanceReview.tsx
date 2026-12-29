import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { organizationError } from '../organization/useOrganizationSession'
import { useLocale } from '../../i18n/locale'
import { attendanceReviewService, canReadAttendanceReview, canReviewAttendance, type StaffAttendanceRecord } from '../../services/adapters/live-attendance-review'
import type { Identity } from '../../services/contracts/auth'
import type { TranslationKey } from '../../i18n/locales/en/auth'

export function AttendanceReview(props?: { id?: string; mode?: string }) {
  void props
  const { t } = useLocale()
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [records, setRecords] = useState<StaffAttendanceRecord[]>([])
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [busy, setBusy] = useState(true)
  const [actionId, setActionId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true)
    setError(null)
    try {
      const result = await attendanceReviewService.load({ startDate, endDate }, signal)
      setIdentity(result.identity)
      setRecords(result.records)
    } catch (err) {
      setError(organizationError(err))
    } finally {
      setBusy(false)
    }
  }, [startDate, endDate])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => load(controller.signal))
    return () => controller.abort()
  }, [load])

  async function decide(record: StaffAttendanceRecord, decision: 'verify' | 'reject') {
    setActionId(record.id)
    setError(null)
    try {
      await attendanceReviewService.decide(record, decision)
      await load()
    } catch (err) {
      setError(organizationError(err))
    } finally {
      setActionId(null)
    }
  }

  if (error === 'homeSignInNote') return <SessionNotice />
  if (busy && !identity) return <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />Loading attendance…</p>
  if (error && !identity) return <section className="workspace-page"><div className="feedback error" role="alert"><p>{t(error as TranslationKey)}</p><Button className="secondary" onClick={() => void load()}>{t('appRetry')}</Button></div></section>
  if (identity && !canReadAttendanceReview(identity)) return <section className="workspace-page"><div className="feedback error" role="alert"><p>Attendance access is not available for this role.</p></div></section>

  return <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="attendance-heading">
    <div className="application-heading"><div><p className="eyebrow">Attendance</p><h1 id="attendance-heading">Volunteer attendance</h1><p className="form-subtitle">Review attendance records within your authorized scope.</p></div></div>
    {error && <div className="feedback error" role="alert"><p>{t(error as TranslationKey)}</p></div>}
    <section className="application-card area-directory">
      <form className="review-fields" onSubmit={event => { event.preventDefault(); void load() }}>
        <div className="field"><label htmlFor="attendance-start">From date</label><input id="attendance-start" type="date" value={startDate} onChange={event => setStartDate(event.target.value)} /></div>
        <div className="field"><label htmlFor="attendance-end">To date</label><input id="attendance-end" type="date" value={endDate} onChange={event => setEndDate(event.target.value)} /></div>
        <Button className="secondary" type="submit">Apply filters</Button>
      </form>
      {busy ? <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />Loading attendance…</p> : records.length === 0 ? <p className="workspace-empty">No attendance records found.</p> : <ul className="supervised-task-list">
        {records.map(record => <li key={`${record.id}:${record.activityDate}`} className="supervised-task-card">
          <div className="supervised-task-head"><div><h2 className="supervised-task-title">{record.volunteerName}</h2><p className="supervised-task-sub">{record.projectName} · {record.branchName}</p></div><span className="facility-status" data-state={record.verificationStatus}><span aria-hidden="true" />{record.verificationStatus}</span></div>
          <dl className="supervised-task-meta"><div><dt>Date</dt><dd>{record.activityDate}</dd></div><div><dt>Attendance</dt><dd>{record.status}</dd></div><div><dt>Assignment</dt><dd>{record.assignmentId}</dd></div><div><dt>Verified by</dt><dd>{record.verifiedBy ?? '—'}</dd></div></dl>
          {identity && canReviewAttendance(identity, record) && <div className="access-actions"><Button className="primary" disabled={actionId === record.id} onClick={() => void decide(record, 'verify')}>{actionId === record.id ? 'Saving…' : 'Verify'}</Button><Button className="secondary" disabled={actionId === record.id} onClick={() => void decide(record, 'reject')}>Reject</Button></div>}
        </li>)}
      </ul>}
    </section>
  </section>
}
