import { canReview } from '../services/contracts/review'
import { canReadActivities, canReadBranchProgress } from '../services/contracts/activities'
import { canReadAssignments } from '../services/contracts/assignments'
import { canReadAttendance } from '../services/contracts/attendance'
import { canReadPersonnel } from '../services/contracts/personnel'
import { canReadOwnMembership } from '../services/contracts/membership'
import { canReadMembershipReviews } from '../services/contracts/membership-reviews'
import { canReadBudgets, canWriteBudgets } from '../services/contracts/budgets'
import { canReadAllowances } from '../services/contracts/allowances'
import { canReadPayouts } from '../services/contracts/payouts'
import { canReadPayments } from '../services/contracts/payments'
import { canReadReports } from '../services/contracts/reports'
import { canReadNotifications } from '../services/contracts/notifications'
import { canReadAudit } from '../services/contracts/audit'
import { canManageSettings } from '../services/contracts/settings'
import { canManageOrganizations } from '../services/contracts/organizations'
import { canReadSupervisedTasks } from '../services/contracts/tasks'
import { canReadTaskWorkflow } from '../services/contracts/task-workflow'
import { canReadEvaluations, canReadMyTaskProgress } from '../services/contracts/evaluations'
import { canReadAttendanceReports, canReadAttendanceToday } from '../services/contracts/attendance-ops'
import { canReadFinanceDashboard } from '../services/contracts/finance-dashboard'
import { canReadAreas } from '../services/contracts/areas'
import { canReadOwnApplication } from '../services/contracts/application'
import { useEffect, useRef, useState } from 'react'
import { ListIcon, XIcon } from '@phosphor-icons/react'
import { Button } from './Button'
import { authService } from '@auth-adapter'
import type { Identity } from '../services/contracts/auth'
import { canReadOverview } from '../services/contracts/overview'
import { canReadHr } from '../services/contracts/hr-overview'
import { canReadManager, managerKinds } from '../services/contracts/manager-overview'
import { canReadParticipant, participantKinds } from '../services/contracts/participant-overview'
import { canReadPortfolio, portfolioKinds, portfolioPath } from '../services/contracts/portfolio'
import { canManageAccount } from '../services/contracts/account'
import { useLocale } from '../i18n/locale'
import type { TranslationKey } from '../i18n/locales/en/auth'
import { Accordion } from './Accordion'

