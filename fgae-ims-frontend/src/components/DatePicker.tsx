import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarBlankIcon, CaretLeftIcon, CaretRightIcon, XIcon } from '@phosphor-icons/react'
import { useLocale } from '../i18n/locale'

export interface DatePickerProps {
  id: string
  name?: string
  value: string
  onChange: (value: string) => void
  min?: string
  max?: string
  disabled?: boolean
  required?: boolean
  autoComplete?: string
  placeholder?: string
  'aria-invalid'?: 'true' | 'false' | boolean
  'aria-describedby'?: string
  onBlur?: () => void
  onFocus?: () => void
}

const isoRe = /^\d{4}-\d{2}-\d{2}$/

function parseIso(raw: string): { year: number; month: number; day: number } | null {
  if (!isoRe.test(raw)) return null
  const [y, m, d] = raw.split('-').map(Number) as [number, number, number]
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return { year: y, month: m - 1, day: d }
}

function toIso(year: number, month: number, day: number): string {
  const dt = new Date(Date.UTC(year, month, day))
  return dt.toISOString().slice(0, 10)
}

function todayAddis(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(new Date())
}

function formatReadable(iso: string, locale: 'en' | 'am'): string | null {
  const parsed = parseIso(iso)
  if (!parsed) return null
  const dt = new Date(Date.UTC(parsed.year, parsed.month, parsed.day, 12))
  return new Intl.DateTimeFormat(locale === 'am' ? 'am-ET' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt)
}

const copy = {
  en: {
    openCalendar: 'Open calendar',
    closeCalendar: 'Close calendar',
    clearDate: 'Clear date',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    monthLabel: 'Month',
    yearLabel: 'Year',
    today: 'Today',
    monthStart: '1st of month',
    monthEnd: 'Month end',
    clear: 'Clear',
    dialogLabel: 'Choose Gregorian date',
    weekdays: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  },
  am: {
    openCalendar: 'የቀን መቁጠሪያ ክፈት',
    closeCalendar: 'የቀን መቁጠሪያ ዝጋ',
    clearDate: 'ቀን አጽዳ',
    prevMonth: 'ያለፈው ወር',
    nextMonth: 'ቀጣዩ ወር',
    monthLabel: 'ወር',
    yearLabel: 'ዓመት',
    today: 'ዛሬ',
    monthStart: 'የወሩ 1',
    monthEnd: 'የወሩ መጨረሻ',
    clear: 'አጽዳ',
    dialogLabel: 'ግሪጎሪያን ቀን ይምረጡ',
    weekdays: ['እሁ', 'ሰኞ', 'ማክ', 'ረቡ', 'ሐሙ', 'አርብ', 'ቅዳ'],
    months: ['ጃንዋሪ', 'ፌብሩዋሪ', 'ማርች', 'ኤፕሪል', 'ሜይ', 'ጁን', 'ጁላይ', 'ኦገስት', 'ሴፕቴምበር', 'ኦክቶበር', 'ኖቬምበር', 'ዲሴምበር'],
  },
} as const

