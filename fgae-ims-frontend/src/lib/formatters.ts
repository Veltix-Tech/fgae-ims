// Shared locale-aware currency and date formatting helpers.
// In Amharic: ETB displays with "ብር" after the number (e.g. "100.00 ብር") and UI dates use the true
// Ethiopian calendar (መስከረም–ጳጉሜ) without ERA1 suffixes; APIs, storage, and CSV/Excel stay ISO Gregorian.

export function formatMoney(amountMinor: number, locale: string, currency = 'ETB'): string {
  const code = currency.toUpperCase()
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100)
  if (locale === 'am' && code === 'ETB') return `${formatted} ብር`
  return `${code} ${formatted}`
}

export function formatMoneyAmount(amount: number, locale: string, currency = 'ETB'): string {
  const code = currency.toUpperCase()
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
  if (locale === 'am' && code === 'ETB') return `${formatted} ብር`
  return `${code} ${formatted}`
}

export function formatDisplayDate(
  value: string,
  locale: string,
  withTime = false,
  timeZone = 'Africa/Addis_Ababa',
): string {
  const dt = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00${timeZone === 'UTC' ? 'Z' : '+03:00'}` : value)
  if (locale === 'am') {
    return new Intl.DateTimeFormat('am', {
      calendar: 'ethiopic',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
      timeZone,
    }).format(dt)
  }
  return new Intl.DateTimeFormat(locale, {
    calendar: 'gregory',
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' as const } : {}),
    timeZone,
  }).format(dt)
}
