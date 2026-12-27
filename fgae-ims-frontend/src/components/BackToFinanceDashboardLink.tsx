import { useState } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react'
import { useLocale } from '../i18n/locale'

export function BackToFinanceDashboardLink() {
  const { t } = useLocale()
  const [fromDashboard] = useState(
    () => new URLSearchParams(location.search).get('origin') === 'finance-dashboard',
  )
  if (!fromDashboard) return null
  return (
    <a className="text-link back-link" href="/finance/dashboard">
      <ArrowLeftIcon size={17} aria-hidden="true" />
      {t('backToFinanceDashboard')}
    </a>
  )
}