export function DatePicker({
  id,
  name,
  value,
  onChange,
  min,
  max,
  disabled = false,
  required = false,
  autoComplete,
  placeholder = 'YYYY-MM-DD',
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  onBlur,
  onFocus,
}: DatePickerProps) {
  const { locale } = useLocale()
  const c = copy[locale]
  const dialogId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const today = useMemo(() => todayAddis(), [])
  const minBound = min && parseIso(min) ? min : '1900-01-01'
  const maxBound = max && parseIso(max) ? max : '2100-12-31'

  const [open, setOpen] = useState(false)
  const [alignEnd, setAlignEnd] = useState(false)
  const [view, setView] = useState(() => {
    const base = parseIso(value) ?? parseIso(today)!
    return { year: base.year, month: base.month }
  })

  const yearMin = Math.max(1900, parseIso(minBound)?.year ?? 1900)
  const yearMax = Math.min(2100, Math.max(parseIso(today)!.year + 20, parseIso(maxBound)?.year ?? 2050))
  const years = useMemo(() => {
    const list: number[] = []
    for (let y = yearMax; y >= yearMin; y--) list.push(y)
    return list
  }, [yearMin, yearMax])

  function openPicker() {
    if (disabled) return
    const base = parseIso(value) ?? parseIso(today)!
    setView({ year: Math.min(yearMax, Math.max(yearMin, base.year)), month: base.month })
    const rect = rootRef.current?.getBoundingClientRect()
    if (rect) {
      setAlignEnd(window.innerWidth - rect.left < 364)
    }
    setOpen(true)
  }

  function closePicker(returnFocus = true) {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const cells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay()
    const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate()
    const prevDays = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate()
    const out: { iso: string; day: number; outside: boolean; disabled: boolean }[] = []

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const iso = toIso(view.year, view.month - 1, prevDays - i)
      out.push({ iso, day: prevDays - i, outside: true, disabled: iso < minBound || iso > maxBound })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIso(view.year, view.month, d)
      out.push({ iso, day: d, outside: false, disabled: iso < minBound || iso > maxBound })
    }
    const tail = (7 - (out.length % 7)) % 7
    for (let d = 1; d <= tail; d++) {
      const iso = toIso(view.year, view.month + 1, d)
      out.push({ iso, day: d, outside: true, disabled: iso < minBound || iso > maxBound })
    }
    return out
  }, [view.year, view.month, minBound, maxBound])

  function stepMonth(delta: number) {
    const dt = new Date(Date.UTC(view.year, view.month + delta, 1))
    const ny = dt.getUTCFullYear()
    if (ny < yearMin || ny > yearMax) return
    setView({ year: ny, month: dt.getUTCMonth() })
  }

  function selectDate(iso: string) {
    if (iso < minBound || iso > maxBound) return
    onChange(iso)
    closePicker(true)
  }

  function onGridKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-iso]')
    if (!btn) return
    const currentIso = btn.dataset.iso!
    const parsed = parseIso(currentIso)
    if (!parsed) return
    let delta: number
    if (e.key === 'ArrowRight') delta = 1
    else if (e.key === 'ArrowLeft') delta = -1
    else if (e.key === 'ArrowDown') delta = 7
    else if (e.key === 'ArrowUp') delta = -7
    else return
    e.preventDefault()
    const next = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + delta))
    const nextIso = next.toISOString().slice(0, 10)
    if (nextIso < minBound || nextIso > maxBound) return
    setView({ year: next.getUTCFullYear(), month: next.getUTCMonth() })
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLButtonElement>(`button[data-iso="${nextIso}"]`)?.focus({ preventScroll: true })
    })
  }

  const monthStartIso = toIso(view.year, view.month, 1)
  const monthEndIso = toIso(view.year, view.month + 1, 0)
  const readable = formatReadable(value, locale)
  const invalid = ariaInvalid === true || ariaInvalid === 'true'

  return (
    <div ref={rootRef} className="date-picker">
      <div className={`date-picker-control${invalid ? ' is-invalid' : ''}${disabled ? ' is-disabled' : ''}`}>
        <input
          id={id}
          name={name}
          type="text"
          className="date-picker-input"
          inputMode="numeric"
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          value={value}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          onBlur={onBlur}
          onFocus={onFocus}
          onKeyDown={e => {
            if (!open && (e.key === 'ArrowDown' || (e.altKey && e.key === 'ArrowDown'))) {
              e.preventDefault()
              openPicker()
            }
          }}
          onChange={e => onChange(e.target.value)}
        />
        {!disabled && !required && value && (
          <button
            type="button"
            className="date-picker-clear"
            aria-label={c.clearDate}
            title={c.clearDate}
            onClick={() => onChange('')}
          >
            <XIcon size={15} aria-hidden="true" />
          </button>
        )}
        <button
          ref={triggerRef}
          type="button"
          className="date-picker-toggle"
          disabled={disabled}
          aria-label={open ? c.closeCalendar : c.openCalendar}
          aria-expanded={open}
          aria-controls={dialogId}
          aria-haspopup="dialog"
          onClick={() => (open ? closePicker(false) : openPicker())}
        >
          <CalendarBlankIcon size={18} weight="regular" aria-hidden="true" />
        </button>
      </div>
      {readable && <span className="date-picker-preview">{readable}</span>}

      {open && (
        <>
          <div className="date-picker-backdrop" aria-hidden="true" onClick={() => closePicker(true)} />
          <div
            id={dialogId}
            role="dialog"
            aria-label={c.dialogLabel}
            className={`date-picker-popover${alignEnd ? ' align-end' : ''}`}
          >
            <div className="date-picker-head">
              <button
                type="button"
                className="date-picker-nav"
                aria-label={c.prevMonth}
                disabled={view.year === yearMin && view.month === 0}
                onClick={() => stepMonth(-1)}
              >
                <CaretLeftIcon size={16} aria-hidden="true" />
              </button>
              <div className="date-picker-selects">
                <select
                  aria-label={c.monthLabel}
                  value={view.month}
                  onChange={e => setView(v => ({ ...v, month: Number(e.target.value) }))}
                >
                  {c.months.map((m, i) => (
                    <option key={m} value={i}>{m}</option>
                  ))}
                </select>
                <select
                  aria-label={c.yearLabel}
                  value={view.year}
                  onChange={e => setView(v => ({ ...v, year: Number(e.target.value) }))}
                >
                  {years.map(y => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="date-picker-nav"
                aria-label={c.nextMonth}
                disabled={view.year === yearMax && view.month === 11}
                onClick={() => stepMonth(1)}
              >
                <CaretRightIcon size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="date-picker-weekdays" aria-hidden="true">
              {c.weekdays.map(w => <span key={w}>{w}</span>)}
            </div>

            <div ref={gridRef} className="date-picker-grid" onKeyDown={onGridKeyDown}>
              {cells.map(cell => (
                <button
                  key={cell.iso}
                  type="button"
                  data-iso={cell.iso}
                  disabled={cell.disabled}
                  aria-label={formatReadable(cell.iso, locale) ?? cell.iso}
                  aria-pressed={value === cell.iso}
                  className={`date-picker-day${cell.outside ? ' is-outside' : ''}${cell.iso === today ? ' is-today' : ''}${value === cell.iso ? ' is-selected' : ''}`}
                  onClick={() => selectDate(cell.iso)}
                >
                  {cell.day}
                </button>
              ))}
            </div>

            <div className="date-picker-footer">
              <div className="date-picker-quick">
                <button
                  type="button"
                  className="date-picker-chip"
                  disabled={today < minBound || today > maxBound}
                  onClick={() => selectDate(today)}
                >
                  {c.today}
                </button>
                <button
                  type="button"
                  className="date-picker-chip"
                  disabled={monthStartIso < minBound || monthStartIso > maxBound}
                  onClick={() => selectDate(monthStartIso)}
                >
                  {c.monthStart}
                </button>
                <button
                  type="button"
                  className="date-picker-chip"
                  disabled={monthEndIso < minBound || monthEndIso > maxBound}
                  onClick={() => selectDate(monthEndIso)}
                >
                  {c.monthEnd}
                </button>
              </div>
              {!required && (
                <button
                  type="button"
                  className="date-picker-chip is-clear"
                  onClick={() => { onChange(''); closePicker(true) }}
                >
                  {c.clear}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
