import { useState } from 'react'
import { Order, OrderStatus } from '../types'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { colors } from '../theme'

interface Props {
  orders: Order[]
  onUpdateStatus: (id: string, status: OrderStatus) => Promise<void>
  onDeleteOrder: (id: string) => Promise<void>
  /** Removing an order is manager-only on the server; hide the button otherwise. */
  canDeleteOrders: boolean
  onPrintReceipt: (order: Order) => void
  /** Present only while older orders remain unloaded. */
  onLoadMore?: () => void
  loadingMore: boolean
}

const STATUS_CONFIG: Record<OrderStatus, { label: string; color: string; bg: string; next?: OrderStatus; nextLabel?: string }> = {
  pending:   { label: 'Pending',   color: colors.ctaDark, bg: colors.warningBg, next: 'preparing', nextLabel: 'Start Preparing' },
  preparing: { label: 'Preparing', color: colors.info, bg: colors.infoBg, next: 'ready',     nextLabel: 'Mark Ready' },
  ready:     { label: 'Ready',     color: colors.success, bg: colors.successBg, next: 'completed', nextLabel: 'Complete' },
  completed: { label: 'Completed', color: colors.textMuted,    bg: colors.border },
  cancelled: { label: 'Cancelled', color: colors.textFaint,    bg: colors.surfaceSubtle },
}

const tabs: { id: string; label: string; statuses: OrderStatus[] }[] = [
  { id: 'active', label: 'Active',     statuses: ['pending', 'preparing', 'ready'] },
  { id: 'done',   label: 'Completed',  statuses: ['completed'] },
  { id: 'all',    label: 'All Orders', statuses: ['pending', 'preparing', 'ready', 'completed', 'cancelled'] },
]

function formatTime(d: Date) {
  return new Date(d).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
}

