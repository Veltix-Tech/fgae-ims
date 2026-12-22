import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LocaleProvider } from '../i18n/locale'
import { DatePicker } from '../components/DatePicker'
import { buildXlsxBlob, buildXlsxBytes } from '../lib/xlsx-export'

function readZipEntries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const dec = new TextDecoder('utf-8')
  const entries = new Map<string, string>()
  let offset = 0
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const nameLen = view.getUint16(offset + 26, true)
    const extraLen = view.getUint16(offset + 28, true)
    const dataLen = view.getUint32(offset + 18, true)
    const name = dec.decode(bytes.subarray(offset + 30, offset + 30 + nameLen))
    const dataStart = offset + 30 + nameLen + extraLen
    entries.set(name, dec.decode(bytes.subarray(dataStart, dataStart + dataLen)))
    offset = dataStart + dataLen
  }
  return entries
}

function Harness({ initial = '', min, max, required }: { initial?: string; min?: string; max?: string; required?: boolean }) {
  const [value, setValue] = useState(initial)
  return (
    <LocaleProvider>
      <label htmlFor="test-date">Report date</label>
      <DatePicker id="test-date" value={value} min={min} max={max} required={required} onChange={setValue} />
      <output data-testid="val">{value}</output>
    </LocaleProvider>
  )
}

describe('xlsx-export OOXML generator', () => {
  it('builds a valid 6-entry OOXML .xlsx zip with UTF-8 Amharic, formula safety, and decimal styles', () => {
    const bytes = buildXlsxBytes({
      sheetName: 'Attendance:2026/Q4*LongSheetNameHere',
      meta: [['Timezone', 'Africa/Addis_Ababa']],
      headers: ['Title', 'Amount (ETB)', 'Notes'],
      rows: [
        ['=SUM(A1:A2)', 1250.5, 'የተገኝነት ሪፖርት'],
        ['+cmd', 40, 'Safe <value> & "quotes"'],
      ],
    })
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50)
    expect(view.getUint16(bytes.length - 12, true)).toBe(6)

    const entries = readZipEntries(bytes)
    expect([...entries.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ])

    const workbook = entries.get('xl/workbook.xml')!
    expect(workbook).toContain('Attendance 2026 Q4 LongSheetNam')

    const sheet = entries.get('xl/worksheets/sheet1.xml')!
    expect(sheet).toContain('&apos;=SUM(A1:A2)')
    expect(sheet).not.toContain('>=' + 'SUM(A1:A2)')
    expect(sheet).toContain('&apos;+cmd')
    expect(sheet).toContain('የተገኝነት ሪፖርት')
    expect(sheet).toContain('Safe &lt;value&gt; &amp; &quot;quotes&quot;')
    expect(sheet).toContain('s="3" t="n"><v>1250.5</v>')
    expect(sheet).toContain('<pane ySplit="3"')
    expect(sheet).toContain('<autoFilter ref="A3:C5"/>')

    const blob = buildXlsxBlob({ sheetName: 'Reports', headers: ['A'], rows: [['ok']] })
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(blob.size).toBeGreaterThan(1000)
  })
})

describe('DatePicker', () => {
  it('opens calendar, switches month/year, picks a day, enforces min/max, clears, and closes on Escape', async () => {
    const user = userEvent.setup()
    localStorage.setItem('fgae.locale', 'en')
    render(<Harness initial="2026-11-10" min="2026-11-05" max="2026-12-20" />)

    const input = screen.getByLabelText('Report date')
    expect(input).toHaveValue('2026-11-10')
    expect(screen.getByText('Nov 10, 2026')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open calendar' }))
    expect(screen.getByRole('dialog', { name: 'Choose Gregorian date' })).toBeInTheDocument()

    // Days outside min/max are disabled
    expect(screen.getByRole('button', { name: 'Nov 4, 2026' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Nov 5, 2026' })).toBeEnabled()

    // Switch to December 2026 via select controls
    await user.selectOptions(screen.getByRole('combobox', { name: 'Month' }), '11')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Year' }), '2026')
    expect(screen.getByRole('button', { name: 'Dec 21, 2026' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Dec 15, 2026' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('val')).toHaveTextContent('2026-12-15')

    // ArrowDown on input opens popover; Escape closes it
    input.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('dialog', { name: 'Choose Gregorian date' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Clear button resets value
    await user.click(screen.getByRole('button', { name: 'Clear date' }))
    expect(screen.getByTestId('val')).toHaveTextContent('')
  })
})
