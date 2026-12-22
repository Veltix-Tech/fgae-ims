import { useCallback, useState, type CSSProperties } from 'react'
import { attendanceOpsService } from '@attendance-ops-adapter'
import { ArrowClockwiseIcon, DownloadSimpleIcon } from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { DatePicker } from '../../components/DatePicker'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { buildXlsxBlob, triggerFileDownload } from '../../lib/xlsx-export'
import { useOrganizationSession } from '../organization/useOrganizationSession'
import {
  buildAttendanceReportCsv,
  canReadAttendanceReports,
  type AttendanceReportsSnapshot,
} from '../../services/contracts/attendance-ops'
import { projectDate } from '../projects/Projects'
import { attendanceOpsCopy } from './opsCopy'

export function AttendanceReports() {
  const { locale, t } = useLocale()
  const c = attendanceOpsCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const [projectId, setProjectId] = useState('')
  const [volunteerId, setVolunteerId] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const loader = useCallback(
    (signal: AbortSignal) => attendanceOpsService.loadReports({ projectId, volunteerId, startDate, endDate }, signal),
    [projectId, volunteerId, startDate, endDate],
  )
  const { data, busy, error, load } = useOrganizationSession<AttendanceReportsSnapshot>(loader, canReadAttendanceReports)

  function exportCsv() {
    if (!data) return
    const csv = buildAttendanceReportCsv(
      data,
      {
        date: c.dateCol,
        volunteer: c.volunteerCol,
        project: c.projectLabel,
        activity: c.projectCol,
        branch: c.branchCol,
        attendance: c.attendanceCol,
        verification: c.verificationCol,
      },
      { generatedLabel: c.generatedLabel, timezoneLabel: c.timezoneLabel, rowsLabel: c.rowsLabel },
      s => c[s as keyof typeof c] ?? s,
    )
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    triggerFileDownload(blob, `fgae-attendance-report-${new Date().toISOString().slice(0, 10)}-${locale}.csv`)
  }

  function exportExcel() {
    if (!data) return
    const labelFor = (s: string) => (c[s as keyof typeof c] as string | undefined) ?? s
    const blob = buildXlsxBlob({
      sheetName: c.excelSheetName,
      meta: [
        [c.generatedLabel, data.generatedAt],
        [c.timezoneLabel, data.timezone],
        [c.rowsLabel, data.rows.length],
      ],
      headers: [
        c.dateCol,
        c.volunteerCol,
        c.projectLabel,
        c.projectCol,
        c.branchCol,
        c.attendanceCol,
        c.verificationCol,
      ],
      rows: data.rows.map(r => [
        r.date,
        r.volunteerName,
        r.projectName,
        r.activityTitle,
        r.branchName,
        labelFor(r.attendance),
        labelFor(r.verification),
      ]),
    })
    triggerFileDownload(blob, `fgae-attendance-report-${new Date().toISOString().slice(0, 10)}-${locale}.xlsx`)
  }

  const rate = data && data.totals.total > 0
    ? `${number(data.totals.verified)} / ${number(data.totals.total)} (${Math.round((data.totals.verified / data.totals.total) * 100)}%)`
    : '—'
  const hasFilters = !!(projectId || volunteerId || startDate || endDate)

  const tableLabels = {
    '--label-2': `"${c.volunteerCol}"`,
    '--label-3': `"${c.projectCol}"`,
    '--label-4': `"${c.branchCol}"`,
    '--label-5': `"${c.attendanceCol}"`,
    '--label-6': `"${c.verificationCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="attendance-reports-heading">
      <a className="text-link" href="/attendance">{c.backAttendance}</a>

      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="attendance-reports-heading">{c.reportsTitle}</h1>
          <p className="form-subtitle">{c.reportsIntro}</p>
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
          <section className="application-card area-directory">
            <div className="task-summary-toolbar has-export-refresh">
              <h2>{c.reportsTitle}</h2>
              <div className="finance-row-actions">
                <Button className="primary finance-row-btn" type="button" onClick={exportExcel}>
                  <DownloadSimpleIcon size={17} aria-hidden="true" />
                  <span>{c.exportExcel}</span>
                </Button>
                <Button className="secondary finance-row-btn" type="button" onClick={exportCsv}>
                  <DownloadSimpleIcon size={17} aria-hidden="true" />
                  <span>{c.exportCsv}</span>
                </Button>
              </div>
              <Button id="att-rep-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>

            <div className="finance-form-grid" style={{ marginBottom: '18px' }}>
              <AccordionSelect
                id="att-rep-project"
                label={c.projectFilter}
                value={projectId}
                options={[{ value: '', label: c.allProjects }, ...data.projectOptions.map(p => ({ value: p.id, label: p.name }))]}
                onChange={v => setProjectId(v)}
              />
              <AccordionSelect
                id="att-rep-volunteer"
                label={c.volunteerFilter}
                value={volunteerId}
                options={[{ value: '', label: c.allVolunteers }, ...data.volunteerOptions.map(v => ({ value: v.id, label: v.name }))]}
                onChange={v => setVolunteerId(v)}
              />
              <div className="field">
                <label htmlFor="att-rep-start">{c.startDateLabel}</label>
                <DatePicker id="att-rep-start" value={startDate} max={endDate || undefined} onChange={v => setStartDate(v)} />
              </div>
              <div className="field">
                <label htmlFor="att-rep-end">{c.endDateLabel}</label>
                <DatePicker id="att-rep-end" value={endDate} min={startDate || undefined} onChange={v => setEndDate(v)} />
              </div>
            </div>
            {hasFilters && (
              <div style={{ marginBottom: '16px' }}>
                <Button className="text-button" type="button" onClick={() => { setProjectId(''); setVolunteerId(''); setStartDate(''); setEndDate('') }}>
                  {c.clearFilters}
                </Button>
              </div>
            )}

            <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics supervised-task-metrics">
              <div><dt>{c.totalMetric}</dt><dd>{number(data.totals.total)}</dd></div>
              <div><dt>{c.verifiedMetric}</dt><dd className="finance-available">{number(data.totals.verified)}</dd></div>
              <div><dt>{c.pendingMetric}</dt><dd>{number(data.totals.pending)}</dd></div>
              <div><dt>{c.rateMetric}</dt><dd>{rate}</dd></div>
            </dl>

            <h3 style={{ marginBottom: '10px', fontSize: '13.5px', color: 'var(--muted)' }}>{c.breakdownHeading}</h3>
            <dl className="supervised-task-meta" style={{ marginBottom: '20px' }}>
              <div><dt>{c.PRESENT}</dt><dd>{number(data.totals.present)}</dd></div>
              <div><dt>{c.ABSENT}</dt><dd>{number(data.totals.absent)}</dd></div>
              <div><dt>{c.LATE}</dt><dd>{number(data.totals.late)}</dd></div>
              <div><dt>{c.EXCUSED}</dt><dd>{number(data.totals.excused)}</dd></div>
            </dl>

            {data.rows.length ? (
              <div tabIndex={0} role="region" aria-labelledby="att-rep-caption" className="table-wrapper finance-table-wrap">
                <table className="finance-table task-table" style={tableLabels}>
                  <caption id="att-rep-caption">{c.tableCaption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.dateCol}</th>
                      <th scope="col">{c.volunteerCol}</th>
                      <th scope="col">{c.projectCol}</th>
                      <th scope="col">{c.branchCol}</th>
                      <th scope="col">{c.attendanceCol}</th>
                      <th scope="col">{c.verificationCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map(r => (
                      <tr key={r.id}>
                        <th scope="row"><time dateTime={r.date}>{projectDate(r.date, locale)}</time></th>
                        <td>{r.volunteerName}</td>
                        <td>
                          <span>{r.activityTitle}</span>
                          <span className="field-hint finance-cell-sub">{r.projectName}</span>
                        </td>
                        <td>{r.branchName}</td>
                        <td className="task-status-cell">
                          <span className="facility-status" data-state="SUBMITTED">
                            <span aria-hidden="true" />{c[r.attendance]}
                          </span>
                        </td>
                        <td className="task-status-cell">
                          <span className="facility-status" data-state={r.verification === 'VERIFIED' ? 'APPROVED' : r.verification === 'REJECTED' ? 'REJECTED' : 'PENDING'}>
                            <span aria-hidden="true" />{c[r.verification]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="workspace-empty">{c.emptyReports}</p>
            )}
            <p className="workspace-footnote">{c.reportsFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}