function elapsed(d: Date) {
  const mins = Math.floor((Date.now() - new Date(d).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  return `${Math.floor(mins / 60)}h ${mins % 60}m ago`
}

export default function ManageOrderPage({ orders, onUpdateStatus, onDeleteOrder, canDeleteOrders, onPrintReceipt, onLoadMore, loadingMore }: Props) {
  const { isMobile } = useBreakpoint()
  const [activeTab, setActiveTab] = useState('active')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const tab = tabs.find(t => t.id === activeTab)!
  const filtered = orders.filter(o => tab.statuses.includes(o.status))

  const hPad = isMobile ? '14px 16px' : '20px 28px'
  const listPad = isMobile ? '12px 16px' : '16px 28px'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: colors.surface }}>
      {/* Header */}
      <div style={{ padding: hPad, paddingBottom: 0, background: colors.white, borderBottom: `1px solid ${colors.border}` }}>
        <h1 style={{ fontSize: isMobile ? 18 : 22, fontWeight: 700, color: colors.primary, marginBottom: 12 }}>Manage Orders</h1>
        <div style={{ display: 'flex', gap: 4, overflowX: 'auto' }}>
          {tabs.map(t => {
            const count = orders.filter(o => t.statuses.includes(o.status)).length
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                style={{
                  padding: isMobile ? '8px 14px' : '9px 20px',
                  borderRadius: '8px 8px 0 0',
                  background: activeTab === t.id ? colors.surface : 'transparent',
                  color: activeTab === t.id ? colors.primary : colors.textPlaceholder,
                  fontWeight: activeTab === t.id ? 700 : 400,
                  fontSize: isMobile ? 13 : 14,
                  borderBottom: activeTab === t.id ? `2px solid ${colors.primary}` : '2px solid transparent',
                  whiteSpace: 'nowrap',
                }}
              >
                {t.label}{' '}
                {count > 0 && (
                  <span style={{
                    background: activeTab === t.id ? colors.primary : colors.borderStrong,
                    color: activeTab === t.id ? colors.white : colors.textFaint,
                    borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 4,
                  }}>{count}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Order List */}
      <div style={{ flex: 1, overflowY: 'auto', padding: listPad }}>
        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', color: colors.beige, padding: '60px 0', fontSize: 15 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📋</div>
            No orders here
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
          {filtered.map(order => {
            const cfg = STATUS_CONFIG[order.status]
            const expanded = expandedId === order.id
            return (
              <div key={order.id} style={{
                background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`,
                overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.04)',
              }}>
                <div
                  style={{ padding: '14px 18px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}
                  onClick={() => setExpandedId(expanded ? null : order.id)}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: 10,
                    background: colors.highlight, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 800, fontSize: 16, color: colors.primary, flexShrink: 0,
                  }}>
                    #{order.orderNumber}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: colors.textStrong, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {order.customerName || `Order #${order.orderNumber}`}
                      {order.tableNumber && <span style={{ color: colors.beige, fontWeight: 400, fontSize: 12 }}> · T{order.tableNumber}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: colors.beige, marginTop: 2 }}>
                      {formatTime(order.createdAt)} · {elapsed(order.createdAt)} · {order.items.reduce((s, i) => s + i.quantity, 0)} items
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5, flexShrink: 0 }}>
                    <span style={{
                      background: cfg.bg, color: cfg.color,
                      borderRadius: 8, padding: '3px 10px', fontSize: 11, fontWeight: 700,
                    }}>{cfg.label}</span>
                    <span style={{ fontWeight: 700, color: colors.cta, fontSize: 14 }}>฿{order.total}</span>
                  </div>
                </div>

                {expanded && (
                  <div style={{ borderTop: `1px solid ${colors.surfaceMuted}`, padding: '10px 18px' }}>
                    {order.items.map((item, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13, color: colors.textMuted }}>
                        <span>{item.menuItem.emoji} {item.menuItem.name} ×{item.quantity}{item.note && <span style={{ color: colors.beige }}> ({item.note})</span>}</span>
                        <span>฿{item.menuItem.price * item.quantity}</span>
                      </div>
                    ))}
                    <div style={{ borderTop: `1px solid ${colors.border}`, marginTop: 8, paddingTop: 8, fontSize: 12, color: colors.textPlaceholder }}>
                      {order.discount > 0 && <div>Discount: -฿{order.discount}</div>}
                      <div>Tax: ฿{order.tax}</div>
                      <div style={{ fontWeight: 700, color: colors.primary, fontSize: 14, marginTop: 4 }}>Total: ฿{order.total}</div>
                      <div style={{ marginTop: 2 }}>Payment: {order.paymentMethod?.toUpperCase()}</div>
                    </div>
                  </div>
                )}

                {order.status !== 'completed' && order.status !== 'cancelled' && (
                  <div style={{ padding: '10px 18px', borderTop: `1px solid ${colors.surfaceMuted}`, display: 'flex', gap: 8 }}>
                    {cfg.next && (
                      <button
                        disabled={busyId === order.id}
                        onClick={async () => {
                          setBusyId(order.id)
                          await onUpdateStatus(order.id, cfg.next!).finally(() => setBusyId(null))
                        }}
                        style={{
                          flex: 1, padding: '8px', borderRadius: 8,
                          background: busyId === order.id ? colors.textPlaceholder : colors.primary,
                          color: colors.white, fontSize: 13, fontWeight: 600,
                        }}
                      >
                        {busyId === order.id ? '…' : cfg.nextLabel}
                      </button>
                    )}
                    <button
                      disabled={busyId === order.id}
                      onClick={async () => {
                        setBusyId(order.id)
                        await onUpdateStatus(order.id, 'cancelled').finally(() => setBusyId(null))
                      }}
                      style={{
                        padding: '8px 14px', borderRadius: 8,
                        background: colors.surfaceMuted, color: colors.beige,
                        fontSize: 13, fontWeight: 600, border: `1px solid ${colors.borderMuted}`,
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
                <div style={{
                  padding: '10px 18px', borderTop: `1px solid ${colors.surfaceMuted}`,
                  display: 'flex', alignItems: 'center', gap: 16,
                }}>
                  <button
                    onClick={() => onPrintReceipt(order)}
                    style={{ fontSize: 12, color: colors.primary, background: 'none', fontWeight: 600 }}
                  >
                    🧾 {order.status === 'completed' || order.status === 'cancelled' ? 'Reprint receipt' : 'Print receipt'}
                  </button>
                  {canDeleteOrders && (order.status === 'completed' || order.status === 'cancelled') && (
                    <button
                      disabled={busyId === order.id}
                      onClick={async () => {
                        setBusyId(order.id)
                        await onDeleteOrder(order.id).finally(() => setBusyId(null))
                      }}
                      style={{ fontSize: 12, color: colors.beige, background: 'none', textDecoration: 'underline' }}
                    >
                      {busyId === order.id ? 'Removing…' : 'Remove'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}

          {onLoadMore && activeTab !== 'active' && (
            <div style={{ textAlign: 'center', padding: '18px 0 8px' }}>
              <button
                onClick={onLoadMore}
                disabled={loadingMore}
                style={{
                  padding: '10px 22px', borderRadius: 10,
                  background: colors.white, color: colors.primary,
                  border: `1.5px solid ${colors.border}`,
                  fontSize: 13, fontWeight: 600,
                  opacity: loadingMore ? 0.6 : 1,
                }}
              >
                {loadingMore ? 'Loading…' : 'Load older orders'}
              </button>
              <div style={{ fontSize: 11, color: colors.beige, marginTop: 8 }}>
                Showing the {orders.length} most recent orders
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
