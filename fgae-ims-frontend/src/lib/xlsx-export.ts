// Minimal standards-compliant OOXML (.xlsx) generator with zero external dependencies.
// Uses uncompressed ZIP (STORE) with exact CRC-32 checksums, UTF-8 flag, styled header row,
// frozen header pane, autoFilter, auto column widths, and spreadsheet formula-injection safety.

export interface XlsxOptions {
  sheetName: string
  meta?: [string, string | number][]
  headers: string[]
  rows: (string | number | null | undefined)[][]
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    // Strip illegal XML 1.0 control characters while preserving tabs/newlines.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

function safeText(raw: string): string {
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
}

function colRef(index: number): string {
  let n = index + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function cleanSheetName(name: string): string {
  const cleaned = name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31)
  return cleaned || 'Report'
}

function cellXml(col: number, row: number, value: string | number | null | undefined, styleIndex = 0): string {
  const ref = `${colRef(col)}${row}`
  const style = styleIndex ? ` s="${styleIndex}"` : ''
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}"${style} t="n"><v>${value}</v></c>`
  }
  const text = xmlEscape(safeText(String(value)))
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`
}

function buildWorksheetXml(options: XlsxOptions): string {
  const colCount = Math.max(1, options.headers.length)
  const widths = Array.from({ length: colCount }, (_, i) => Math.max(12, Math.min(48, (options.headers[i]?.length ?? 10) + 6)))

  const rowXml: string[] = []
  let rIdx = 1

  if (options.meta?.length) {
    for (const [k, v] of options.meta) {
      const lenK = String(k).length + 4
      const lenV = String(v).length + 4
      if (lenK > widths[0]!) widths[0] = Math.min(48, lenK)
      if (colCount > 1 && lenV > widths[1]!) widths[1] = Math.min(48, lenV)
      rowXml.push(`<row r="${rIdx}">${cellXml(0, rIdx, k, 2)}${cellXml(1, rIdx, v, 0)}</row>`)
      rIdx++
    }
    rowXml.push(`<row r="${rIdx}"></row>`)
    rIdx++
  }

  const headerRowIndex = rIdx
  rowXml.push(
    `<row r="${headerRowIndex}" ht="24" customHeight="1">${options.headers.map((h, i) => cellXml(i, headerRowIndex, h, 1)).join('')}</row>`,
  )
  rIdx++

  for (const row of options.rows) {
    const cells = row
      .map((val, i) => {
        if (val !== null && val !== undefined) {
          const w = Math.min(48, String(val).length + 4)
          if (i < widths.length && w > widths[i]!) widths[i] = w
        }
        const style = typeof val === 'number' && !Number.isInteger(val) ? 3 : 0
        return cellXml(i, rIdx, val, style)
      })
      .join('')
    rowXml.push(`<row r="${rIdx}">${cells}</row>`)
    rIdx++
  }

  const lastCol = colRef(colCount - 1)
  const lastRow = Math.max(headerRowIndex, rIdx - 1)
  const colsXml = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="${headerRowIndex}" topLeftCell="A${headerRowIndex + 1}" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>${rowXml.join('')}</sheetData>
  <autoFilter ref="A${headerRowIndex}:${lastCol}${lastRow}"/>
</worksheet>`
}

function writeU16(view: DataView, offset: number, val: number) { view.setUint16(offset, val, true) }
function writeU32(view: DataView, offset: number, val: number) { view.setUint32(offset, val >>> 0, true) }

function buildZip(entries: { name: string; content: string }[]): Uint8Array {
  const enc = new TextEncoder()
  const files = entries.map(e => {
    const nameBytes = enc.encode(e.name)
    const dataBytes = enc.encode(e.content)
    return { nameBytes, dataBytes, crc: crc32(dataBytes), offset: 0 }
  })

  const localSize = files.reduce((s, f) => s + 30 + f.nameBytes.length + f.dataBytes.length, 0)
  const cdSize = files.reduce((s, f) => s + 46 + f.nameBytes.length, 0)
  const total = localSize + cdSize + 22
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)

  let pos = 0
  for (const f of files) {
    f.offset = pos
    writeU32(view, pos, 0x04034b50) // local file header sig
    writeU16(view, pos + 4, 20) // version needed
    writeU16(view, pos + 6, 0x0800) // UTF-8 filename flag
    writeU16(view, pos + 8, 0) // STORE (no compression)
    writeU16(view, pos + 10, 0) // mod time
    writeU16(view, pos + 12, 0x5421) // mod date (2022-01-01)
    writeU32(view, pos + 14, f.crc)
    writeU32(view, pos + 18, f.dataBytes.length)
    writeU32(view, pos + 22, f.dataBytes.length)
    writeU16(view, pos + 26, f.nameBytes.length)
    writeU16(view, pos + 28, 0)
    out.set(f.nameBytes, pos + 30)
    out.set(f.dataBytes, pos + 30 + f.nameBytes.length)
    pos += 30 + f.nameBytes.length + f.dataBytes.length
  }

  const cdStart = pos
  for (const f of files) {
    writeU32(view, pos, 0x02014b50) // central directory header sig
    writeU16(view, pos + 4, 20)
    writeU16(view, pos + 6, 20)
    writeU16(view, pos + 8, 0x0800)
    writeU16(view, pos + 10, 0)
    writeU16(view, pos + 12, 0)
    writeU16(view, pos + 14, 0x5421)
    writeU32(view, pos + 16, f.crc)
    writeU32(view, pos + 20, f.dataBytes.length)
    writeU32(view, pos + 24, f.dataBytes.length)
    writeU16(view, pos + 28, f.nameBytes.length)
    writeU16(view, pos + 30, 0)
    writeU16(view, pos + 32, 0)
    writeU16(view, pos + 34, 0)
    writeU16(view, pos + 36, 0)
    writeU32(view, pos + 38, 0)
    writeU32(view, pos + 42, f.offset)
    out.set(f.nameBytes, pos + 46)
    pos += 46 + f.nameBytes.length
  }

  writeU32(view, pos, 0x06054b50) // EOCD sig
  writeU16(view, pos + 4, 0)
  writeU16(view, pos + 6, 0)
  writeU16(view, pos + 8, files.length)
  writeU16(view, pos + 10, files.length)
  writeU32(view, pos + 12, cdSize)
  writeU32(view, pos + 16, cdStart)
  writeU16(view, pos + 20, 0)

  return out
}

export function buildXlsxBytes(options: XlsxOptions): Uint8Array {
  const sheetName = xmlEscape(cleanSheetName(options.sheetName))
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${sheetName}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`

  // Styles: 0=default, 1=sky-blue bold header, 2=bold meta label, 3=decimal (#,##0.00)
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><color rgb="FF102A43"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF102A43"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF6FD"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left/><right/><top/>
      <bottom style="thin"><color rgb="FFD9E7EF"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/>
    <xf numFmtId="4" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`

  return buildZip([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rels },
    { name: 'xl/workbook.xml', content: workbook },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    { name: 'xl/styles.xml', content: styles },
    { name: 'xl/worksheets/sheet1.xml', content: buildWorksheetXml(options) },
  ])
}

export function buildXlsxBlob(options: XlsxOptions): Blob {
  const bytes = buildXlsxBytes(options)
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

export function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
