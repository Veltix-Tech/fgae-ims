import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { organizationService } from '@organizations-adapter'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
import { AccordionSelect } from '../../components/Accordion'
import { AnimatedResults } from '../../components/AnimatedResults'
import { Button } from '../../components/Button'
import { SessionNotice } from '../../components/SessionNotice'
import { useLocale } from '../../i18n/locale'
import { organizationError, useOrganizationSession } from './useOrganizationSession'
import { useUnsavedGuard } from '../assignments/AssignmentShared'
import {
  canManageOrganizations,
  organizationStatuses,
  validateOrganizationInput,
  type OrganizationRecord,
  type OrganizationSnapshot,
  type OrganizationStatus,
} from '../../services/contracts/organizations'
import { projectDate } from '../projects/Projects'
import { organizationsCopy } from './orgCopy'

export function Organizations() {
  const { locale, t } = useLocale()
  const c = organizationsCopy[locale]

  const loader = useCallback((signal: AbortSignal) => organizationService.load(signal), [])
  const { data, busy, error, load } = useOrganizationSession<OrganizationSnapshot>(loader, canManageOrganizations)

  const [editing, setEditing] = useState<OrganizationRecord | 'new' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [q, setQ] = useState(() => new URLSearchParams(location.search).get('q')?.slice(0, 120) ?? '')
  const [statusFilter, setStatusFilter] = useState(() => {
    const s = new URLSearchParams(location.search).get('status') ?? ''
    return organizationStatuses.some(x => x === s) ? s : ''
  })
  const [page, setPage] = useState(() => Math.max(1, Math.min(100000, Math.floor(Number(new URLSearchParams(location.search).get('page')) || 1))))
  const heading = useRef<HTMLHeadingElement>(null)
  const number = (n: number) => new Intl.NumberFormat(locale).format(n)

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['q', 'status', 'page']) url.searchParams.delete(k)
    if (q) url.searchParams.set('q', q)
    if (statusFilter) url.searchParams.set('status', statusFilter)
    if (page > 1) url.searchParams.set('page', String(page))
    history.replaceState(null, '', url)
  }, [q, statusFilter, page])

  const filtered = (data?.records ?? []).filter(r => {
    if (statusFilter && r.status !== statusFilter) return false
    const term = q.trim().toLocaleLowerCase()
    if (!term) return true
    return `${r.name} ${r.code} ${r.email ?? ''} ${r.address ?? ''} ${r.phone ?? ''}`.toLocaleLowerCase().includes(term)
  })
  const pages = Math.max(1, Math.ceil(filtered.length / 8))
  const current = Math.min(page, pages)
  const filterCount = Number(!!statusFilter)

  const tableLabels = {
    '--label-2': `"${c.contactCol}"`,
    '--label-3': `"${c.addressCol}"`,
    '--label-4': `"${c.statusCol}"`,
    '--label-5': `"${c.updatedCol}"`,
    '--label-6': `"${c.actionsCol}"`,
  } as CSSProperties

  return (
    <section className="workspace-page areas-page review-page finance-page membership-page motion-enter" aria-labelledby="organizations-heading">
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="organizations-heading">{c.title}</h1>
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
        <div className="membership-stack">
          {notice && (
            <div className="membership-banner" data-tone="ok" role="status">
              <p>{notice}</p>
            </div>
          )}

          {editing && (
            <OrganizationFormPanel
              key={editing === 'new' ? 'new' : `${editing.id}:${editing.version}`}
              record={editing === 'new' ? null : editing}
              onCancel={() => setEditing(null)}
              onSaved={async message => {
                setEditing(null)
                setNotice(message)
                await load()
              }}
              reload={load}
            />
          )}

          <section className="application-card area-directory">
            <div className="directory-toolbar">
              <h2>{c.title}</h2>
              {!editing && (
                <Button className="primary directory-create" type="button" onClick={() => { setNotice(null); setEditing('new') }}>
                  <PlusIcon size={18} aria-hidden="true" />
                  {c.createButton}
                </Button>
              )}
            </div>

            <dl className="review-facts activity-metrics finance-metrics payment-metrics">
              <div><dt>{c.totalMetric}</dt><dd>{number(data.records.length)}</dd></div>
              <div><dt>{c.activeMetric}</dt><dd className="finance-available">{number(data.records.filter(r => r.status === 'ACTIVE').length)}</dd></div>
              <div><dt>{c.inactiveMetric}</dt><dd>{number(data.records.filter(r => r.status === 'INACTIVE').length)}</dd></div>
            </dl>

            <search className="facility-tools">
              <div className="facility-search">
                <MagnifyingGlassIcon size={20} aria-hidden="true" />
                <label className="sr-only" htmlFor="organizations-search">{c.search}</label>
                <input
                  id="organizations-search"
                  type="search"
                  maxLength={120}
                  placeholder={c.search}
                  value={q}
                  onChange={e => { setQ(e.target.value); setPage(1) }}
                />
              </div>
              <Button id="organizations-filters-toggle" className="secondary facility-filter-toggle" aria-expanded={filtersOpen} aria-controls="organizations-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
                <SlidersHorizontalIcon size={18} aria-hidden="true" />
                {c.filters}
                {filterCount > 0 && <span className="application-count">{number(filterCount)}</span>}
                <CaretDownIcon size={16} aria-hidden="true" />
              </Button>
              <Button id="organizations-refresh" className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void load()}>
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </search>

            <div id="organizations-filter-panel" className="accordion-panel facility-filter-panel" data-open={filtersOpen} aria-hidden={!filtersOpen} inert={!filtersOpen}>
              <div className="accordion-content">
                <div className="facility-filter-fields">
                  <AccordionSelect
                    id="organizations-status-filter"
                    label={c.statusFilter}
                    value={statusFilter}
                    options={[{ value: '', label: c.allStatuses }, ...organizationStatuses.map(s => ({ value: s, label: c[s] }))]}
                    onChange={v => { setStatusFilter(v); setPage(1) }}
                  />
                </div>
              </div>
            </div>

            {filterCount > 0 && (
              <div className="facility-filter-chips">
                <Button className="facility-filter-chip" onClick={() => { setStatusFilter(''); setPage(1) }} aria-label={`${c.removeFilter}: ${c.statusFilter}`}>
                  <span>{c[statusFilter as OrganizationStatus]}</span><XIcon size={14} aria-hidden="true" />
                </Button>
              </div>
            )}

            <div className="area-result-heading facility-result-heading">
              <h3 ref={heading} tabIndex={-1}>{c.results} <span className="application-count">{number(filtered.length)}</span></h3>
              {(q || filterCount > 0) && <Button className="text-button" onClick={() => { setQ(''); setStatusFilter(''); setPage(1) }}>{c.clearFilters}</Button>}
            </div>

            <AnimatedResults changeKey={JSON.stringify([q, statusFilter, current])}>
              {filtered.length ? (
                <div tabIndex={0} role="region" aria-labelledby="organizations-table-caption" className="table-wrapper finance-table-wrap">
                  <table className="finance-table organizations-table" style={tableLabels}>
                    <caption id="organizations-table-caption">{c.tableCaption}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{c.nameCol}</th>
                        <th scope="col">{c.contactCol}</th>
                        <th scope="col">{c.addressCol}</th>
                        <th scope="col">{c.statusCol}</th>
                        <th scope="col">{c.updatedCol}</th>
                        <th scope="col">{c.actionsCol}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.slice((current - 1) * 8, current * 8).map(r => (
                        <tr key={r.id}>
                          <th scope="row">
                            <span>{r.name}</span>
                            <span className="field-hint finance-cell-sub">{r.code}</span>
                          </th>
                          <td>
                            <span>{r.email ?? '—'}</span>
                            {r.phone && <span className="field-hint finance-cell-sub">{r.phone}</span>}
                          </td>
                          <td>{r.address ?? '—'}</td>
                          <td>
                            <span className="facility-status" data-state={r.status}><span aria-hidden="true" />{c[r.status]}</span>
                          </td>
                          <td><time dateTime={r.updatedAt}>{projectDate(r.updatedAt, locale)}</time></td>
                          <td>
                            <Button
                              className="secondary finance-row-btn"
                              type="button"
                              aria-label={`${c.editButton}: ${r.name}`}
                              onClick={() => { setNotice(null); setEditing(r) }}
                            >
                              {c.editButton}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="workspace-empty">{c.empty}</p>
              )}
            </AnimatedResults>

            <nav className="directory-pages" aria-label={t('portPage')}>
              <Button className="secondary" disabled={current <= 1} onClick={() => { setPage(current - 1); heading.current?.focus({ preventScroll: true }) }}>{t('portPrevious')}</Button>
              <span>{t('portPage')} {number(current)} {t('portOf')} {number(pages)}</span>
              <Button className="secondary" disabled={current >= pages} onClick={() => { setPage(current + 1); heading.current?.focus({ preventScroll: true }) }}>{t('portNext')}</Button>
            </nav>
            <p className="workspace-footnote">{c.footnote}</p>
          </section>
        </div>
      )}
    </section>
  )
}

