import { useEffect, useState, type CSSProperties } from 'react'
import { ArrowClockwiseIcon } from '@phosphor-icons/react'
import { Accordion, AccordionSelect } from '../../components/Accordion'
import { Button } from '../../components/Button'
import { useLocale } from '../../i18n/locale'
import { canReadAreas } from '../../services/contracts/areas'
import { employmentStatuses, type PersonnelSnapshot } from '../../services/contracts/personnel'
import { personnelCopy } from './copy'

const UNASSIGNED = '__unassigned__'

export function PersonnelOrganization({ data, reload }: { data: PersonnelSnapshot; reload: () => Promise<void> }) {
  const { locale, t } = useLocale()
  const c = personnelCopy[locale]
  const params = new URLSearchParams(location.search)

  const [area, setArea] = useState(() => params.get('area') ?? '')
  const [department, setDepartment] = useState(() => params.get('department') ?? '')
  const [employment, setEmployment] = useState(() => employmentStatuses.some(s => s === params.get('employment')) ? params.get('employment')! : '')

  const number = (n: number) => new Intl.NumberFormat(locale).format(n)
  const canOrg = canReadAreas(data.identity)

  const areas = [...new Map(data.branches.map(b => [b.areaId, { id: b.areaId, name: b.areaName }])).values()]
    .sort((a, b) => a.name.localeCompare(b.name))
  const departments = [...new Set(data.records.map(r => r.department.trim() || UNASSIGNED))]
    .sort((a, b) => (a === UNASSIGNED ? 1 : b === UNASSIGNED ? -1 : a.localeCompare(b)))

  useEffect(() => {
    const url = new URL(location.href)
    for (const k of ['area', 'department', 'employment']) url.searchParams.delete(k)
    for (const [k, v] of [
      ['area', area],
      ['department', department],
      ['employment', employment],
    ]) if (v) url.searchParams.set(k!, v)
    history.replaceState(null, '', url)
  }, [area, department, employment])

  const filteredRecords = data.records.filter(r => {
    if (area && r.areaId !== area) return false
    if (department) {
      const value = r.department.trim() || UNASSIGNED
      if (value !== department) return false
    }
    if (employment && r.employment !== employment) return false
    return true
  })

  const filteredBranches = data.branches
    .filter(b => !area || b.areaId === area)
    .map(b => {
      const staff = filteredRecords.filter(r => r.branchId === b.id)
      return {
        branch: b,
        staff,
        active: staff.filter(r => r.employment === 'ACTIVE').length,
        onLeave: staff.filter(r => r.employment === 'ON_LEAVE').length,
        ended: staff.filter(r => r.employment === 'ENDED').length,
        acctActive: staff.filter(r => r.account === 'ACTIVE').length,
        acctSuspended: staff.filter(r => r.account === 'SUSPENDED').length,
        acctNone: staff.filter(r => r.account === 'NONE').length,
      }
    })
    .filter(row => !department && !employment ? true : row.staff.length > 0)
    .sort((a, b) => a.branch.areaName.localeCompare(b.branch.areaName) || a.branch.name.localeCompare(b.branch.name))

  const deptGroups = [...new Map(
    filteredRecords.map(r => [r.department.trim() || UNASSIGNED, r.department.trim()]),
  ).entries()]
    .map(([key, raw]) => {
      const members = filteredRecords.filter(r => (r.department.trim() || UNASSIGNED) === key)
      return {
        key,
        label: raw || c.orgUnassignedUnit,
        raw,
        total: members.length,
        active: members.filter(r => r.employment === 'ACTIVE').length,
        branchCount: new Set(members.map(r => r.branchId)).size,
      }
    })
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))

  const linkedCount = filteredRecords.filter(r => r.linkedAccount).length
  const noAccountCount = filteredRecords.filter(r => r.account === 'NONE').length
  const hasFilters = Boolean(area || department || employment)

  const tableLabels = {
    '--label-2': `"${c.orgAreaCol}"`,
    '--label-3': `"${c.orgActiveCol}"`,
    '--label-4': `"${c.orgLeaveCol}"`,
    '--label-5': `"${c.orgEndedCol}"`,
    '--label-6': `"${c.orgAccountCol}"`,
    '--label-7': `"${c.orgActionCol}"`,
  } as CSSProperties

  return (
    <div className="personnel-org-stack">
      <section className="application-card">
        <div className="directory-toolbar">
          <div className="directory-toolbar-heading">
            <h2>{c.orgTitle}</h2>
            <p className="field-hint">{c.orgRosterNote}</p>
          </div>
          <div className="personnel-org-toolbar-actions">
            <a className="secondary action-link personnel-row-btn" href="/personnel">{c.backPersonnel}</a>
            <Button className="secondary facility-refresh" aria-label={c.refresh} title={c.refresh} onClick={() => void reload()}>
              <ArrowClockwiseIcon size={19} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <dl className="review-facts activity-metrics">
          <div><dt>{c.orgMetricsBranches}</dt><dd>{number(filteredBranches.length)}</dd></div>
          <div><dt>{c.orgMetricsActive}</dt><dd>{number(filteredRecords.filter(r => r.employment === 'ACTIVE').length)}</dd></div>
          <div><dt>{c.orgMetricsLinked}</dt><dd>{number(linkedCount)}</dd></div>
          <div><dt>{c.orgMetricsNoAccount}</dt><dd>{number(noAccountCount)}</dd></div>
        </dl>

        <search className="personnel-org-filters">
          {areas.length > 1 && (
            <AccordionSelect
              id="personnel-org-area"
              label={c.orgAreaFilter}
              value={area}
              options={[{ value: '', label: c.orgAllAreas }, ...areas.map(a => ({ value: a.id, label: a.name }))]}
              onChange={setArea}
            />
          )}
          <AccordionSelect
            id="personnel-org-department"
            label={c.orgDepartmentFilter}
            value={department}
            options={[
              { value: '', label: c.orgAllDepartments },
              ...departments.map(d => ({ value: d, label: d === UNASSIGNED ? c.orgUnassignedUnit : d })),
            ]}
            onChange={setDepartment}
          />
          <AccordionSelect
            id="personnel-org-employment"
            label={c.employmentFilter}
            value={employment}
            options={[{ value: '', label: c.allEmployment }, ...employmentStatuses.map(s => ({ value: s, label: c[s] }))]}
            onChange={setEmployment}
          />
          {hasFilters && (
            <Button className="text-button personnel-org-clear" onClick={() => { setArea(''); setDepartment(''); setEmployment('') }}>
              {t('portClear')}
            </Button>
          )}
        </search>

        {filteredBranches.length ? (
          <div tabIndex={0} role="region" aria-labelledby="personnel-org-table-caption" className="table-wrapper personnel-org-table-wrap">
            <table className="personnel-org-table" style={tableLabels}>
              <caption id="personnel-org-table-caption">{c.orgTableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{c.orgBranchCol}</th>
                  <th scope="col">{c.orgAreaCol}</th>
                  <th scope="col">{c.orgActiveCol}</th>
                  <th scope="col">{c.orgLeaveCol}</th>
                  <th scope="col">{c.orgEndedCol}</th>
                  <th scope="col">{c.orgAccountCol}</th>
                  <th scope="col">{c.orgActionCol}</th>
                </tr>
              </thead>
              <tbody>
                {filteredBranches.map(row => (
                  <tr key={row.branch.id}>
                    <th scope="row">
                      {canOrg ? (
                        <a className="text-link" href={`/branches/${encodeURIComponent(row.branch.id)}`}>{row.branch.name}</a>
                      ) : row.branch.name}
                    </th>
                    <td>{row.branch.areaName}</td>
                    <td className="personnel-org-num">{number(row.active)}</td>
                    <td className="personnel-org-num">{number(row.onLeave)}</td>
                    <td className="personnel-org-num">{number(row.ended)}</td>
                    <td>
                      <span className="personnel-org-acct-summary">
                        {number(row.acctActive)} / {number(row.acctSuspended)} / {number(row.acctNone)}
                      </span>
                      <span className="field-hint personnel-org-acct-hint">{c.orgAccountSummary}</span>
                    </td>
                    <td>
                      <a
                        className="secondary action-link personnel-row-btn"
                        href={`/personnel?branch=${encodeURIComponent(row.branch.id)}${employment ? `&employment=${encodeURIComponent(employment)}` : ''}`}
                        aria-label={`${c.orgViewBranchStaff}: ${row.branch.name}`}
                      >
                        {c.orgViewBranchStaff} ({number(row.staff.length)})
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="workspace-empty">{c.orgEmptyFiltered}</p>
        )}

        <p className="workspace-footnote">{c.orgFootnote}</p>
      </section>

      <section className="application-card" aria-labelledby="personnel-org-depts">
        <h2 id="personnel-org-depts">{c.orgDepartmentsHeading}</h2>
        <p className="step-intro">{c.orgDepartmentsNote}</p>
        {deptGroups.length ? (
          <ul className="personnel-org-dept-list">
            {deptGroups.map(dept => (
              <li key={dept.key}>
                <div>
                  <h3>{dept.label}</h3>
                  <p className="field-hint">
                    {number(dept.active)} {c.ACTIVE.toLocaleLowerCase()} · {number(dept.branchCount)} {c.orgDepartmentBranchesCount}
                  </p>
                </div>
                <div className="personnel-org-dept-actions">
                  <span className="personnel-org-dept-count">{number(dept.total)} {c.orgDepartmentStaffCount}</span>
                  {dept.raw && (
                    <a
                      className="secondary action-link personnel-row-btn"
                      href={`/personnel?q=${encodeURIComponent(dept.raw)}`}
                      aria-label={`${c.orgViewBranchStaff}: ${dept.label}`}
                    >
                      {c.orgViewBranchStaff}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="field-hint">{c.orgEmptyFiltered}</p>
        )}
      </section>

      <section className="application-card project-sections" aria-labelledby="personnel-org-roster">
        <h2 id="personnel-org-roster">{c.orgRosterHeading}</h2>
        <p className="step-intro">{c.orgRosterNote}</p>
        {filteredBranches.length ? filteredBranches.map((group, idx) => (
          <Accordion
            key={group.branch.id}
            id={`personnel-org-branch-${group.branch.id}`}
            label={`${group.branch.name} · ${group.branch.areaName} (${number(group.staff.length)})`}
            initialOpen={idx === 0}
            scrollable
          >
            {group.staff.length ? (
              <ul className="personnel-org-roster-list">
                {group.staff.map(person => (
                  <li key={person.id}>
                    <div className="personnel-org-roster-person">
                      <a className="activity-title-link" href={`/personnel/${encodeURIComponent(person.id)}`}>
                        {person.name}
                      </a>
                      <span className="field-hint">
                        {person.jobTitle || c.missingJob} · {person.department || c.orgUnassignedUnit}
                      </span>
                    </div>
                    <div className="personnel-org-roster-badges">
                      <span className="facility-status" data-state={person.employment}><span aria-hidden="true" />{c[person.employment]}</span>
                      <span className="personnel-org-acct-pill">{c[`account${person.account}` as const]}</span>
                      {person.canEdit && (
                        <a
                          className="secondary action-link personnel-row-btn"
                          href={`/personnel/${encodeURIComponent(person.id)}/edit`}
                          aria-label={`${c.editAction}: ${person.name}`}
                        >
                          {c.editAction}
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="field-hint">{c.noRecords}</p>
            )}
          </Accordion>
        )) : (
          <p className="field-hint">{c.orgEmptyFiltered}</p>
        )}
      </section>
    </div>
  )
}
