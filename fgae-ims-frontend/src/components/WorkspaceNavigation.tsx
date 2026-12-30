import { canReview } from '../services/contracts/review'
import { canReadActivities, canReadBranchProgress } from '../services/contracts/activities'
import { canReadAssignments } from '../services/contracts/assignments'
import { canReadAttendance } from '../services/contracts/attendance'
import { canReadAttendanceReview } from '../services/adapters/live-attendance-review'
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
import { canAccessMyAllowances, canReadVolunteerProfilesOrRequests } from '../services/contracts/volunteer-extras'
import { canReadAreas } from '../services/contracts/areas'
import { canReadOwnApplication } from '../services/contracts/application'
import { useEffect, useMemo, useRef, useState } from 'react'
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
import { canReadVolunteerPaymentHistory } from '../services/contracts/volunteer-module'

type NavItem = { href: string; label: TranslationKey }
type NavGroup = { id: string; label: TranslationKey; items: NavItem[] }

function isNavItemActive(href: string, pathname = location.pathname): boolean {
  return (
    pathname === href ||
    (href === '/task-assignments' && pathname.startsWith('/task-assignments/') && !pathname.endsWith('/evaluations')) ||
    (href === '/performance-evaluations' && (pathname.endsWith('/evaluations') || pathname.startsWith('/performance-evaluations/'))) ||
    (href === '/payments' && pathname.startsWith('/payments/') && pathname !== '/payments/new' && pathname !== '/payments/return') ||
    (href === '/payouts' && pathname.startsWith('/payouts/')) ||
    (href === '/allowances' && pathname.startsWith('/allowances/') && pathname !== '/allowances/new' && pathname !== '/allowances/my') ||
    (href === '/budgets' && pathname.startsWith('/budgets/') && pathname !== '/budgets/new') ||
    (href === '/membership-reviews' && pathname.startsWith('/membership-reviews/')) ||
    (href === '/membership' && pathname.startsWith('/membership/applications/')) ||
    (href === '/personnel' && pathname.startsWith('/personnel/') && pathname !== '/personnel/organization') ||
    (href === '/projects' && pathname.startsWith('/projects/')) ||
    (href === '/activities' && pathname.startsWith('/activities/')) ||
    (href === '/assignments' && pathname.startsWith('/assignments/')) ||
    (href === '/attendance' && pathname.startsWith('/attendance/') && pathname !== '/attendance/today' && pathname !== '/attendance/reports' && pathname !== '/attendance/review') ||
    (href === '/volunteers' && pathname.startsWith('/volunteers/') && pathname !== '/volunteers/register') ||
    (href === '/applications' && pathname.startsWith('/applications/')) ||
    (href === '/areas' && pathname.startsWith('/areas/')) ||
    (href === '/branches' && pathname.startsWith('/branches/')) ||
    (href === '/users' && pathname.startsWith('/users/')) ||
    (href === '/facilities' && pathname.startsWith('/facilities/'))
  )
}

