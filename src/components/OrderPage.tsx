import { useState } from 'react'
import { MenuItem, OrderItem, Order, Member } from '../types'
import { categories } from '../data/menu'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { VAT_RATE, MEMBER_DISCOUNT_RATE } from '../constants'
import { colors } from '../theme'

interface Props {
  menuItems: MenuItem[]
  cart: OrderItem[]
  onAddToCart: (item: MenuItem) => void
  onUpdateCartItem: (id: string, qty: number, note?: string) => void
  onClearCart: () => void
  onPlaceOrder: (
    items: OrderItem[],
    opts: {
      tableNumber?: number
      customerName?: string
      discount: number
      paymentMethod: 'cash' | 'card' | 'qr'
      memberId?: string
    }
  ) => Promise<Order>
  onFindMember: (phone: string) => Member | undefined
  onPrintReceipt: (order: Order) => void
}

export default function OrderPage({ menuItems, cart, onAddToCart, onUpdateCartItem, onClearCart, onPlaceOrder, onFindMember, onPrintReceipt }: Props) {
  const { isMobile, isTablet } = useBreakpoint()
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [tableNumber, setTableNumber] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [discount, setDiscount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'qr'>('cash')
  const [showSuccess, setShowSuccess] = useState(false)
  const [lastOrder, setLastOrder] = useState<Order | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [mobileView, setMobileView] = useState<'menu' | 'cart'>('menu')

  const [memberPhone, setMemberPhone] = useState('')
  const [activeMember, setActiveMember] = useState<Member | null>(null)
  const [memberNotFound, setMemberNotFound] = useState(false)

  const filtered = menuItems.filter(m => {
    const catMatch = selectedCategory === 'all' || m.category === selectedCategory
    const searchMatch = m.name.toLowerCase().includes(search.toLowerCase())
    return catMatch && searchMatch && m.available
  })

  // Preview only — server/lib/pricing.js runs the same formula and its result
  // is what gets charged. Keep the two in step via src/constants.ts.
  const subtotal = cart.reduce((s, i) => s + i.menuItem.price * i.quantity, 0)
  const memberDiscountAmt = activeMember ? Math.round(subtotal * MEMBER_DISCOUNT_RATE) : 0
  const manualDiscountAmt = Math.min(Math.max(0, Number(discount) || 0), subtotal - memberDiscountAmt)
  const totalDiscount = memberDiscountAmt + manualDiscountAmt
  const discounted = subtotal - totalDiscount
  const tax = Math.round(discounted * VAT_RATE)
  const total = discounted + tax
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0)

  const handleLookupMember = () => {
    setMemberNotFound(false)
    if (!memberPhone.trim()) return
    const found = onFindMember(memberPhone)
    if (found) {
      setActiveMember(found)
      setCustomerName(found.name)
      setMemberNotFound(false)
    } else {
      setActiveMember(null)
      setMemberNotFound(true)
    }
  }

  const handleClearMember = () => {
    setActiveMember(null)
    setMemberPhone('')
    setMemberNotFound(false)
    setCustomerName('')
  }

  const handlePlaceOrder = async () => {
    if (cart.length === 0 || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const order = await onPlaceOrder(cart, {
        tableNumber: tableNumber ? Number(tableNumber) : undefined,
        customerName: customerName || undefined,
        discount: manualDiscountAmt,
        paymentMethod,
        memberId: activeMember?.id,
      })
      setLastOrder(order)
      setShowSuccess(true)
      setTableNumber('')
      setCustomerName('')
      setDiscount('')
      setPaymentMethod('cash')
      setActiveMember(null)
      setMemberPhone('')
      setMemberNotFound(false)
      if (isMobile) setMobileView('menu')
      setTimeout(() => setShowSuccess(false), 3500)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to place order')
    } finally {
      setSubmitting(false)
    }
  }

  // ── Cart panel (shared between mobile and desktop) ────────────────────────
  const CartPanel = (
    <div style={{
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
      background: colors.white,
      ...(isMobile
        ? { flex: 1 }
        : { width: isTablet ? 280 : 320, flexShrink: 0, borderLeft: `1px solid ${colors.borderSoft}` }
      ),
    }}>
      <div style={{ padding: '16px 20px 12px', borderBottom: `1px solid ${colors.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: colors.primary }}>Order Cart</h2>
          {cart.length > 0 && (
            <button onClick={onClearCart} style={{ fontSize: 12, color: colors.beige, background: 'none', textDecoration: 'underline' }}>
              Clear all
            </button>
          )}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
        {cart.length === 0 ? (
          <div style={{ textAlign: 'center', color: colors.beige, padding: '40px 20px', fontSize: 14 }}>
            <div style={{ fontSize: 40, marginBottom: 8 }}>🛒</div>
            Add items to start an order
          </div>
        ) : (
          cart.map(item => (
            <CartItem key={item.menuItem.id} item={item} onUpdate={onUpdateCartItem} />
          ))
        )}
      </div>

      <div style={{ padding: '12px 20px', borderTop: `1px solid ${colors.border}` }}>
        {/* Member Lookup */}
        <div style={{
          background: activeMember ? colors.successBgSoft : colors.surfaceAlt,
          border: `1.5px solid ${activeMember ? colors.accent : colors.borderSoft}`,
          borderRadius: 10, padding: '10px 12px', marginBottom: 10,
        }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: colors.primary, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
            👤 Member Lookup
          </div>
          {activeMember ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13, color: colors.textStrong }}>{activeMember.name}</div>
                <div style={{ fontSize: 11, color: colors.primary, fontWeight: 600 }}>✓ Member · 10% discount applied</div>
              </div>
              <button onClick={handleClearMember} style={{ fontSize: 11, color: colors.beige, background: 'none', textDecoration: 'underline' }}>Remove</button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={memberPhone}
                onChange={e => { setMemberPhone(e.target.value); setMemberNotFound(false) }}
                onKeyDown={e => e.key === 'Enter' && handleLookupMember()}
                placeholder="Phone number"
                style={{
                  flex: 1, padding: '7px 10px', borderRadius: 7,
                  border: `1.5px solid ${memberNotFound ? colors.danger : colors.borderStrong}`,
                  fontSize: 13, outline: 'none', background: colors.white,
                }}
              />
              <button
                onClick={handleLookupMember}
                style={{ padding: '7px 12px', borderRadius: 7, background: colors.primary, color: colors.white, fontSize: 12, fontWeight: 700 }}
              >Find</button>
            </div>
          )}
          {memberNotFound && (
            <div style={{ fontSize: 11, color: colors.danger, marginTop: 5 }}>
              No member found ·{' '}
              <span style={{ textDecoration: 'underline', cursor: 'pointer', color: colors.primary }}
                onClick={() => { setMemberNotFound(false); setMemberPhone('') }}>Clear</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <input value={tableNumber} onChange={e => setTableNumber(e.target.value)} placeholder="Table #" type="number" style={inputStyle} />
          <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Customer name" style={inputStyle} />
        </div>
        <input
          value={discount} onChange={e => setDiscount(e.target.value)}
          placeholder="Extra discount (฿)" type="number"
          style={{ ...inputStyle, width: '100%', marginBottom: 8, flex: 'none' }}
        />

        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          {(['cash', 'card', 'qr'] as const).map(m => (
            <button
              key={m}
              onClick={() => setPaymentMethod(m)}
              style={{
                flex: 1, padding: '7px 0', borderRadius: 8,
                border: `1.5px solid ${paymentMethod === m ? colors.cta : colors.borderStrong}`,
                background: paymentMethod === m ? colors.highlight : colors.surfaceAlt,
                color: paymentMethod === m ? colors.ctaText : colors.textFaint,
                fontSize: 12, fontWeight: 600, textTransform: 'uppercase',
              }}
            >
              {m === 'cash' ? '💵' : m === 'card' ? '💳' : '📱'} {m}
            </button>
          ))}
        </div>

        <div style={{ fontSize: 13, color: colors.textFaint, marginBottom: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
            <span>Subtotal</span><span>฿{subtotal.toFixed(0)}</span>
          </div>
          {memberDiscountAmt > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3, color: colors.primary, fontWeight: 600 }}>
              <span>Member 10%</span><span>-฿{memberDiscountAmt.toFixed(0)}</span>
            </div>
          )}
          {manualDiscountAmt > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3, color: colors.accent }}>
              <span>Discount</span><span>-฿{manualDiscountAmt.toFixed(0)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
            <span>Tax (7%)</span><span>฿{tax.toFixed(0)}</span>
          </div>
        </div>
        <div style={{
          display: 'flex', justifyContent: 'space-between', fontWeight: 700,
          fontSize: 17, color: colors.primary, borderTop: `1px solid ${colors.border}`,
          paddingTop: 8, marginBottom: 12,
        }}>
          <span>Total</span><span>฿{total.toFixed(0)}</span>
        </div>

        {submitError && (
          <div style={{
            fontSize: 12, color: colors.danger, background: colors.dangerBg,
            border: `1px solid ${colors.dangerBorder}`, borderRadius: 8,
            padding: '8px 12px', marginBottom: 8,
          }}>
            {submitError}
          </div>
        )}
        <button
          onClick={handlePlaceOrder}
          disabled={cart.length === 0 || submitting}
          style={{
            width: '100%', padding: '13px', borderRadius: 10,
            background: cart.length === 0 || submitting ? colors.borderStrong : colors.cta,
            color: cart.length === 0 || submitting ? colors.textPlaceholder : colors.white,
            fontSize: 15, fontWeight: 700, transition: 'all 0.2s',
          }}
        >
          {submitting ? 'Placing…' : 'Place Order'}
        </button>
      </div>
    </div>
  )

  // ── Menu panel ─────────────────────────────────────────────────────────────
  const menuGridCols = isMobile
    ? 'repeat(auto-fill, minmax(140px, 1fr))'
    : 'repeat(auto-fill, minmax(160px, 1fr))'

  const MenuPanel = (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ padding: isMobile ? '12px 16px 0' : '20px 24px 0', background: colors.surface }}>
        {!isMobile && <h1 style={{ fontSize: 22, fontWeight: 700, color: colors.primary, marginBottom: 14 }}>New Order</h1>}
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search menu..."
          style={{
            width: '100%', padding: '10px 16px', borderRadius: 10,
            border: `1.5px solid ${colors.beige}`, fontSize: 14,
            background: colors.white, outline: 'none', marginBottom: 14,
            boxSizing: 'border-box',
          }}
        />
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 14 }}>
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              style={{
                padding: '7px 16px', borderRadius: 20,
                background: selectedCategory === cat.id ? colors.primary : colors.white,
                color: selectedCategory === cat.id ? colors.white : colors.primary,
                border: `1.5px solid ${selectedCategory === cat.id ? colors.primary : colors.beige}`,
                fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap',
                display: 'flex', alignItems: 'center', gap: 5,
              }}
            >
              {cat.emoji} {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{
        flex: 1, overflowY: 'auto',
        padding: isMobile ? '12px 16px 16px' : '12px 24px 24px',
        display: 'grid', gridTemplateColumns: menuGridCols,
        gap: 12, alignContent: 'start',
      }}>
        {filtered.map(item => (
          <MenuCard
            key={item.id}
            item={item}
            onClick={() => {
              onAddToCart(item)
              // On mobile, briefly show cart tab to confirm add
              if (isMobile) {
                // stay on menu but user can see count update in tab
              }
            }}
          />
        ))}
        {filtered.length === 0 && (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', color: colors.beige, padding: 40, fontSize: 15 }}>
            No items found
          </div>
        )}
      </div>
    </div>
  )

  // ── Mobile layout: tabs ───────────────────────────────────────────────────
  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
        {/* Tab bar */}
        <div style={{
          display: 'flex', background: colors.white,
          borderBottom: `1px solid ${colors.border}`, flexShrink: 0,
        }}>
          <button
            onClick={() => setMobileView('menu')}
            style={{
              flex: 1, padding: '12px 8px', fontSize: 14, fontWeight: mobileView === 'menu' ? 700 : 400,
              color: mobileView === 'menu' ? colors.primary : colors.textPlaceholder,
              borderBottom: mobileView === 'menu' ? `2px solid ${colors.primary}` : '2px solid transparent',
              background: 'transparent',
            }}
          >
            🍽️ Menu
          </button>
          <button
            onClick={() => setMobileView('cart')}
            style={{
              flex: 1, padding: '12px 8px', fontSize: 14, fontWeight: mobileView === 'cart' ? 700 : 400,
              color: mobileView === 'cart' ? colors.primary : colors.textPlaceholder,
              borderBottom: mobileView === 'cart' ? `2px solid ${colors.primary}` : '2px solid transparent',
              background: 'transparent', position: 'relative',
            }}
          >
            🛒 Cart{cartCount > 0 ? ` (${cartCount})` : ''}
            {cartCount > 0 && mobileView === 'menu' && (
              <span style={{
                position: 'absolute', top: 8, right: 'calc(50% - 36px)',
                background: colors.cta, color: colors.white, fontSize: 10, fontWeight: 700,
                borderRadius: 8, padding: '1px 5px', minWidth: 16,
              }}>
                {cartCount}
              </span>
            )}
          </button>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {mobileView === 'menu' ? MenuPanel : CartPanel}
        </div>

        {/* Success toast */}
        {showSuccess && lastOrder && (
          <div style={{
            position: 'fixed', bottom: 72, left: '50%', transform: 'translateX(-50%)',
            background: colors.primary, color: colors.white, padding: '12px 24px',
            borderRadius: 12, fontSize: 14, fontWeight: 600, zIndex: 1000,
            boxShadow: '0 4px 20px rgba(0,0,0,0.2)', whiteSpace: 'nowrap',
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <span>✓ Order #{lastOrder.orderNumber} — ฿{lastOrder.total}</span>
            <button
              onClick={() => onPrintReceipt(lastOrder)}
              style={receiptButtonStyle}
            >
              🧾 Receipt
            </button>
          </div>
        )}
      </div>
    )
  }

  // ── Desktop / Tablet layout: side by side ─────────────────────────────────
  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {MenuPanel}
      {CartPanel}

      {showSuccess && lastOrder && (
        <div style={{
          position: 'fixed', bottom: 30, left: '50%', transform: 'translateX(-50%)',
          background: colors.primary, color: colors.white, padding: '14px 28px',
          borderRadius: 12, fontSize: 15, fontWeight: 600, zIndex: 1000,
          boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
          display: 'flex', alignItems: 'center', gap: 14,
        }}>
          <span>
            ✓ Order #{lastOrder.orderNumber} placed — ฿{lastOrder.total}
            {lastOrder.memberDiscount > 0 && ` (saved ฿${lastOrder.memberDiscount})`}
          </span>
          <button onClick={() => onPrintReceipt(lastOrder)} style={receiptButtonStyle}>
            🧾 Print receipt
          </button>
        </div>
      )}
    </div>
  )
}

const receiptButtonStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.18)', color: colors.white,
  borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700,
  whiteSpace: 'nowrap',
}

const inputStyle: React.CSSProperties = {
  flex: 1, padding: '8px 12px', borderRadius: 8,
  border: `1.5px solid ${colors.borderStrong}`, fontSize: 13, outline: 'none', background: colors.surfaceAlt,
}

function MenuCard({ item, onClick }: { item: MenuItem; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: colors.white, border: `1.5px solid ${colors.border}`, borderRadius: 12,
        padding: '16px 12px', textAlign: 'left', transition: 'all 0.15s',
        cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4,
      }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLElement).style.borderColor = colors.accent
        ;(e.currentTarget as HTMLElement).style.boxShadow = '0 2px 12px rgba(117,134,80,0.12)'
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLElement).style.borderColor = colors.border
        ;(e.currentTarget as HTMLElement).style.boxShadow = 'none'
      }}
    >
      <div style={{ fontSize: 28, marginBottom: 4 }}>{item.emoji}</div>
      <div style={{ fontWeight: 600, fontSize: 13, color: colors.textStrong, lineHeight: 1.3 }}>{item.name}</div>
      <div style={{ fontSize: 11, color: colors.beige, lineHeight: 1.3 }}>{item.description}</div>
      <div style={{ fontWeight: 700, color: colors.cta, fontSize: 15, marginTop: 4 }}>฿{item.price}</div>
    </button>
  )
}

function CartItem({ item, onUpdate }: { item: OrderItem; onUpdate: (id: string, qty: number, note?: string) => void }) {
  const [showNote, setShowNote] = useState(false)
  const [note, setNote] = useState(item.note || '')

  return (
    <div style={{ padding: '10px 20px', borderBottom: `1px solid ${colors.surfaceMuted}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 18 }}>{item.menuItem.emoji}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.menuItem.name}</div>
          <div style={{ fontSize: 12, color: colors.beige }}>฿{item.menuItem.price} each</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            onClick={() => onUpdate(item.menuItem.id, item.quantity - 1)}
            style={{
              width: 26, height: 26, borderRadius: 6, background: colors.border,
              color: colors.primary, fontSize: 16, fontWeight: 700, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
            }}
          >−</button>
          <span style={{ fontSize: 14, fontWeight: 600, minWidth: 18, textAlign: 'center' }}>{item.quantity}</span>
          <button
            onClick={() => onUpdate(item.menuItem.id, item.quantity + 1)}
            style={{
              width: 26, height: 26, borderRadius: 6, background: colors.primary,
              color: colors.white, fontSize: 16, fontWeight: 700, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
            }}
          >+</button>
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, color: colors.cta, minWidth: 45, textAlign: 'right' }}>
          ฿{item.menuItem.price * item.quantity}
        </div>
      </div>
      <div style={{ marginTop: 4 }}>
        <button
          onClick={() => setShowNote(!showNote)}
          style={{ fontSize: 11, color: colors.accent, background: 'none', textDecoration: 'underline' }}
        >
          {item.note ? `Note: ${item.note}` : '+ note'}
        </button>
      </div>
      {showNote && (
        <input
          value={note}
          onChange={e => setNote(e.target.value)}
          onBlur={() => { onUpdate(item.menuItem.id, item.quantity, note); setShowNote(false) }}
          placeholder="e.g. no sugar, extra hot..."
          autoFocus
          style={{
            marginTop: 6, width: '100%', padding: '5px 8px',
            borderRadius: 6, border: `1px solid ${colors.accent}`, fontSize: 12, outline: 'none',
            boxSizing: 'border-box',
          }}
        />
      )}
    </div>
  )
}
