import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Order } from '../types'
import { SHOP } from '../shop'
import { VAT_RATE } from '../constants'

const baht = (n: number) => n.toLocaleString('en-US')

function formatDateTime(d: Date | string) {
  return new Date(d).toLocaleString('th-TH', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

/**
 * The printed slip itself.
 *
 * Deliberately styled in black on white with no theme colours — a thermal
 * printer has one ink, and a colour receipt wastes toner on an inkjet. Sizes
 * are in millimetres and points so the output is identical regardless of the
 * browser's zoom level.
 */
export function ReceiptSheet({ order, memberName }: { order: Order; memberName?: string }) {
  const lineTotal = (price: number, qty: number) => price * qty
  const paid = order.paymentMethod
    ? { cash: 'เงินสด / Cash', card: 'บัตร / Card', qr: 'QR / Transfer' }[order.paymentMethod]
    : '—'

  return (
    <div className="receipt-sheet">
      <div style={{ textAlign: 'center', marginBottom: '3mm' }}>
        <div style={{ fontSize: '13pt', fontWeight: 700, letterSpacing: '0.5pt' }}>{SHOP.name}</div>
        {SHOP.addressLines.map(line => (
          <div key={line} style={{ fontSize: '7pt' }}>{line}</div>
        ))}
        {SHOP.phone && <div style={{ fontSize: '7pt' }}>Tel. {SHOP.phone}</div>}
        {SHOP.taxId && <div style={{ fontSize: '7pt' }}>Tax ID {SHOP.taxId}</div>}
      </div>

      <div className="receipt-rule" />

      <div style={{ fontSize: '8pt', display: 'flex', flexDirection: 'column', gap: '0.6mm' }}>
        <div className="receipt-row">
          <span>ใบเสร็จรับเงิน / Receipt</span>
          <strong>#{order.orderNumber}</strong>
        </div>
        <div className="receipt-row">
          <span>วันที่ / Date</span>
          <span>{formatDateTime(order.createdAt)}</span>
        </div>
        {order.tableNumber != null && (
          <div className="receipt-row"><span>โต๊ะ / Table</span><span>{order.tableNumber}</span></div>
        )}
        {order.customerName && (
          <div className="receipt-row"><span>ลูกค้า / Customer</span><span>{order.customerName}</span></div>
        )}
        {memberName && (
          <div className="receipt-row"><span>สมาชิก / Member</span><span>{memberName}</span></div>
        )}
      </div>

      <div className="receipt-rule" />

      <table style={{ width: '100%', fontSize: '8pt', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left' }}>
            <th style={{ fontWeight: 600, paddingBottom: '1mm' }}>รายการ</th>
            <th style={{ fontWeight: 600, paddingBottom: '1mm', textAlign: 'center', width: '12%' }}>จน.</th>
            <th style={{ fontWeight: 600, paddingBottom: '1mm', textAlign: 'right', width: '24%' }}>รวม</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, i) => (
            <tr key={`${item.menuItem.id}-${i}`} style={{ verticalAlign: 'top' }}>
              <td style={{ paddingBottom: '1.2mm' }}>
                {item.menuItem.name}
                <div style={{ fontSize: '7pt' }}>@ {baht(item.menuItem.price)}</div>
                {item.note && <div style={{ fontSize: '7pt', fontStyle: 'italic' }}>* {item.note}</div>}
              </td>
              <td style={{ textAlign: 'center', paddingBottom: '1.2mm' }}>{item.quantity}</td>
              <td style={{ textAlign: 'right', paddingBottom: '1.2mm' }}>
                {baht(lineTotal(item.menuItem.price, item.quantity))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="receipt-rule" />

      <div style={{ fontSize: '8pt', display: 'flex', flexDirection: 'column', gap: '0.6mm' }}>
        <div className="receipt-row"><span>ยอดรวม / Subtotal</span><span>{baht(order.subtotal)}</span></div>
        {order.memberDiscount > 0 && (
          <div className="receipt-row"><span>ส่วนลดสมาชิก / Member</span><span>−{baht(order.memberDiscount)}</span></div>
        )}
        {order.discount > 0 && (
          <div className="receipt-row"><span>ส่วนลด / Discount</span><span>−{baht(order.discount)}</span></div>
        )}
        <div className="receipt-row">
          <span>VAT {Math.round(VAT_RATE * 100)}%</span><span>{baht(order.tax)}</span>
        </div>
      </div>

      <div className="receipt-rule" />

      <div className="receipt-row" style={{ fontSize: '12pt', fontWeight: 700, margin: '1mm 0 2mm' }}>
        <span>รวมทั้งสิ้น</span><span>฿{baht(order.total)}</span>
      </div>

      <div className="receipt-row" style={{ fontSize: '8pt' }}>
        <span>ชำระโดย / Paid by</span><span>{paid}</span>
      </div>

      {(order.memberDiscount > 0 || order.discount > 0) && (
        <div style={{ fontSize: '8pt', textAlign: 'center', marginTop: '2mm' }}>
          ประหยัดไป ฿{baht(order.memberDiscount + order.discount)}
        </div>
      )}

      <div className="receipt-rule" />

      <div style={{ fontSize: '8pt', textAlign: 'center', marginTop: '2mm' }}>{SHOP.footer}</div>
      {order.status === 'cancelled' && (
        <div style={{ fontSize: '11pt', fontWeight: 700, textAlign: 'center', marginTop: '3mm' }}>
          ** ยกเลิก / CANCELLED **
        </div>
      )}
    </div>
  )
}

/**
 * Mounts a receipt outside the app's DOM tree and opens the browser's print
 * dialog. Rendering into a body-level portal is what lets the print stylesheet
 * hide the entire application with a single rule — see `@media print` in
 * index.css.
 *
 * `onDone` fires after the dialog closes, whether the user printed or
 * cancelled, so the caller can unmount this.
 */
export function PrintableReceipt({
  order, memberName, onDone,
}: { order: Order; memberName?: string; onDone: () => void }) {
  useEffect(() => {
    const finish = () => onDone()
    window.addEventListener('afterprint', finish)

    // One frame so the portal is painted before the dialog captures the page.
    const id = requestAnimationFrame(() => window.print())

    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('afterprint', finish)
    }
  }, [onDone])

  return createPortal(
    <div className="print-area">
      <ReceiptSheet order={order} memberName={memberName} />
    </div>,
    document.body,
  )
}
