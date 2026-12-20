import { useCallback, useRef, useState } from 'react'
import { notificationService } from '@notifications-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from '../organization/useOrganizationSession'
import {
  canReadNotifications,
  notificationCategories,
  type NotificationItem,
  type NotificationSnapshot,
} from '../../services/contracts/notifications'
import { membershipMoney } from '../membership/Membership'
import { projectDate } from '../projects/Projects'
import { reportCopy } from '../reports/copy'
import { notificationCopy } from './copy'

export function Notifications() {
  const { locale, t } = useLocale()
  const c = notificationCopy[locale]

  const loader = useCallback(
    (signal: AbortSignal) => notificationService.load(signal),
    [],
  )
  const { data, busy, error, load } = useOrganizationSession<NotificationSnapshot>(
    loader,
    canReadNotifications,
  )

  const [readOverride, setReadOverride] = useState<{ at: string; ids: Set<string> } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [mutatingId, setMutatingId] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState('')
  const [readFilter, setReadFilter] = useState('')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  const activeOverride = data && readOverride?.at === data.generatedAt ? readOverride.ids : null
  const items: NotificationItem[] = data
    ? data.items.map(i => (activeOverride ? { ...i, read: activeOverride.has(i.id) || i.read } : i))
    : []
  const unreadCount = items.filter(i => !i.read).length
  const readCount = items.length - unreadCount

  async function onMarkRead(id: string) {
    setMutatingId(id)
    setActionError(null)
    try {
      const res = await notificationService.markRead(id)
      if (data) setReadOverride({ at: data.generatedAt, ids: new Set(res.readIds) })
    } catch (err) {
      setActionError(t(organizationError(err)))
    } finally {
      setMutatingId(null)
    }
  }

  async function onMarkAll() {
    setMutatingId('__all__')
    setActionError(null)
    try {
      const res = await notificationService.markAllRead()
      if (data) setReadOverride({ at: data.generatedAt, ids: new Set(res.readIds) })
    } catch (err) {
      setActionError(t(organizationError(err)))
    } finally {
      setMutatingId(null)
    }
  }

  const filterCount = Number(!!readFilter) + Number(!!category)
  const filtered = items.filter(i => {
    if (readFilter === 'unread' && i.read) return false
    if (readFilter === 'read' && !i.read) return false
    if (category && i.category !== category) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    const kindLabel = c[`kind_${i.kind}` as keyof typeof c] as string
    return `${kindLabel} ${i.params.title} ${i.params.status ?? ''} ${i.params.reference ?? ''}`
      .toLocaleLowerCase()
      .includes(term)
  })

  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)

  const clear = () => {
    setQ('')
    setReadFilter('')
    setCategory('')
    setPage(1)
  }

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="notifications-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="notifications-heading">{c.title}</h1>
          <p className="form-subtitle">{c.intro}</p>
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
        <section className="application-card area-directory">
          <div className="directory-toolbar">
            <h2>{c.title}</h2>
            <Button
              className="secondary directory-create"
              type="button"
              disabled={unreadCount === 0 || mutatingId !== null}
              onClick={() => void onMarkAll()}
            >
              <CheckIcon size={18} aria-hidden="true" />
              {c.markAllRead}
            </Button>
          </div>

          {actionError && (
            <div className="feedback error" role="alert" style={{ marginTop: '12px' }}><p>{actionError}</p></div>
          )}

          <dl className="review-facts activity-metrics finance-metrics payment-metrics">
            <div><dt>{c.totalMetric}</dt><dd>{number(items.length)}</dd></div>
            <div><dt>{c.unreadMetric}</dt><dd className={unreadCount > 0 ? 'finance-available' : undefined}>{number(unreadCount)}</dd></div>
            <div><dt>{c.readMetric}</dt><dd>{number(readCount)}</dd></div>
          </dl>

          <search className="facility-tools">
            <div className="facility-search">
              <MagnifyingGlassIcon size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="notifications-search">{c.search}</label>
              <input
                id="notifications-search"
                type="search"
                maxLength={120}
                placeholder={c.search}
                value={q}
                onChange={e => { setQ(e.target.value); setPage(1) }}
              />
            </div>
            <Button
              id="notifications-filters-toggle"
              className="secondary facility-filter-toggle"
              aria-expanded={filtersOpen}
              aria-controls="notifications-filter-panel"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontalIcon size={18} aria-hidden="true" />
              {c.filters}
              {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
              <CaretDownIcon size={16} aria-hidden="true" />
            </Button>
            <Button id="notifications-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
              <ArrowClockwiseIcon size={19} aria-hidden="true" />
            </Button>
          </search>

          <div id="notifications-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
            <div className="accordion-content">
              <div className="facility-filter-fields">
                <AccordionSelect
                  id="notifications-read-filter"
                  label={c.readFilter}
                  value={readFilter}
                  options={[
                    { value: '', label: c.allStates },
                    { value: 'unread', label: c.unreadOnly },
                    { value: 'read', label: c.readOnly },
                  ]}
                  onChange={v => { setReadFilter(v); setPage(1) }}
                />
                <AccordionSelect
                  id="notifications-category-filter"
                  label={c.categoryFilter}
                  value={category}
                  options={[
                    { value: '', label: c.allCategories },
                    ...notificationCategories.map(cat => ({ value: cat, label: c[`cat_${cat}` as keyof typeof c] as string })),
                  ]}
                  onChange={v => { setCategory(v); setPage(1) }}
                />
              </div>
            </div>
          </div>

          {filterCount > 0 && (
            <div className="facility-filter-chips">
              {readFilter && (
                <Button className="facility-filter-chip" onClick={() => { setReadFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.readFilter}`}>
                  <span>{readFilter === 'unread' ? c.unreadOnly : c.readOnly}</span><XIcon size={14} aria-hidden="true" />
                </Button>
              )}
              {category && (
                <Button className="facility-filter-chip" onClick={() => { setCategory(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.categoryFilter}`}>
                  <span>{c[`cat_${category}` as keyof typeof c] as string}</span><XIcon size={14} aria-hidden="true" />
                </Button>
              )}
            </div>
          )}

          <div className="area-result-heading facility-result-heading">
            <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
            <span className="sr-only" role="status">{c.results}: {number(filtered.length)}</span>
            {(q || filterCount > 0) && <Button className="text-button" onClick={clear}>{t('portClear')}</Button>}
          </div>

          <AnimatedResults changeKey={JSON.stringify([q, readFilter, category, current])}>
            {filtered.length ? (
              <ul className="project-history-list notice-list">
                {filtered.slice((current - 1) * 8, current * 8).map(item => (
                  <li key={item.id} className={item.read ? 'notice-item is-read' : 'notice-item is-unread'}>
                    <div className="project-history-head">
                      <div className="notice-item-head">
                        <span className="facility-status" data-state={item.read ? 'CANCELLED' : 'SUBMITTED'}>
                          <span aria-hidden="true" />
                          {item.read ? c.statusRead : c.statusUnread}
                        </span>
                        <strong>{c[`kind_${item.kind}` as keyof typeof c] as string}</strong>
                      </div>
                      <time dateTime={item.createdAt}>{projectDate(item.createdAt, locale)}</time>
                    </div>
                    <p className="notice-item-body">
                      {item.params.title}
                      {item.params.status ? ` · ${(reportCopy[locale][`st_${item.params.status}` as keyof typeof reportCopy['en']] as string | undefined) ?? item.params.status}` : ''}
                      {typeof item.params.amountMinor === 'number' ? ` · ${membershipMoney(item.params.amountMinor, locale)}` : ''}
                      {item.params.reference ? ` · ${item.params.reference}` : ''}
                    </p>
                    <div className="activity-detail-actions">
                      {item.href && (
                        <a className="secondary action-link finance-row-btn" href={item.href}>{c.openRecord}</a>
                      )}
                      {!item.read && (
                        <Button
                          className="primary finance-row-btn"
                          type="button"
                          disabled={mutatingId !== null}
                          onClick={() => void onMarkRead(item.id)}
                        >
                          {c.markRead}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="workspace-empty">{items.length ? c.empty : c.noRecords}</p>
            )}
          </AnimatedResults>

          <nav className="directory-pages" aria-label={t('portPage')}>
            <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
            <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
            <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
          </nav>
          <p className="workspace-footnote">{c.footnote}</p>
        </section>
      )}
    </section>
  )
}