function OrganizationFormPanel({
  record,
  onCancel,
  onSaved,
  reload,
}: {
  record: OrganizationRecord | null
  onCancel: () => void
  onSaved: (message: string) => Promise<void>
  reload: () => Promise<void>
}) {
  const { locale, t } = useLocale()
  const c = organizationsCopy[locale]

  const [code, setCode] = useState(record?.code ?? '')
  const [name, setName] = useState(record?.name ?? '')
  const [description, setDescription] = useState(record?.description ?? '')
  const [email, setEmail] = useState(record?.email ?? '')
  const [phone, setPhone] = useState(record?.phone ?? '')
  const [website, setWebsite] = useState(record?.website ?? '')
  const [address, setAddress] = useState(record?.address ?? '')
  const [status, setStatus] = useState<OrganizationStatus>(record?.status ?? 'ACTIVE')

  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [staleConflict, setStaleConflict] = useState(false)
  const [busy, setBusy] = useState(false)

  const leave = useRef(false)
  const operation = useRef<{ payload: string; key: string } | null>(null)

  const baseline = JSON.stringify({
    code: record?.code ?? '',
    name: record?.name ?? '',
    description: record?.description ?? '',
    email: record?.email ?? '',
    phone: record?.phone ?? '',
    website: record?.website ?? '',
    address: record?.address ?? '',
    status: record?.status ?? 'ACTIVE',
  })
  const current = JSON.stringify({ code, name, description, email, phone, website, address, status })
  useUnsavedGuard(current !== baseline, leave)

  const codeValid = /^[A-Z0-9_-]{1,50}$/.test(code.trim().toUpperCase())
  const nameValid = name.trim().length >= 1 && name.trim().length <= 150
  const emailValid = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const websiteValid = !website.trim() || /^https?:\/\//i.test(website.trim())

  const codeErr = !codeValid && (submitted || !!touched.code)
  const nameErr = !nameValid && (submitted || !!touched.name)
  const emailErr = !emailValid && (submitted || !!touched.email)
  const websiteErr = !websiteValid && (submitted || !!touched.website)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    setFormError(null)
    setStaleConflict(false)

    if (!codeValid) { setFormError(c.codeInvalid); document.getElementById('org-code')?.focus({ preventScroll: true }); return }
    if (!nameValid) { setFormError(c.nameInvalid); document.getElementById('org-name')?.focus({ preventScroll: true }); return }
    if (!emailValid) { setFormError(c.emailInvalid); document.getElementById('org-email')?.focus({ preventScroll: true }); return }
    if (!websiteValid) { setFormError(c.websiteInvalid); document.getElementById('org-website')?.focus({ preventScroll: true }); return }

    const body = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      description: description.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null,
      website: website.trim() || null,
      address: address.trim() || null,
      status,
    }
    const payload = JSON.stringify({ id: record?.id ?? null, ...body })
    if (!operation.current || operation.current.payload !== payload) {
      operation.current = { payload, key: crypto.randomUUID() }
    }

    setBusy(true)
    try {
      const validated = validateOrganizationInput({ ...body, idempotencyKey: operation.current.key })
      if (record) {
        await organizationService.update({ ...validated, id: record.id, version: record.version })
        leave.current = true
        await onSaved(c.savedEdit)
      } else {
        await organizationService.create(validated)
        leave.current = true
        await onSaved(c.savedCreate)
      }
    } catch (err) {
      const key = organizationError(err)
      if (key === 'orgStale') {
        setStaleConflict(true)
        setFormError(c.staleConflictNote)
      } else {
        setFormError(t(key))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="application-card" aria-labelledby="org-form-heading">
      <h2 id="org-form-heading">{record ? c.editHeading : c.createHeading}</h2>
      {formError && (
        <div className="feedback error" role="alert">
          <p>{formError}</p>
          {staleConflict && <Button className="secondary" type="button" onClick={() => void reload()}>{c.reloadButton}</Button>}
        </div>
      )}
      <form noValidate onSubmit={e => void onSubmit(e)}>
        <div className="finance-form-grid">
          <div className="field">
            <label htmlFor="org-code">{c.codeLabel} <span aria-hidden="true">*</span></label>
            <span id="org-code-help" className="field-hint">{c.codeHelp}</span>
            <input
              id="org-code"
              type="text"
              maxLength={50}
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={code}
              aria-invalid={codeErr ? 'true' : 'false'}
              aria-describedby={codeErr ? 'org-code-help org-code-error' : 'org-code-help'}
              onBlur={() => setTouched(p => ({ ...p, code: true }))}
              onChange={e => setCode(e.target.value)}
            />
            {codeErr && <span id="org-code-error" className="field-error">{c.codeInvalid}</span>}
          </div>
          <div className="field">
            <label htmlFor="org-name">{c.nameLabel} <span aria-hidden="true">*</span></label>
            <input
              id="org-name"
              type="text"
              maxLength={150}
              value={name}
              aria-invalid={nameErr ? 'true' : 'false'}
              aria-describedby={nameErr ? 'org-name-error' : undefined}
              onBlur={() => setTouched(p => ({ ...p, name: true }))}
              onChange={e => setName(e.target.value)}
            />
            {nameErr && <span id="org-name-error" className="field-error">{c.nameInvalid}</span>}
          </div>
          <div className="field">
            <label htmlFor="org-email">{c.emailLabel}</label>
            <input
              id="org-email"
              type="email"
              maxLength={255}
              value={email}
              aria-invalid={emailErr ? 'true' : 'false'}
              aria-describedby={emailErr ? 'org-email-error' : undefined}
              onBlur={() => setTouched(p => ({ ...p, email: true }))}
              onChange={e => setEmail(e.target.value)}
            />
            {emailErr && <span id="org-email-error" className="field-error">{c.emailInvalid}</span>}
          </div>
          <div className="field">
            <label htmlFor="org-phone">{c.phoneLabel}</label>
            <input id="org-phone" type="tel" maxLength={30} value={phone} onChange={e => setPhone(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="org-website">{c.websiteLabel}</label>
            <span id="org-website-help" className="field-hint">{c.websiteHelp}</span>
            <input
              id="org-website"
              type="url"
              maxLength={255}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={website}
              aria-invalid={websiteErr ? 'true' : 'false'}
              aria-describedby={websiteErr ? 'org-website-help org-website-error' : 'org-website-help'}
              onBlur={() => setTouched(p => ({ ...p, website: true }))}
              onChange={e => setWebsite(e.target.value)}
            />
            {websiteErr && <span id="org-website-error" className="field-error">{c.websiteInvalid}</span>}
          </div>
          <div className="field">
            <label htmlFor="org-address">{c.addressLabel}</label>
            <input id="org-address" type="text" maxLength={500} value={address} onChange={e => setAddress(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="org-description">{c.descriptionLabel}</label>
          <textarea id="org-description" rows={2} maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} />
        </div>

        <fieldset className="membership-category-fieldset">
          <legend>{c.statusLegend}</legend>
          <div className="membership-radio-grid">
            {organizationStatuses.map(s => {
              const selected = status === s
              return (
                <label key={s} htmlFor={`org-status-${s}`} className={`membership-radio-card${selected ? ' is-selected' : ''}`}>
                  <input id={`org-status-${s}`} type="radio" name="orgStatus" value={s} checked={selected} onChange={() => setStatus(s)} />
                  <span className="membership-radio-copy">
                    <strong>{c[s]}</strong>
                    <span className="field-hint">{c[`${s}Help` as keyof typeof c]}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <div className="review-actions">
          <Button className="secondary" type="button" onClick={onCancel}>{c.cancelButton}</Button>
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? c.saving : record ? c.saveEdit : c.saveCreate}
          </Button>
        </div>
      </form>
    </section>
  )
}
