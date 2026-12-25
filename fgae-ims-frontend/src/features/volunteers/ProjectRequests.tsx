import { useCallback, useState, type CSSProperties, type FormEvent } from 'react'
import { volunteerExtrasService } from '@volunteer-extras-adapter'
import { ArrowClockwiseIcon, CheckCircleIcon } from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { DatePicker } from '../../components/DatePicker'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { formatDisplayDate } from '../../lib/formatters'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canReadVolunteerProfilesOrRequests,
  projectRequestStatuses,
  validateApproveProjectRequest,
  validateRejectProjectRequest,
  type ProjectRequestRecord,
  type ProjectRequestStatus,
  type ProjectRequestsSnapshot,
} from '../../services/contracts/volunteer-extras'
import { volunteerExtrasCopy } from './extrasCopy'

export function ProjectRequests() {
  const { locale, t } = useLocale()
  const c = volunteerExtrasCopy[locale]
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const [statusFilter, setStatusFilter] = useState<ProjectRequestStatus | ''>('')
  const loader = useCallback(
    (signal: AbortSignal) => volunteerExtrasService.loadProjectRequests(statusFilter, signal),
    [statusFilter],
  )
  const { data, busy, error, load } = useOrganizationSession<ProjectRequestsSnapshot>(
    loader,
    canReadVolunteerProfilesOrRequests,
  )

  const [approveTarget, setApproveTarget] = useState<ProjectRequestRecord | null>(null)
  const [branchId, setBranchId] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [supervisorId, setSupervisorId] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const [rejectTarget, setRejectTarget] = useState<ProjectRequestRecord | null>(null)
  const [rejectReason, setRejectReason] = useState('')

  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const branchFacilities = data?.options.facilities.filter(f => !branchId || f.branchId === branchId) ?? []
  const pendingCount = data?.requests.filter(r => r.status === 'PENDING').length ?? 0
  const approvedCount = data?.requests.filter(r => r.status === 'APPROVED').length ?? 0

  async function handleApprove(e: FormEvent) {
    e.preventDefault()
    if (!approveTarget || actionBusy) return
    const err = validateApproveProjectRequest({ branchId, supervisorId, startDate, endDate })
    if (err) {
      setActionError(c[err as keyof typeof c] as string)
      return
    }
    setActionError(null)
    setBanner(null)
    setActionBusy(true)
    try {
      await volunteerExtrasService.approveProjectRequest({
        id: approveTarget.id,
        branchId,
        healthFacilityId: facilityId || undefined,
        supervisorId,
        startDate,
        endDate: endDate || undefined,
        idempotencyKey: crypto.randomUUID(),
      })
      setApproveTarget(null)
      setBanner(c.savedApproveReq)
      await load()
    } catch (failure) {
      setActionError(t(organizationError(failure)))
    } finally {
      setActionBusy(false)
    }
  }

  async function handleReject(e: FormEvent) {
    e.preventDefault()
    if (!rejectTarget || actionBusy) return
    const err = validateRejectProjectRequest(rejectReason)
    if (err) {
      setActionError(c[err as keyof typeof c] as string)
      return
    }
    setActionError(null)
    setBanner(null)
    setActionBusy(true)
    try {
      await volunteerExtrasService.rejectProjectRequest({
        id: rejectTarget.id,
        rejectionReason: rejectReason.trim(),
        idempotencyKey: crypto.randomUUID(),
      })
      setRejectTarget(null)
      setRejectReason('')
      setBanner(c.savedRejectReq)
      await load()
    } catch (failure) {
      setActionError(t(organizationError(failure)))
    } finally {
      setActionBusy(false)
    }
  }

  const tableLabels = {
    '--label-2': `"${c.projectCol}"`,
    '--label-3': `"${c.departmentCol}"`,
    '--label-4': `"${c.requestedCol}"`,
    '--label-5': `"${c.statusCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="proj-req-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.projReqEyebrow}</p>
          <h1 id="proj-req-heading">{c.projReqTitle}</h1>
          <p className="form-subtitle">{c.projReqIntro}</p>
        </div>
      </div>

      {busy && <p className="session-check" role="status"><span className="spinner" aria-hidden="true" />{c.loading}</p>}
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
          {banner && (
            <div className="membership-banner" data-tone="ok" role="status">
              <CheckCircleIcon size={20} aria-hidden="true" />
              <p>{banner}</p>
            </div>
          )}
          {actionError && <div className="feedback error" role="alert"><p>{actionError}</p></div>}

          <section className="application-card area-directory">
            <div className="task-summary-toolbar">
              <h2>{c.projReqTitle}</h2>
              <Button id="proj-req-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>

            {!data.canDecide && <p className="eval-notice eval-form-notice">{c.readOnlyProjReq}</p>}

            <div style={{ maxWidth: '280px', marginBottom: '18px' }}>
              <AccordionSelect
                id="proj-req-status"
                label={c.statusFilterLabel}
                value={statusFilter}
                options={[
                  { value: '', label: c.all },
                  ...projectRequestStatuses.map(s => ({ value: s, label: c[s] })),
                ]}
                onChange={v => setStatusFilter(v as ProjectRequestStatus | '')}
              />
            </div>

            <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics supervised-task-metrics">
              <div><dt>{c.totalRequests}</dt><dd>{number(data.requests.length)}</dd></div>
              <div><dt>{c.pendingCount}</dt><dd>{number(pendingCount)}</dd></div>
              <div><dt>{c.approvedCount}</dt><dd className="finance-available">{number(approvedCount)}</dd></div>
            </dl>

            {data.requests.length ? (
              <div tabIndex={0} role="region" aria-labelledby="proj-req-caption" className="table-wrapper finance-table-wrap">
                <table className="finance-table task-table finance-queue-table" style={tableLabels}>
                  <caption id="proj-req-caption">{c.tableCaptionProjReq}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.volunteerCol}</th>
                      <th scope="col">{c.projectCol}</th>
                      <th scope="col">{c.departmentCol}</th>
                      <th scope="col">{c.requestedCol}</th>
                      <th scope="col">{c.statusCol}</th>
                      <th scope="col" className="task-actions-col">{c.actionsCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.requests.map(r => (
                      <tr key={r.id}>
                        <th scope="row">
                          <span>{r.volunteerName}</span>
                          <span className="field-hint finance-cell-sub">{r.volunteerEmail}</span>
                        </th>
                        <td>{r.projectName}</td>
                        <td>{r.departmentName}</td>
                        <td><time dateTime={r.requestedAt}>{formatDisplayDate(r.requestedAt, locale, false)}</time></td>
                        <td className="task-status-cell">
                          <span className="facility-status" data-state={r.status}>
                            <span aria-hidden="true" />{c[r.status]}
                          </span>
                          {r.rejectionReason && <span className="field-hint finance-cell-sub">{r.rejectionReason}</span>}
                        </td>
                        <td className="task-actions-col">
                          {data.canDecide && r.status === 'PENDING' ? (
                            <div className="finance-row-actions">
                              <Button
                                className="primary finance-row-btn"
                                onClick={() => {
                                  setRejectTarget(null)
                                  setApproveTarget(r)
                                  setBranchId(data.options.branches[0]?.id ?? '')
                                  setFacilityId('')
                                  setSupervisorId(data.options.supervisors[0]?.id ?? '')
                                  setStartDate('')
                                  setEndDate('')
                                  setActionError(null)
                                }}
                              >
                                {c.approveButton}
                              </Button>
                              <Button
                                className="secondary finance-row-btn"
                                onClick={() => {
                                  setApproveTarget(null)
                                  setRejectTarget(r)
                                  setRejectReason('')
                                  setActionError(null)
                                }}
                              >
                                {c.rejectButton}
                              </Button>
                            </div>
                          ) : (
                            <span className="field-hint">{r.reviewedByName ?? '—'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="workspace-empty">{c.emptyProjReq}</p>
            )}

            {approveTarget && (
              <form className="supervised-task-card" style={{ marginTop: '18px' }} onSubmit={e => void handleApprove(e)} noValidate>
                <div className="supervised-task-title-wrap">
                  <h3 className="supervised-task-title">{c.approveFormTitle}</h3>
                  <p className="supervised-task-sub">{approveTarget.volunteerName} · {approveTarget.projectName}</p>
                </div>
                <div className="finance-form-grid">
                  <AccordionSelect
                    id="req-approve-branch"
                    label={c.branchLabel}
                    value={branchId}
                    options={[{ value: '', label: c.branchPlaceholder }, ...data.options.branches.map(b => ({ value: b.id, label: b.name }))]}
                    onChange={v => { setBranchId(v); setFacilityId('') }}
                  />
                  <AccordionSelect
                    id="req-approve-facility"
                    label={c.facilityLabel}
                    value={facilityId}
                    options={[{ value: '', label: c.facilityNone }, ...branchFacilities.map(f => ({ value: f.id, label: f.name }))]}
                    onChange={v => setFacilityId(v)}
                  />
                  <AccordionSelect
                    id="req-approve-supervisor"
                    label={c.supervisorLabel}
                    value={supervisorId}
                    options={[{ value: '', label: c.supervisorPlaceholder }, ...data.options.supervisors.map(s => ({ value: s.id, label: s.name }))]}
                    onChange={v => setSupervisorId(v)}
                  />
                  <div className="field">
                    <label htmlFor="req-approve-start">{c.startDateLabel}</label>
                    <DatePicker id="req-approve-start" value={startDate} max={endDate || undefined} required onChange={setStartDate} />
                  </div>
                  <div className="field">
                    <label htmlFor="req-approve-end">{c.endDateLabel}</label>
                    <DatePicker id="req-approve-end" value={endDate} min={startDate || undefined} onChange={setEndDate} />
                  </div>
                </div>
                <div className="review-actions">
                  <Button className="secondary" type="button" disabled={actionBusy} onClick={() => setApproveTarget(null)}>{c.cancel}</Button>
                  <Button className="primary" type="submit" disabled={actionBusy}>{actionBusy ? c.saving : c.confirmApprove}</Button>
                </div>
              </form>
            )}

            {rejectTarget && (
              <form className="supervised-task-card" style={{ marginTop: '18px' }} onSubmit={e => void handleReject(e)} noValidate>
                <div className="supervised-task-title-wrap">
                  <h3 className="supervised-task-title">{c.rejectFormTitle}</h3>
                  <p className="supervised-task-sub">{rejectTarget.volunteerName} · {rejectTarget.projectName}</p>
                </div>
                <div className="field">
                  <label htmlFor="req-reject-reason">{c.rejectReasonLabel}</label>
                  <textarea id="req-reject-reason" rows={3} maxLength={2000} required value={rejectReason} onChange={e => setRejectReason(e.target.value)} />
                </div>
                <div className="review-actions">
                  <Button className="secondary" type="button" disabled={actionBusy} onClick={() => setRejectTarget(null)}>{c.cancel}</Button>
                  <Button className="primary" type="submit" disabled={actionBusy}>{actionBusy ? c.saving : c.confirmReject}</Button>
                </div>
              </form>
            )}

            <p className="workspace-footnote">{c.projReqFootnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}