export function WorkspaceNavigation() {
  const { t } = useLocale()
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 1200px)').matches)
  const [open, setOpen] = useState(false)
  const [manualOpenGroup, setManualOpenGroup] = useState<string | null | undefined>(undefined)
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

  const navGroups = useMemo<NavGroup[]>(() => {
    if (!identity || identity.mustChangePassword) return []
    const overview: NavItem[] = []
    if (canReadOverview(identity)) overview.push({ href: '/workspaces/super-admin', label: 'homeLink' })
    if (canReadHr(identity)) overview.push({ href: '/workspaces/hr', label: 'hrLink' })
    managerKinds.filter(kind => canReadManager(identity, kind)).forEach(kind => overview.push({ href: `/workspaces/${kind}`, label: kind === 'area-manager' ? 'areaLink' : kind === 'branch-manager' ? 'branchLink' : 'vmLink' }))
    participantKinds.filter(kind => canReadParticipant(identity, kind)).forEach(kind => overview.push({ href: `/workspaces/${kind}`, label: kind === 'field-supervisor' ? 'supervisorLink' : kind === 'finance-officer' ? 'financeLink' : 'volunteerLink' }))
    portfolioKinds.filter(kind => kind !== 'users' && canReadPortfolio(identity, kind)).forEach(kind => overview.push({ href: portfolioPath(kind), label: kind === 'project-manager' ? 'projectLink' : 'memberLink' }))

    const groups: NavGroup[] = []
    if (canReadPortfolio(identity, 'project-manager')) {
      groups.push({ id: 'nav-projects', label: 'projectsNav', items: [{ href: '/projects', label: 'projectsNav' }] })
    }
    const taskItems: NavItem[] = [
      ...(canReadSupervisedTasks(identity) ? [{ href: '/tasks/supervised', label: 'supervisedTasksNav' as const }] : []),
      ...(canReadTaskWorkflow(identity) ? [{ href: '/task-assignments', label: 'taskAssignmentsNav' as const }] : []),
      ...(canReadMyTaskProgress(identity) ? [{ href: '/task-progress/my', label: 'myTaskProgressNav' as const }] : []),
      ...(canReadEvaluations(identity) ? [{ href: '/performance-evaluations', label: 'evaluationsNav' as const }] : []),
    ]
    if (taskItems.length) groups.push({ id: 'nav-tasks', label: 'taskAssignmentsNav', items: taskItems })

    const activityItems: NavItem[] = [
      ...(canReadActivities(identity) ? [{ href: '/activities', label: 'activitiesNav' as const }] : []),
      ...(canReadBranchProgress(identity) ? [{ href: '/branch-progress', label: 'branchProgressNav' as const }] : []),
    ]
    if (activityItems.length) groups.push({ id: 'nav-activities', label: 'activitiesNav', items: activityItems })

    if (canReadAssignments(identity)) groups.push({ id: 'nav-assignments', label: 'assignmentsNav', items: [{ href: '/assignments', label: 'assignmentsNav' }] })

    const attendanceItems: NavItem[] = [
      ...(canReadAttendance(identity) ? [{ href: '/attendance', label: 'attendanceNav' as const }] : []),
      ...(canReadAttendanceReview(identity) ? [{ href: '/attendance/review', label: 'attendanceReviewNav' as const }] : []),
      ...(canReadAttendanceToday(identity) ? [{ href: '/attendance/today', label: 'attTodayNav' as const }] : []),
      ...(canReadAttendanceReports(identity) ? [{ href: '/attendance/reports', label: 'attReportsNav' as const }] : []),
    ]
    if (attendanceItems.length) groups.push({ id: 'nav-attendance', label: 'attendanceNav', items: attendanceItems })

    if (canReadPersonnel(identity)) {
      groups.push({ id: 'nav-personnel', label: 'personnelNav', items: [{ href: '/personnel', label: 'personnelNav' }, { href: '/personnel/organization', label: 'personnelOrgNav' }] })
    }

    const membershipItems: NavItem[] = [
      ...(canReadOwnMembership(identity) ? [{ href: '/membership', label: 'membershipNav' as const }, { href: '/membership/apply', label: 'membershipApplyNav' as const }, { href: '/membership/renew', label: 'membershipRenewNav' as const }] : []),
      ...(canReadMembershipReviews(identity) ? [{ href: '/membership-reviews', label: 'memReviewNav' as const }] : []),
    ]
    if (membershipItems.length) groups.push({ id: 'nav-membership', label: 'membershipNav', items: membershipItems })

    const financeItems: NavItem[] = [
      ...(canReadFinanceDashboard(identity) ? [{ href: '/finance/dashboard', label: 'financeDashboardNav' as const }] : []),
      ...(canReadBudgets(identity) ? [{ href: '/budgets', label: 'budgetsNav' as const }, ...(canWriteBudgets(identity) ? [{ href: '/budgets/new', label: 'budgetsNewNav' as const }] : [])] : []),
      ...(canReadAllowances(identity) ? [{ href: '/allowances', label: 'allowancesNav' as const }] : []),
      ...(canAccessMyAllowances(identity) ? [{ href: '/allowances/my', label: 'myAllowancesNav' as const }] : []),
      ...(canReadPayouts(identity) ? [{ href: '/payouts', label: 'payoutsNav' as const }] : []),
      ...(canReadPayments(identity) ? [{ href: '/payments', label: 'paymentsNav' as const }] : []),
      ...(canReadVolunteerPaymentHistory(identity) ? [{ href: '/my-payments', label: 'myPaymentsNav' as const }] : []),
    ]
    if (financeItems.length) groups.push({ id: 'nav-finance', label: 'financeNav', items: financeItems })

    const insightItems: NavItem[] = [
      ...(canReadReports(identity) ? [{ href: '/reports', label: 'reportsNav' as const }] : []),
      ...(canReadNotifications(identity) ? [{ href: '/notifications', label: 'notificationsNav' as const }] : []),
    ]
    if (insightItems.length) groups.push({ id: 'nav-insights', label: 'navInsights', items: insightItems })

    if (canReadAreas(identity) || canReadVolunteerProfilesOrRequests(identity)) {
      groups.push({
        id: 'nav-review',
        label: 'volunteerNav',
        items: [
          ...(canReadAreas(identity) ? [{ href: '/volunteers', label: 'volunteerNav' as const }] : []),
          ...(canReadVolunteerProfilesOrRequests(identity) ? [{ href: '/volunteer-profiles', label: 'volunteerProfilesNav' as const }, { href: '/volunteer-project-requests', label: 'projectRequestsNav' as const }] : []),
          ...(canReadAreas(identity) && canReview(identity) ? [{ href: '/applications', label: 'reviewNav' as const }, { href: '/volunteers/register', label: 'staffNav' as const }] : []),
        ],
      })
    }

    const adminItems: NavItem[] = [
      ...(canManageOrganizations(identity) ? [{ href: '/organizations', label: 'organizationsNav' as const }] : []),
      ...(canReadPortfolio(identity, 'users') ? [{ href: '/users', label: 'usersLink' as const }] : []),
      ...(canReadAreas(identity) ? [{ href: '/areas', label: 'orgAreas' as const }, { href: '/branches', label: 'orgBranchTitle' as const }, { href: '/facilities', label: 'facilityTitle' as const }] : []),
      ...(canReadAudit(identity) ? [{ href: '/audit', label: 'auditNav' as const }] : []),
      ...(canManageSettings(identity) ? [{ href: '/settings', label: 'settingsNav' as const }] : []),
    ]
    if (adminItems.length) groups.push({ id: 'nav-administration', label: 'navAdministration', items: adminItems })

    if (overview.length > 0) groups.push({ id: 'nav-workspaces', label: 'navWorkspaces', items: overview })

    if (canManageAccount(identity)) {
      groups.push({
        id: 'nav-account',
        label: 'acctLink',
        items: [
          { href: '/account', label: 'acctLink' },
          ...(canReadOwnApplication(identity) ? [{ href: '/my-application', label: 'appLink' as const }] : []),
          { href: '/sign-in', label: 'navAllWorkspaces' },
        ],
      })
    }
    return groups
  }, [identity])

  if (!identity || identity.mustChangePassword) return null

  // Hick's Law: only the group containing the active route opens by default; opening another collapses siblings.
  const activeGroupId =
    navGroups.find(g => g.items.some(item => isNavItemActive(item.href)))?.id ??
    navGroups.find(g => g.id === 'nav-workspaces')?.id ??
    navGroups[0]?.id ??
    null
  const expandedGroupId = manualOpenGroup === undefined ? activeGroupId : manualOpenGroup

  const links = (items: NavItem[]) =>
    items.map(item => (
      <a
        key={item.href}
        href={item.href}
        aria-label={`${t('navGoTo')}: ${t(item.label)}`}
        aria-current={isNavItemActive(item.href) ? 'page' : undefined}
      >
        {t(item.label)}
      </a>
    ))

  const groups = navGroups.map(group => (
    <Accordion
      key={group.id}
      id={group.id}
      label={t(group.label)}
      open={expandedGroupId === group.id}
      onToggle={() => setManualOpenGroup(expandedGroupId === group.id ? null : group.id)}
    >
      {links(group.items)}
    </Accordion>
  ))

  if (mobile) return <aside className="mobile-navigation-dock">
    <Button ref={trigger} className="mobile-navigation-button" aria-haspopup="dialog" aria-expanded={open} aria-controls="mobile-navigation-sheet" onClick={() => setOpen(true)}><ListIcon size={22} aria-hidden="true" />{t('navMain')}</Button>
    <dialog id="mobile-navigation-sheet" className="mobile-navigation-sheet" ref={dialog} aria-labelledby="mobile-navigation-title" onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }} onClick={event => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientY < bounds.top || event.clientX < bounds.left || event.clientX > bounds.right) setOpen(false) } }}>
      <div className="mobile-navigation-heading"><h2 id="mobile-navigation-title">{t('navMain')}</h2><Button className="mobile-navigation-close" aria-label={t('navClose')} onClick={() => setOpen(false)}><XIcon size={23} aria-hidden="true" /></Button></div>
      <nav aria-label={t('navMain')}>{groups}</nav>
    </dialog>
  </aside>
  return <aside className="workspace-sidebar"><nav aria-label={t('navMain')}><p className="eyebrow navigation-heading">{t('navMain')}</p>{groups}</nav></aside>
}
