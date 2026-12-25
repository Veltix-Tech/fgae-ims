import { useEffect, type RefObject } from 'react'
import { useLocale } from '../../i18n/locale'
import { Accordion } from '../../components/Accordion'
import { projectDate } from '../projects/Projects'
import type {
  AssignmentHistoryEntry,
  ConflictPolicy,
  VolunteerActiveAssignmentWindow,
} from '../../services/contracts/assignments'
import { assignmentCopy } from './copy'

export const assignmentAuditLabel = {
  CREATE: 'auditCREATE',
  UPDATE: 'auditUPDATE',
  COMPLETE: 'auditCOMPLETE',
  TERMINATE: 'auditTERMINATE',
} as const

export function useUnsavedGuard(dirty: boolean, leaveRef: RefObject<boolean>) {
  const { t } = useLocale()
  useEffect(() => {
    if (!dirty) return
    const before = (e: BeforeUnloadEvent) => {
      if (!leaveRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
      if (!a || (a.hash && a.pathname === location.pathname)) return
      if (window.confirm(t('orgUnsaved'))) leaveRef.current = true
      else e.preventDefault()
    }
    window.addEventListener('beforeunload', before)
    document.addEventListener('click', click)
    return () => {
      window.removeEventListener('beforeunload', before)
      document.removeEventListener('click', click)
    }
  }, [dirty, leaveRef, t])
}

export function OverlapWarningPanel({
  idPrefix,
  overlaps,
  conflictPolicy,
  conflictAck,
  disabled,
  onChangeAck,
}: {
  idPrefix: string
  overlaps: VolunteerActiveAssignmentWindow[]
  conflictPolicy: ConflictPolicy
  conflictAck: boolean
  disabled: boolean
  onChangeAck: (next: boolean) => void
}) {
  const { locale } = useLocale()
  const c = assignmentCopy[locale]
  if (!overlaps.length) return null

  return (
    <div className="activity-cancel-warning" role="region" aria-label={c.conflictTitle}>
      <h3>{c.conflictTitle}</h3>
      <p>{c.conflictIntro}</p>
      <ul className="assignment-conflict-list">
        {overlaps.map(item => (
          <li key={item.id}>
            <strong>{item.activityTitle}</strong> · {item.branchName} ({projectDate(item.startDate, locale)} – {projectDate(item.endDate, locale)})
          </li>
        ))}
      </ul>
      {conflictPolicy === 'BLOCK' ? (
        <p className="feedback error" role="status">{c.conflictBlockRule}</p>
      ) : (
        <div className="area-confirm">
          <input
            id={`${idPrefix}-conflict-ack`}
            type="checkbox"
            checked={conflictAck}
            disabled={disabled}
            onChange={e => onChangeAck(e.target.checked)}
          />
          <label htmlFor={`${idPrefix}-conflict-ack`}>{c.conflictAckLabel}</label>
        </div>
      )}
    </div>
  )
}

export function AssignmentHistoryList({
  history,
  showDiffs = true,
  ordered = false,
}: {
  history: AssignmentHistoryEntry[]
  showDiffs?: boolean
  ordered?: boolean
}) {
  const { locale } = useLocale()
  const c = assignmentCopy[locale]

  if (!history.length) return <p className="field-hint">{c.noHistory}</p>

  const entries = [...history].reverse().map(entry => (
    <li key={entry.id}>
      <div className="project-history-head">
        <div>
          <strong>{c[assignmentAuditLabel[entry.action]]}</strong>
          {' · '}
          <span>{entry.actor}</span>
        </div>
        <time dateTime={entry.at}>{projectDate(entry.at, locale)}</time>
      </div>
      {entry.reason && <p>{entry.reason}</p>}
      {showDiffs && entry.before && entry.after && (
        <Accordion id={`assignment-audit-${entry.id}`} label={c.changesToggle}>
          <div className="assignment-diff-grid">
            <div>
              <h3>{c.beforeLabel}</h3>
              <p><strong>{c.statusCol}:</strong> {c[entry.before.state]}</p>
              <p><strong>{c.facilityLabel}:</strong> {entry.before.facilityName ?? c.branchLocationDefault}</p>
              <p><strong>{c.supervisorLabel}:</strong> {entry.before.supervisorName ?? c.noSupervisor}</p>
              <p><strong>{c.datesCol}:</strong> {projectDate(entry.before.startDate, locale)} – {projectDate(entry.before.endDate, locale)}</p>
            </div>
            <div>
              <h3>{c.afterLabel}</h3>
              <p><strong>{c.statusCol}:</strong> {c[entry.after.state]}</p>
              <p><strong>{c.facilityLabel}:</strong> {entry.after.facilityName ?? c.branchLocationDefault}</p>
              <p><strong>{c.supervisorLabel}:</strong> {entry.after.supervisorName ?? c.noSupervisor}</p>
              <p><strong>{c.datesCol}:</strong> {projectDate(entry.after.startDate, locale)} – {projectDate(entry.after.endDate, locale)}</p>
            </div>
          </div>
        </Accordion>
      )}
    </li>
  ))

  return ordered ? <ol className="review-history">{entries}</ol> : <ul className="project-history-list">{entries}</ul>
}
