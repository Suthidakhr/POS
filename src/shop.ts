/**
 * Shop details printed on every receipt.
 *
 * This is the one file to edit when deploying for a different cafe. Nothing
 * here affects the application's behaviour — it is purely what appears on the
 * printed slip.
 */
export const SHOP = {
  name: 'Shesha Cafe',
  /** Printed under the name, one line each. Leave as an empty array to omit. */
  addressLines: [
    '123 Example Road, Bangkok 10110',
  ],
  phone: '02-000-0000',
  /** Thai tax ID (เลขประจำตัวผู้เสียภาษี). Empty string omits the line. */
  taxId: '',
  /** Shown at the bottom of the slip. */
  footer: 'ขอบคุณที่อุดหนุนค่ะ · Thank you!',
} as const

// The slip is 80 mm wide — the common thermal receipt roll, which also prints
// fine on A4. The width lives in CSS rather than here because @page size
// cannot read a JavaScript value; see the "Receipt" section of index.css.