export function WorkspaceNavigation() {
  const { t } = useLocale()
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 1200px)').matches)
  const [open, setOpen] = useState(false)
  const canOpen = !!identity && !identity.mustChangePassword
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1200px)')
    const resize = () => { setMobile(media.matches); setOpen(false) }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  useEffect(() => {
    const sheet = dialog.current
    if (!open || !mobile || !canOpen || !sheet) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.showModal()
    return () => { sheet.close(); document.body.style.overflow = previousOverflow }
  }, [open, mobile, canOpen])
  useEffect(() => {
    let controller: AbortController | undefined
    const refresh = () => {
      controller?.abort(); controller = new AbortController()
      const signal = controller.signal
      authService.restore(signal).then(value => { if (!signal.aborted) setIdentity(value) }).catch(() => { if (!signal.aborted) setIdentity(null) })
    }
    refresh()
    const bus = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fgae.auth') : null
    if (bus) bus.onmessage = () => { controller?.abort(); setIdentity(null) }
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 60000)
    return () => { controller?.abort(); bus?.close(); clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  if (!identity || identity.mustChangePassword) return null
  const overview: { href: string; label: TranslationKey }[] = []
  if (canReadOverview(identity)) overview.push({ href: '/workspaces/super-admin', label: 'homeLink' })
  if (canReadHr(identity)) overview.push({ href: '/workspaces/hr', label: 'hrLink' })
  managerKinds.filter(kind => canReadManager(identity, kind)).forEach(kind => overview.push({ href: `/workspaces/${kind}`, label: kind === 'area-manager' ? 'areaLink' : kind === 'branch-manager' ? 'branchLink' : 'vmLink' }))
  participantKinds.filter(kind => canReadParticipant(identity, kind)).forEach(kind => overview.push({ href: `/workspaces/${kind}`, label: kind === 'field-supervisor' ? 'supervisorLink' : kind === 'finance-officer' ? 'financeLink' : 'volunteerLink' }))
  portfolioKinds.filter(kind => kind !== 'users' && canReadPortfolio(identity, kind)).forEach(kind => overview.push({ href: portfolioPath(kind), label: kind === 'project-manager' ? 'projectLink' : 'memberLink' }))
  const links = (items: typeof overview) => items.map(item => <a key={item.href} href={item.href} aria-label={`${t('navGoTo')}: ${t(item.label)}`} aria-current={(location.pathname === item.href || item.href === '/task-assignments' && location.pathname.startsWith('/task-assignments/') && !location.pathname.endsWith('/evaluations') || item.href === '/performance-evaluations' && (location.pathname.endsWith('/evaluations') || location.pathname.startsWith('/performance-evaluations/')) || item.href === '/payments' && location.pathname.startsWith('/payments/') && location.pathname !== '/payments/new' && location.pathname !== '/payments/return' || item.href === '/payouts' && location.pathname.startsWith('/payouts/') || item.href === '/allowances' && location.pathname.startsWith('/allowances/') && location.pathname !== '/allowances/new' || item.href === '/budgets' && location.pathname.startsWith('/budgets/') && location.pathname !== '/budgets/new' || item.href === '/membership-reviews' && location.pathname.startsWith('/membership-reviews/') || item.href === '/membership' && location.pathname.startsWith('/membership/applications/') || item.href === '/personnel' && location.pathname.startsWith('/personnel/') && location.pathname !== '/personnel/organization' || item.href === '/projects' && location.pathname.startsWith('/projects/') || item.href === '/activities' && location.pathname.startsWith('/activities/') || item.href === '/assignments' && location.pathname.startsWith('/assignments/') || item.href === '/attendance' && location.pathname.startsWith('/attendance/') && location.pathname !== '/attendance/today' && location.pathname !== '/attendance/reports' || item.href === '/volunteers' && location.pathname.startsWith('/volunteers/') && location.pathname !== '/volunteers/register' || item.href === '/applications' && location.pathname.startsWith('/applications/') || item.href === '/areas' && location.pathname.startsWith('/areas/') || item.href === '/branches' && location.pathname.startsWith('/branches/') || item.href === '/users' && location.pathname.startsWith('/users/') || item.href === '/facilities' && location.pathname.startsWith('/facilities/')) ? 'page' : undefined}>{t(item.label)}</a>)
  const groups = <>
    {canReadPortfolio(identity,'project-manager')&&<Accordion id="nav-projects" label={t('projectsNav')} initialOpen>{links([{href:'/projects',label:'projectsNav'}])}</Accordion>}
    {(canReadSupervisedTasks(identity) || canReadTaskWorkflow(identity) || canReadMyTaskProgress(identity) || canReadEvaluations(identity)) && <Accordion id="nav-tasks" label={t('taskAssignmentsNav')} initialOpen>{links([...(canReadSupervisedTasks(identity) ? [{ href: '/tasks/supervised', label: 'supervisedTasksNav' as const }] : []), ...(canReadTaskWorkflow(identity) ? [{ href: '/task-assignments', label: 'taskAssignmentsNav' as const }] : []), ...(canReadMyTaskProgress(identity) ? [{ href: '/task-progress/my', label: 'myTaskProgressNav' as const }] : []), ...(canReadEvaluations(identity) ? [{ href: '/performance-evaluations', label: 'evaluationsNav' as const }] : [])])}</Accordion>}
    {(canReadActivities(identity) || canReadBranchProgress(identity)) && <Accordion id="nav-activities" label={t('activitiesNav')} initialOpen>{links([...(canReadActivities(identity) ? [{ href: '/activities', label: 'activitiesNav' as const }] : []), ...(canReadBranchProgress(identity) ? [{ href: '/branch-progress', label: 'branchProgressNav' as const }] : [])])}</Accordion>}
    {canReadAssignments(identity) && <Accordion id="nav-assignments" label={t('assignmentsNav')} initialOpen>{links([{ href: '/assignments', label: 'assignmentsNav' }])}</Accordion>}
    {(canReadAttendance(identity) || canReadAttendanceToday(identity) || canReadAttendanceReports(identity)) && <Accordion id="nav-attendance" label={t('attendanceNav')} initialOpen>{links([...(canReadAttendance(identity) ? [{ href: '/attendance', label: 'attendanceNav' as const }] : []), ...(canReadAttendanceToday(identity) ? [{ href: '/attendance/today', label: 'attTodayNav' as const }] : []), ...(canReadAttendanceReports(identity) ? [{ href: '/attendance/reports', label: 'attReportsNav' as const }] : [])])}</Accordion>}
    {canReadPersonnel(identity) && <Accordion id="nav-personnel" label={t('personnelNav')} initialOpen>{links([{ href: '/personnel', label: 'personnelNav' }, { href: '/personnel/organization', label: 'personnelOrgNav' }])}</Accordion>}
    {(canReadOwnMembership(identity) || canReadMembershipReviews(identity)) && <Accordion id="nav-membership" label={t('membershipNav')} initialOpen>{links([...(canReadOwnMembership(identity) ? [{ href: '/membership', label: 'membershipNav' as const }, { href: '/membership/apply', label: 'membershipApplyNav' as const }, { href: '/membership/renew', label: 'membershipRenewNav' as const }] : []), ...(canReadMembershipReviews(identity) ? [{ href: '/membership-reviews', label: 'memReviewNav' as const }] : [])])}</Accordion>}
    {(canReadFinanceDashboard(identity) || canReadBudgets(identity) || canReadAllowances(identity) || canReadPayouts(identity) || canReadPayments(identity)) && <Accordion id="nav-finance" label={t('financeNav')} initialOpen>{links([...(canReadFinanceDashboard(identity) ? [{ href: '/finance/dashboard', label: 'financeDashboardNav' as const }] : []), ...(canReadBudgets(identity) ? [{ href: '/budgets', label: 'budgetsNav' as const }, ...(canWriteBudgets(identity) ? [{ href: '/budgets/new', label: 'budgetsNewNav' as const }] : [])] : []), ...(canReadAllowances(identity) ? [{ href: '/allowances', label: 'allowancesNav' as const }] : []), ...(canReadPayouts(identity) ? [{ href: '/payouts', label: 'payoutsNav' as const }] : []), ...(canReadPayments(identity) ? [{ href: '/payments', label: 'paymentsNav' as const }] : [])])}</Accordion>}
    {(canReadReports(identity) || canReadNotifications(identity)) && <Accordion id="nav-insights" label={t('navInsights')} initialOpen>{links([...(canReadReports(identity) ? [{ href: '/reports', label: 'reportsNav' as const }] : []), ...(canReadNotifications(identity) ? [{ href: '/notifications', label: 'notificationsNav' as const }] : [])])}</Accordion>}
    {canReadAreas(identity) && <Accordion id="nav-review" label={t('volunteerNav')} initialOpen>{links([{href:'/volunteers',label:'volunteerNav'},...(canReview(identity)?[{href:'/applications',label:'reviewNav' as const},{href:'/volunteers/register',label:'staffNav' as const}]:[])])}</Accordion>}
    {(canReadPortfolio(identity, 'users') || canReadAreas(identity) || canReadAudit(identity) || canManageSettings(identity) || canManageOrganizations(identity)) && <Accordion id="nav-administration" label={t('navAdministration')} initialOpen>{links([...(canManageOrganizations(identity) ? [{ href: '/organizations', label: 'organizationsNav' as const }] : []), ...(canReadPortfolio(identity,'users') ? [{ href: '/users', label: 'usersLink' as const }] : []), ...(canReadAreas(identity) ? [{ href: '/areas', label: 'orgAreas' as const }, { href: '/branches', label: 'orgBranchTitle' as const }, { href: '/facilities', label: 'facilityTitle' as const }] : []), ...(canReadAudit(identity) ? [{ href: '/audit', label: 'auditNav' as const }] : []), ...(canManageSettings(identity) ? [{ href: '/settings', label: 'settingsNav' as const }] : [])])}</Accordion>}
    {overview.length > 0 && <Accordion id="nav-workspaces" label={t('navWorkspaces')} initialOpen>{links(overview)}</Accordion>}
    {canManageAccount(identity) && <Accordion id="nav-account" label={t('acctLink')}>{links([{ href: '/account', label: 'acctLink' }, ...(canReadOwnApplication(identity) ? [{ href: '/my-application', label: 'appLink' as const }] : []), { href: '/sign-in', label: 'navAllWorkspaces' }])}</Accordion>}
  </>
  if (mobile) return <aside className="mobile-navigation-dock">
    <Button ref={trigger} className="mobile-navigation-button" aria-haspopup="dialog" aria-expanded={open} aria-controls="mobile-navigation-sheet" onClick={() => setOpen(true)}><ListIcon size={22} aria-hidden="true" />{t('navMain')}</Button>
    <dialog id="mobile-navigation-sheet" className="mobile-navigation-sheet" ref={dialog} aria-labelledby="mobile-navigation-title" onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }} onClick={event => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientY < bounds.top || event.clientX < bounds.left || event.clientX > bounds.right) setOpen(false) } }}>
      <div className="mobile-navigation-heading"><h2 id="mobile-navigation-title">{t('navMain')}</h2><Button className="mobile-navigation-close" aria-label={t('navClose')} onClick={() => setOpen(false)}><XIcon size={23} aria-hidden="true" /></Button></div>
      <nav aria-label={t('navMain')}>{groups}</nav>
    </dialog>
  </aside>
  return <aside className="workspace-sidebar"><nav aria-label={t('navMain')}><p className="eyebrow navigation-heading">{t('navMain')}</p>{groups}</nav></aside>
}
