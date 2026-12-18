import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { en, type TranslationKey } from './locales/en/auth'
import { am } from './locales/am/auth'

export type Locale = 'en' | 'am'
const LocaleContext = createContext<{ locale: Locale; setLocale: (locale: Locale) => void; t: (key: TranslationKey) => string } | null>(null)
function initialLocale(): Locale {
  try { return localStorage.getItem('fgae.locale') === 'am' ? 'am' : 'en' } catch { return 'en' }
}
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(initialLocale)
  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = 'ltr'
    document.title = (locale === 'am' ? am : en)[window.location.pathname === '/attendance/new' ? 'attendanceCreateTitle' : /^\/attendance\/(?!new$)[^/]+\/edit$/.test(window.location.pathname) ? 'attendanceEditTitle' : /^\/attendance\/(?!new$)[^/]+$/.test(window.location.pathname) ? 'attendanceDetailTitle' : window.location.pathname === '/attendance' ? 'attendanceTitle' : window.location.pathname === '/branch-progress' ? 'branchProgressTitle' : window.location.pathname === '/assignments/new' ? 'assignmentCreateTitle' : /^\/assignments\/(?!new$)[^/]+\/edit$/.test(window.location.pathname) ? 'assignmentEditTitle' : /^\/assignments\/(?!new$)[^/]+$/.test(window.location.pathname) ? 'assignmentDetailTitle' : window.location.pathname === '/assignments' ? 'assignmentsTitle' : window.location.pathname === '/activities/new' ? 'activityCreateTitle' : /^\/activities\/(?!new$)[^/]+\/edit$/.test(window.location.pathname) ? 'activityEditTitle' : /^\/activities\/(?!new$)[^/]+\/allocate$/.test(window.location.pathname) ? 'activityAllocateTitle' : /^\/activities\/(?!new$)[^/]+$/.test(window.location.pathname) ? 'activityDetailTitle' : window.location.pathname === '/activities' ? 'activitiesTitle' : /^\/projects\/[^/]+\/edit$/.test(window.location.pathname) ? 'projectEditTitle' : window.location.pathname.startsWith('/projects') ? 'projectsNav' : window.location.pathname === '/facilities/new' ? 'facilityCreate' : /^\/facilities\/[^/]+\/edit$/.test(window.location.pathname) ? 'facilityEdit' : /^\/facilities\/(?!new$)[^/]+$/.test(window.location.pathname) ? 'facilityDetail' : window.location.pathname === '/facilities' ? 'facilityTitle' : /^\/branches\/[^/]+\/edit$/.test(window.location.pathname) ? 'branchEdit' : /^\/branches\/(?!new$)[^/]+$/.test(window.location.pathname) ? 'branchDetail' : window.location.pathname === '/branches' ? 'orgBranchTitle' : window.location.pathname === '/branches/new' ? 'branchCreate' : /^\/areas\/[^/]+\/edit$/.test(window.location.pathname) ? 'orgEdit' : window.location.pathname === '/areas/new' ? 'orgCreate' : window.location.pathname === '/areas' ? 'orgAreas' : window.location.pathname.startsWith('/areas/') ? 'orgDetail' : window.location.pathname === '/users/new' ? 'uaCreate' : /^\/users\/[^/]+\/edit$/.test(window.location.pathname) ? 'uaEdit' : /^\/users\/[^/]+$/.test(window.location.pathname) ? 'uaDetails' : window.location.pathname === '/workspaces/project-manager' ? 'projectTitle' : window.location.pathname === '/workspaces/member' ? 'memberTitle' : window.location.pathname === '/users' ? 'usersTitle' : window.location.pathname === '/workspaces/field-supervisor' ? 'supervisorTitle' : window.location.pathname === '/workspaces/finance-officer' ? 'financeTitle' : window.location.pathname === '/workspaces/volunteer' ? 'volunteerTitle' : window.location.pathname === '/workspaces/area-manager' ? 'areaTitle' : window.location.pathname === '/workspaces/branch-manager' ? 'branchTitle' : window.location.pathname === '/workspaces/volunteer-manager' ? 'vmTitle' : window.location.pathname === '/workspaces/hr' ? 'hrTitle' : window.location.pathname === '/workspaces/super-admin' ? 'homeTitle' : window.location.pathname === '/account' ? 'acctTitle' : window.location.pathname === '/my-application/edit' ? 'corrTitle' : window.location.pathname === '/my-application' ? 'appTitle' : window.location.pathname === '/register' ? 'regTitle' : window.location.pathname === '/first-login' ? 'firstTitle' : window.location.pathname === '/reset-password' ? 'resetTitle' : window.location.pathname === '/forgot-password' ? 'recoveryTitle' : 'title']
    try { localStorage.setItem('fgae.locale', locale) } catch { /* The current form remains usable if storage is disabled. */ }
  }, [locale])
  return <LocaleContext.Provider value={{ locale, setLocale, t: key => (locale === 'am' ? am : en)[key] }}>{children}</LocaleContext.Provider>
}
export function useLocale() {
  const context = useContext(LocaleContext)
  if (!context) throw new Error('LocaleProvider is required')
  return context
}
