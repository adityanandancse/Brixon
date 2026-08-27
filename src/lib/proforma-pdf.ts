import { jsPDF } from 'jspdf'
import { supabase } from '../lib/supabase'

// ---------------------------------------------------------------------------
// Types — shape of what get_proforma_data returns
// ---------------------------------------------------------------------------

export interface ProformaBuyer {
  party_no: string
  name: string
  address: string
  city: string
  state: string
  gstin: string
}

export interface ProformaLine {
  sl: number
  description: string
  hsn: string
  qty: number
  unit: string
  rate: number
  per: string
  disc_pct: number
  amount: number
}

export interface ProformaData {
  order_ref: string
  date: string
  fy: string
  buyer: ProformaBuyer
  lines: ProformaLine[]
  taxable: number
  cgst_rate: number
  cgst_amount: number
  sgst_rate: number
  sgst_amount: number
  round_off: number
  grand_total: number
}

// ---------------------------------------------------------------------------
// Seller + bank constants (from the real proforma template — used exactly)
// ---------------------------------------------------------------------------

const PROFORMA_SELLER = {
  name: 'FINE THREAD OVERSEAS',
  address_lines: ['D-49, Third Floor, Defence Colony', 'New Delhi - 110024'],
  gstin: '07AAGFF6968C1ZA',
  state_name: 'Delhi',
  state_code: '07',
  pan: 'AAGFF6968C',
}

const PROFORMA_BANK = {
  name: 'ICICI BANK',
  account: '777705335544',
  ifsc: 'ICIC0001945',
  branch: 'D-BLOCK, DEFENCE COLONY',
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/** Format a number with Indian comma grouping and 2 decimals (e.g. 1,23,456.00). */
function fmtAmt(n: number): string {
  const num = Number.isFinite(n) ? n : 0
  const neg = num < 0
  const abs = Math.abs(num)
  const fixed = abs.toFixed(2)
  const [intPart, decPart] = fixed.split('.')
  // Indian grouping: last 3 digits, then groups of 2
  let grouped: string
  if (intPart.length <= 3) {
    grouped = intPart
  } else {
    const last3 = intPart.slice(-3)
    const rest = intPart.slice(0, -3)
    grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3
  }
  return (neg ? '-' : '') + grouped + '.' + decPart
}

/** Money with the "Rs." prefix (never the ₹ glyph — core fonts don't render it). */
function fmtMoney(n: number): string {
  return 'Rs. ' + fmtAmt(n)
}

// ---------------------------------------------------------------------------
// Number to Indian-format words (self-contained, lakh/crore aware, paise)
// ---------------------------------------------------------------------------

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
]

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
]

/** Convert a 0–999 group into words. */
function twoOrThreeDigitsToWords(n: number): string {
  let words = ''
  if (n >= 100) {
    words += ONES[Math.floor(n / 100)] + ' Hundred'
    n = n % 100
    if (n > 0) words += ' '
  }
  if (n > 0) {
    if (n < 20) {
      words += ONES[n]
    } else {
      words += TENS[Math.floor(n / 10)]
      if (n % 10 > 0) words += ' ' + ONES[n % 10]
    }
  }
  return words
}

/** Convert an integer to Indian-numbering words (lakh/crore aware). */
function integerToWordsINR(num: number): string {
  if (num === 0) return 'Zero'

  const crore = Math.floor(num / 10000000)
  num = num % 10000000
  const lakh = Math.floor(num / 100000)
  num = num % 100000
  const thousand = Math.floor(num / 1000)
  num = num % 1000
  const hundreds = num

  const parts: string[] = []
  if (crore > 0) parts.push(integerToWordsINR(crore) + ' Crore')
  if (lakh > 0) parts.push(twoOrThreeDigitsToWords(lakh) + ' Lakh')
  if (thousand > 0) parts.push(twoOrThreeDigitsToWords(thousand) + ' Thousand')
  if (hundreds > 0) parts.push(twoOrThreeDigitsToWords(hundreds))

  return parts.join(' ')
}

/**
 * Convert an amount to Indian-format words for an invoice.
 * e.g. 341     -> "INR Three Hundred Forty One Only"
 *      341.50  -> "INR Three Hundred Forty One and Fifty Paise Only"
 */
export function numberToWordsINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
  const neg = safe < 0
  const abs = Math.abs(safe)
  const rupees = Math.floor(abs)
  const paise = Math.round((abs - rupees) * 100)

  let words = 'INR '
  if (neg) words += 'Minus '
  words += integerToWordsINR(rupees)
  if (paise > 0) {
    words += ' and ' + twoOrThreeDigitsToWords(paise) + ' Paise'
  }
  words += ' Only'
  return words
}

// ---------------------------------------------------------------------------
// PDF generation
// ---------------------------------------------------------------------------

/** Print a value, mapping empty/undefined/null to a blank string (never "undefined"). */
function safe(v: unknown): string {
  if (v === undefined || v === null) return ''
  const s = String(v)
  return s === 'undefined' || s === 'null' ? '' : s
}

/**
 * Build an A4 portrait Proforma Invoice PDF from the RPC data.
 * Uses jsPDF primitives (text, line, rect) with a bordered tax-invoice layout
 * modelled on a standard Tally / Indian GST tax invoice.
 */
export function generateProformaPdf(data: ProformaData): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  const pageW = 210
  const marginX = 8
  const left = marginX
  const right = pageW - marginX
  const contentW = right - left

  // Line-weight helpers -----------------------------------------------------
  const THIN = 0.1
  const MED = 0.2
  const BOLDLINE = 0.35
  doc.setDrawColor(0)

  const hline = (x1: number, x2: number, yy: number, w = THIN) => {
    doc.setLineWidth(w)
    doc.line(x1, yy, x2, yy)
  }
  const vline = (xx: number, y1: number, y2: number, w = THIN) => {
    doc.setLineWidth(w)
    doc.line(xx, y1, xx, y2)
  }

  let y = 10
  doc.setFont('helvetica', 'normal')

  // ---- 1. Title -----------------------------------------------------------
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('PROFORMA INVOICE', pageW / 2, y, { align: 'center' })
  y += 4

  // =========================================================================
  // 2. HEADER BLOCK — two columns (seller/buyer | invoice meta grid)
  // =========================================================================
  const headerTop = y
  const splitX = left + contentW * 0.55 // seller/buyer | meta divider
  const pad = 1.6
  const lh = 3.6 // text line height

  // ---- LEFT column content (seller then buyer) ----
  const buyer = data.buyer || ({} as ProformaBuyer)
  doc.setFontSize(8)
  let ly = headerTop + 3.4

  const writeLeft = (
    text: string,
    opts?: { bold?: boolean; size?: number },
  ) => {
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal')
    doc.setFontSize(opts?.size ?? 8)
    if (text) doc.text(text, left + pad, ly)
    ly += lh
  }

  writeLeft(PROFORMA_SELLER.name, { bold: true, size: 9.5 })
  for (const l of PROFORMA_SELLER.address_lines) writeLeft(l)
  writeLeft('GSTIN/UIN: ' + PROFORMA_SELLER.gstin)
  writeLeft(
    'State Name : ' +
      PROFORMA_SELLER.state_name +
      ', Code : ' +
      PROFORMA_SELLER.state_code,
  )
  ly += 0.5
  const buyerDivY = ly - lh + 1.2
  hline(left, splitX, buyerDivY, THIN)
  ly += 1

  writeLeft('Buyer (Bill to)', { size: 7.5 })
  writeLeft(safe(buyer.name), { bold: true, size: 9 })
  if (safe(buyer.address)) writeLeft(safe(buyer.address))
  if (safe(buyer.city)) writeLeft(safe(buyer.city))
  writeLeft('GSTIN/UIN : ' + safe(buyer.gstin))
  writeLeft(
    'State Name : ' +
      safe(buyer.state) +
      (safe(buyer.state) ? ', Code : ' + PROFORMA_SELLER.state_code : ''),
  )
  writeLeft('Place of Supply : ' + safe(buyer.state))
  const leftBottom = ly + 1

  // ---- RIGHT column: meta grid (paired label/value cells) ----
  // Each entry: [label, value]; rows hold two cells split by a vertical line.
  const metaRows: Array<[string, string, string, string]> = [
    ['Invoice No.', safe(data.order_ref), 'Dated', safe(data.date)],
    ['Delivery Note', '', 'Mode/Terms of Payment', ''],
    ['Reference No. & Date', '', 'Other References', ''],
    ["Buyer's Order No.", '', 'Dated', ''],
    ['Dispatch Doc No.', '', 'Delivery Note Date', ''],
    ['Dispatched through', '', 'Destination', ''],
    ['Terms of Delivery', '', '', ''],
  ]
  const metaRowH = 6.4
  const metaMidX = splitX + (right - splitX) / 2
  const metaBottom = headerTop + metaRows.length * metaRowH

  const drawMetaCell = (
    label: string,
    value: string,
    cx: number,
    ry: number,
  ) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.3)
    if (label) doc.text(label, cx + pad, ry + 2.6)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    if (value) doc.text(value, cx + pad, ry + 5.4)
  }

  metaRows.forEach(([l1, v1, l2, v2], i) => {
    const ry = headerTop + i * metaRowH
    const spanRow = l2 === '' // "Terms of Delivery" spans the full width
    drawMetaCell(l1, v1, splitX, ry)
    if (!spanRow) {
      drawMetaCell(l2, v2, metaMidX, ry)
      vline(metaMidX, ry, ry + metaRowH, THIN)
    }
    if (i > 0) hline(splitX, right, ry, THIN)
  })

  const headerBottom = Math.max(leftBottom, metaBottom)

  // Header outer border + main column divider
  doc.setLineWidth(MED)
  doc.rect(left, headerTop, contentW, headerBottom - headerTop)
  vline(splitX, headerTop, headerBottom, MED)

  y = headerBottom

  // =========================================================================
  // 3. LINE ITEMS TABLE — bordered, with column dividers
  // =========================================================================
  // Column x-boundaries across the page (contentW = 194mm across 8 columns).
  const colX = [
    left, // 0  Sl No. start
    left + 10, // 1  Sl No. | Description
    left + 84, // 2  Description | HSN/SAC   (Description widest)
    left + 106, // 3  HSN/SAC | Quantity
    left + 132, // 4  Quantity | Rate
    left + 154, // 5  Rate | per
    left + 166, // 6  per | Disc. %
    left + 178, // 7  Disc. % | Amount
    right, // 8  Amount right edge
  ]
  const cSl = colX[0]
  const cDesc = colX[1]
  const cHsn = colX[2]
  const cQty = colX[3]
  const cRate = colX[4]
  const cRateEnd = colX[5] // Rate column right edge (numbers right-aligned here)
  const cPer = colX[5]
  const cDisc = colX[6]
  const cAmtR = colX[8]

  const tableTop = y
  const headRowH = 7

  // Header row text
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7)
  const hy = tableTop + 4.4
  doc.text('Sl', cSl + 1, tableTop + 3)
  doc.text('No.', cSl + 1, tableTop + 5.6)
  doc.text('Description of Goods', cDesc + 2, hy)
  doc.text('HSN/SAC', cHsn + 1, hy)
  doc.text('Quantity', cQty + 1, hy)
  doc.text('Rate', cRateEnd - 1.5, hy, { align: 'right' })
  doc.text('per', cPer + 1, hy)
  doc.text('Disc.', cDisc + 1, tableTop + 3)
  doc.text('%', cDisc + 1, tableTop + 5.6)
  doc.text('Amount', cAmtR - 1.5, hy, { align: 'right' })

  // Item rows
  const lines = Array.isArray(data.lines) ? data.lines : []
  const itemsTop = tableTop + headRowH
  const rowH = 5.2
  let ry = itemsTop
  let totalQty = 0

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  for (const ln of lines) {
    totalQty += Number(ln.qty) || 0
    const ty = ry + 3.5
    doc.text(String(ln.sl ?? ''), cSl + 1, ty)
    doc.text(safe(ln.description), cDesc + 2, ty)
    doc.text(safe(ln.hsn), cHsn + 1, ty)
    doc.text((Number(ln.qty) || 0).toFixed(2) + ' Mtrs', cQty + 1, ty)
    doc.text((Number(ln.rate) || 0).toFixed(2), cRateEnd - 1.5, ty, {
      align: 'right',
    })
    doc.text('Mtrs', cPer + 1, ty)
    doc.text(
      Number(ln.disc_pct) ? Number(ln.disc_pct).toFixed(0) + ' %' : '',
      cDisc + 1,
      ty,
    )
    doc.text(fmtAmt(Number(ln.amount) || 0), cAmtR - 1.5, ty, {
      align: 'right',
    })
    ry += rowH
  }

  // Fixed minimum tall item block (mirrors the template's roomy table)
  const minItemsBottom = itemsTop + rowH * 9
  const itemsBottom = Math.max(ry, minItemsBottom)

  // Subtotal (taxable) row — right-aligned under Amount
  let sy = itemsBottom
  hline(cRate, right, sy, THIN)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.text(fmtAmt(data.taxable), cAmtR - 1.5, sy + 3.6, { align: 'right' })
  sy += rowH

  // Tax lines — label near the Rate area, amount under Amount
  const taxRows: Array<[string, number]> = [
    [
      'OUTPUT CGST ' + (Number(data.cgst_rate) || 2.5) + '%',
      Number(data.cgst_amount) || 0,
    ],
    [
      'OUTPUT SGST ' + (Number(data.sgst_rate) || 2.5) + '%',
      Number(data.sgst_amount) || 0,
    ],
    ['ROUND OFF', Number(data.round_off) || 0],
  ]
  doc.setFontSize(7.5)
  for (const [label, amt] of taxRows) {
    doc.text(label, cHsn + 1, sy + 3.6)
    doc.text(fmtAmt(amt), cAmtR - 1.5, sy + 3.6, { align: 'right' })
    sy += rowH
  }

  // Total row — bordered band with total qty + grand total
  const totalRowH = 6.5
  const totalTop = sy
  hline(left, right, totalTop, MED)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  const gty = totalTop + 4.4
  doc.text('Total', cDesc + 2, gty)
  doc.text(totalQty.toFixed(2) + ' Mtrs', cQty + 1, gty)
  doc.text(fmtMoney(data.grand_total), cAmtR - 1.5, gty, { align: 'right' })
  const tableBottom = totalTop + totalRowH

  // E. & O.E just under the total band
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6.5)
  doc.text('E. & O.E', cAmtR - 1.5, tableBottom + 3, { align: 'right' })

  // ---- Borders for the whole line-items table ----
  doc.setLineWidth(MED)
  doc.rect(left, tableTop, contentW, tableBottom - tableTop)
  hline(left, right, itemsTop, MED) // under header row
  // Column dividers, running from header down through the totals band
  doc.setLineWidth(THIN)
  for (let i = 1; i < colX.length - 1; i++) {
    vline(colX[i], tableTop, tableBottom, THIN)
  }

  y = tableBottom + 6

  // =========================================================================
  // 4. HSN / SAC TAX SUMMARY — bordered table
  // =========================================================================
  const hsnMap = new Map<string, { taxable: number }>()
  for (const ln of lines) {
    const key = safe(ln.hsn) || '-'
    const prev = hsnMap.get(key) || { taxable: 0 }
    prev.taxable += Number(ln.amount) || 0
    hsnMap.set(key, prev)
  }
  const cgstRate = Number(data.cgst_rate) || 2.5
  const sgstRate = Number(data.sgst_rate) || 2.5

  // Authoritative tax totals (used for the totals row AND the words below,
  // so the number and the words always reconcile — no 16.25 vs 16.26 drift).
  const totalCgst = Number(data.cgst_amount) || 0
  const totalSgst = Number(data.sgst_amount) || 0
  const totalTax = totalCgst + totalSgst

  const hCols = [
    left, // HSN/SAC
    left + 30, // Taxable Value
    left + 62, // CGST Rate
    left + 84, // CGST Amount
    left + 116, // SGST/UTGST Rate
    left + 140, // SGST/UTGST Amount
    right, // Total Tax Amount (right edge)
  ]
  const hsnTop = y
  const hsnRowH = 5.4

  // header
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(6.6)
  const hhy = hsnTop + 3.4
  doc.text('HSN/SAC', hCols[0] + 1, hhy)
  doc.text('Taxable Value', hCols[1] + 1, hhy)
  doc.text('CGST Rate', hCols[2] + 1, hhy)
  doc.text('CGST Amount', hCols[3] + 1, hhy)
  doc.text('SGST/UTGST', hCols[4] + 1, hsnTop + 2.4)
  doc.text('Rate', hCols[4] + 1, hsnTop + 4.6)
  doc.text('SGST/UTGST', hCols[5] + 1, hsnTop + 2.4)
  doc.text('Amount', hCols[5] + 1, hsnTop + 4.6)
  doc.text('Total Tax Amount', right - 1, hhy, { align: 'right' })

  let hy2 = hsnTop + hsnRowH
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  // Round each component to 2dp BEFORE summing, so the per-HSN Total Tax
  // (rounded CGST + rounded SGST) matches the totals row and the in-words
  // figure exactly — e.g. 8.13 + 8.13 = 16.26 everywhere, never 16.25.
  const round2 = (x: number) => Math.round(x * 100) / 100
  let sumTaxable = 0
  for (const [hsn, v] of hsnMap) {
    const cgstAmt = round2((v.taxable * cgstRate) / 100)
    const sgstAmt = round2((v.taxable * sgstRate) / 100)
    sumTaxable += v.taxable
    const ry2 = hy2 + 3.4
    doc.text(hsn, hCols[0] + 1, ry2)
    doc.text(fmtAmt(v.taxable), hCols[1] + 1, ry2)
    doc.text(cgstRate.toFixed(2) + '%', hCols[2] + 1, ry2)
    doc.text(fmtAmt(cgstAmt), hCols[3] + 1, ry2)
    doc.text(sgstRate.toFixed(2) + '%', hCols[4] + 1, ry2)
    doc.text(fmtAmt(sgstAmt), hCols[5] + 1, ry2)
    doc.text(fmtAmt(cgstAmt + sgstAmt), right - 1, ry2, { align: 'right' })
    hy2 += hsnRowH
  }
  // totals row (uses authoritative data totals)
  const hsnTotalTop = hy2
  hline(left, right, hsnTotalTop, THIN)
  doc.setFont('helvetica', 'bold')
  const rty = hsnTotalTop + 3.4
  doc.text('Total', hCols[0] + 1, rty)
  doc.text(fmtAmt(sumTaxable), hCols[1] + 1, rty)
  doc.text(fmtAmt(totalCgst), hCols[3] + 1, rty)
  doc.text(fmtAmt(totalSgst), hCols[5] + 1, rty)
  doc.text(fmtAmt(totalTax), right - 1, rty, { align: 'right' })
  hy2 += hsnRowH

  const hsnBottom = hy2
  // borders
  doc.setLineWidth(MED)
  doc.rect(left, hsnTop, contentW, hsnBottom - hsnTop)
  hline(left, right, hsnTop + hsnRowH, MED) // under header
  doc.setLineWidth(THIN)
  for (let i = 1; i < hCols.length - 1; i++) {
    vline(hCols[i], hsnTop, hsnBottom, THIN)
  }

  y = hsnBottom + 4

  // =========================================================================
  // 5. AMOUNT IN WORDS — bordered box
  // =========================================================================
  const wordsTop = y
  const wordsRowH = 7
  doc.setFontSize(7)
  doc.setFont('helvetica', 'normal')
  doc.text('Amount Chargeable (in words)', left + pad, wordsTop + 3)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.text(numberToWordsINR(data.grand_total), left + pad, wordsTop + 6)

  const words2Top = wordsTop + wordsRowH
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.text('Tax Amount (in words)', left + pad, words2Top + 3)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  // Same summed value as the HSN summary Total Tax — number & words reconcile.
  doc.text(numberToWordsINR(totalTax), left + pad, words2Top + 6)

  const wordsBottom = words2Top + wordsRowH
  doc.setLineWidth(MED)
  doc.rect(left, wordsTop, contentW, wordsBottom - wordsTop)
  hline(left, right, words2Top, THIN)

  y = wordsBottom

  // =========================================================================
  // 6. FOOTER — PAN, bank details, declaration, signatory (bordered box)
  // =========================================================================
  const footerTop = y
  const footerSplit = left + contentW * 0.6
  let fy = footerTop + 4

  // Left: PAN + bank details
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.text("Company's PAN : " + PROFORMA_SELLER.pan, left + pad, fy)
  fy += 5
  doc.setFont('helvetica', 'bold')
  doc.text("Company's Bank Details", left + pad, fy)
  doc.setFont('helvetica', 'normal')
  fy += 4
  doc.text('Bank Name : ' + PROFORMA_BANK.name, left + pad, fy)
  fy += 3.6
  doc.text('A/c No. : ' + PROFORMA_BANK.account, left + pad, fy)
  fy += 3.6
  doc.text(
    'Branch & IFS Code : ' + PROFORMA_BANK.branch + ' & ' + PROFORMA_BANK.ifsc,
    left + pad,
    fy,
  )
  fy += 5

  // Declaration
  doc.setFontSize(7)
  doc.setFont('helvetica', 'bold')
  doc.text('Declaration', left + pad, fy)
  doc.setFont('helvetica', 'normal')
  fy += 3.4
  const decl =
    'We declare that this invoice shows the actual price of the goods ' +
    'described and that all particulars are true and correct.'
  const declLines = doc.splitTextToSize(decl, footerSplit - left - 2 * pad)
  doc.text(declLines, left + pad, fy)
  fy += declLines.length * 3.2

  // Right: signatory block
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.text('for ' + PROFORMA_SELLER.name, right - pad, footerTop + 4, {
    align: 'right',
  })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.text('Authorised Signatory', right - pad, footerTop + 22, {
    align: 'right',
  })

  const footerBottom = Math.max(fy, footerTop + 26)
  doc.setLineWidth(MED)
  doc.rect(left, footerTop, contentW, footerBottom - footerTop)
  vline(footerSplit, footerTop, footerBottom, THIN)

  // Centered footer note
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.text('This is a Computer Generated Invoice', pageW / 2, footerBottom + 4, {
    align: 'center',
  })

  // Outer page border wrapping the whole document
  doc.setLineWidth(BOLDLINE)
  doc.rect(left, headerTop, contentW, footerBottom - headerTop)

  return doc
}

// ---------------------------------------------------------------------------
// Fetch helper
// ---------------------------------------------------------------------------

/**
 * Fetch proforma data for an order ref, build the PDF and trigger a download.
 * Errors are surfaced (thrown) so the caller can show a message.
 */
export async function fetchAndDownloadProforma(orderRef: string): Promise<void> {
  const { data, error } = await supabase.rpc('get_proforma_data', {
    p_order_ref: orderRef,
  })

  if (error) {
    throw new Error('Failed to load proforma data: ' + error.message)
  }
  if (!data) {
    throw new Error('No proforma data returned for order ' + orderRef)
  }

  const doc = generateProformaPdf(data as ProformaData)
  doc.save(`Proforma-${orderRef}.pdf`)
}
