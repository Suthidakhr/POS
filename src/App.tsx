import { useState, useCallback, useEffect, useRef } from 'react'
import { Order, OrderItem, OrderStatus, Page, MenuItem, Member, AuthUser } from './types'
import * as api from './api'
import { useBreakpoint } from './hooks/useBreakpoint'
import { useServerEvents } from './hooks/useServerEvents'
import Sidebar from './components/Sidebar'
import OrderPage from './components/OrderPage'
import ManageOrderPage from './components/ManageOrderPage'
import MenuManagePage from './components/MenuManagePage'
import SummaryPage from './components/SummaryPage'
import MembershipPage from './components/MembershipPage'
import SettingsPage from './components/SettingsPage'
import LoginPage from './components/LoginPage'
import { PrintableReceipt } from './components/Receipt'
import { colors } from './theme'

const CASHIER_PAGES: Page[] = ['order', 'manage']

export default function App() {
  const { isMobile } = useBreakpoint()
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [authChecked, setAuthChecked] = useState(false)

  const [page, setPage] = useState<Page>('order')
  const [orders, setOrdersState] = useState<Order[]>([])
  // Cursor for the next page of history; null once everything is loaded.
  const [ordersCursor, setOrdersCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  // Bumped by every change to `orders`. SummaryPage re-fetches its aggregates
  // when this moves, so the report stays live without holding the history.
  const [ordersVersion, setOrdersVersion] = useState(0)

  // Wrapping the setter rather than calling a bump alongside each mutation
  // means a new call site cannot forget to do it.
  const setOrders = useCallback<typeof setOrdersState>(updater => {
    setOrdersState(updater)
    setOrdersVersion(v => v + 1)
  }, [])
  const [cart, setCart] = useState<OrderItem[]>([])
  const [managedMenu, setManagedMenu] = useState<MenuItem[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  // A print *request*, not just an order. The counter is what makes clicking
  // the same receipt twice two separate requests — passing the order alone
  // meant React saw an unchanged value and skipped the re-render, so the
  // second click silently did nothing.
  const [receiptRequest, setReceiptRequest] = useState<{ order: Order; n: number } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function showToast(msg: string) {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast(msg)
    toastTimer.current = setTimeout(() => setToast(null), 3000)
  }

  function navigate(p: Page) {
    if (authUser?.role === 'cashier' && !CASHIER_PAGES.includes(p)) {
      showToast('Access restricted')
      return
    }
    setPage(p)
  }

  async function loadData() {
    setLoading(true)
    setError(null)
    try {
      const [menu, firstPage, fetchedMembers] = await Promise.all([
        api.fetchMenu(), api.fetchOrders(), api.fetchMembers()
      ])
      setManagedMenu(menu)
      setOrders(firstPage.orders)
      setOrdersCursor(firstPage.nextCursor)
      setMembers(fetchedMembers)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load data')
    } finally {
      setLoading(false)
    }
  }

  // Check for existing session on mount
  useEffect(() => {
    api.getMe()
      .then(user => {
        setAuthUser(user)
        setAuthChecked(true)
        return loadData()
      })
      .catch(() => {
        setAuthChecked(true)
      })
  }, [])

  async function handleLogin(user: AuthUser) {
    setAuthUser(user)
    setPage('order')
    await loadData()
  }

  async function handleLogout() {
    try { await api.logout() } catch { /* ignore */ }
    setAuthUser(null)
    setOrders([])
    setOrdersCursor(null)
    setManagedMenu([])
    setMembers([])
    setCart([])
    setPage('order')
  }

  // ─── Live updates ──────────────────────────────────────────────────────────
  //
  // Every handler must tolerate seeing its own change echoed back: the device
  // that made the edit has already updated local state optimistically, and the
  // broadcast reaches it too. Hence the id guards rather than blind appends.

  const connection = useServerEvents(
    Boolean(authUser),
    {
      'order:created': (order: Order) =>
        setOrders(prev => (prev.some(o => o.id === order.id) ? prev : [order, ...prev])),

      'order:status': ({ id, status, completedAt }: { id: string; status: OrderStatus; completedAt: string | null }) =>
        setOrders(prev => prev.map(o =>
          o.id === id ? { ...o, status, completedAt: completedAt ? new Date(completedAt) : undefined } : o
        )),

      'order:deleted': ({ id }: { id: string }) =>
        setOrders(prev => prev.filter(o => o.id !== id)),

      'menu:changed': (item: MenuItem) =>
        setManagedMenu(prev => (prev.some(m => m.id === item.id)
          ? prev.map(m => (m.id === item.id ? item : m))
          : [...prev, item])),

      'menu:deleted': ({ id }: { id: string }) =>
        setManagedMenu(prev => prev.filter(m => m.id !== id)),

      'member:created': (member: Member) =>
        setMembers(prev => (prev.some(m => m.id === member.id) ? prev : [member, ...prev])),

      'member:updated': (member: Member) =>
        setMembers(prev => prev.map(m => (m.id === member.id ? member : m))),

      'member:deleted': ({ id }: { id: string }) =>
        setMembers(prev => prev.filter(m => m.id !== id)),
    },
    // The stream cannot replay what was missed while the connection was down,
    // so a reconnect reloads everything once.
    loadData,
  )

  // ─── Cart & order handlers ─────────────────────────────────────────────────

  const addToCart = useCallback((item: MenuItem) => {
    setCart(prev => {
      const existing = prev.find(i => i.menuItem.id === item.id)
      if (existing) return prev.map(i => i.menuItem.id === item.id ? { ...i, quantity: i.quantity + 1 } : i)
      return [...prev, { menuItem: item, quantity: 1 }]
    })
  }, [])

  const updateCartItem = useCallback((itemId: string, quantity: number, note?: string) => {
    setCart(prev => {
      if (quantity <= 0) return prev.filter(i => i.menuItem.id !== itemId)
      return prev.map(i => i.menuItem.id === itemId ? { ...i, quantity, note: note ?? i.note } : i)
    })
  }, [])

  const clearCart = useCallback(() => setCart([]), [])

  // The cart is sent as items and quantities only; the server prices it and
  // returns the authoritative order, which is what we put into state.
  const placeOrder = useCallback(async (
    items: OrderItem[],
    opts: { tableNumber?: number; customerName?: string; discount: number; paymentMethod: 'cash' | 'card' | 'qr'; memberId?: string }
  ) => {
    const order = await api.createOrder({
      items: items.map(i => ({ menuItem: { id: i.menuItem.id }, quantity: i.quantity, note: i.note })),
      tableNumber: opts.tableNumber,
      customerName: opts.customerName,
      discount: opts.discount,
      paymentMethod: opts.paymentMethod,
      memberId: opts.memberId,
    })

    setOrders(prev => [order, ...prev])
    setCart([])

    if (opts.memberId) {
      setMembers(prev => prev.map(m =>
        m.id === opts.memberId
          ? { ...m, totalOrders: m.totalOrders + 1, totalSpent: m.totalSpent + order.total }
          : m
      ))
    }

    return order
  }, [])

  const updateOrderStatus = useCallback(async (orderId: string, status: OrderStatus) => {
    await api.updateOrderStatus(orderId, status)
    setOrders(prev => prev.map(o =>
      o.id === orderId
        ? { ...o, status, completedAt: status === 'completed' ? new Date() : o.completedAt }
        : o
    ))
  }, [])

  const deleteOrder = useCallback(async (orderId: string) => {
    await api.deleteOrder(orderId)
    setOrders(prev => prev.filter(o => o.id !== orderId))
  }, [])

  const updateMenuItem = useCallback(async (updated: MenuItem) => {
    await api.updateMenuItem(updated)
    setManagedMenu(prev => prev.map(m => m.id === updated.id ? updated : m))
  }, [])

  const addMenuItem = useCallback(async (item: Omit<MenuItem, 'id'>) => {
    const created = await api.createMenuItem(item)
    setManagedMenu(prev => [...prev, created])
  }, [])

  const deleteMenuItem = useCallback(async (id: string) => {
    await api.deleteMenuItem(id)
    setManagedMenu(prev => prev.filter(m => m.id !== id))
  }, [])

  const addMember = useCallback(async (data: { name: string; phone: string; email?: string }) => {
    const member = await api.createMember(data)
    setMembers(prev => [member, ...prev])
    return member
  }, [])

  const deleteMember = useCallback(async (id: string) => {
    await api.deleteMember(id)
    setMembers(prev => prev.filter(m => m.id !== id))
  }, [])

  const findMemberByPhone = useCallback((phone: string) => {
    return members.find(m => m.phone === phone.trim())
  }, [members])

  const printReceipt = useCallback((order: Order) => {
    setReceiptRequest(prev => ({ order, n: (prev?.n ?? 0) + 1 }))
  }, [])

  /**
   * Appends the next page of older orders. Deduplicated by id, because the
   * first page folds in open orders that may also appear further down the
   * history sequence.
   */
  const loadMoreOrders = useCallback(async () => {
    if (!ordersCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const next = await api.fetchOrders({ before: ordersCursor })
      setOrders(prev => {
        const seen = new Set(prev.map(o => o.id))
        return [...prev, ...next.orders.filter(o => !seen.has(o.id))]
      })
      setOrdersCursor(next.nextCursor)
    } finally {
      setLoadingMore(false)
    }
  }, [ordersCursor, loadingMore, setOrders])

  // The slip shows the member's name, which lives on the member record rather
  // than the order — the order only keeps the id and the discount it granted.
  const receiptMemberName = receiptRequest?.order.memberId
    ? members.find(m => m.id === receiptRequest.order.memberId)?.name
    : undefined

  // ─── Render ────────────────────────────────────────────────────────────────

  if (!authChecked) return <LoadingScreen message="Checking session…" />
  if (!authUser) return <LoginPage onLogin={handleLogin} />
  if (loading) return <LoadingScreen message="Connecting to database…" />
  if (error) return <ErrorScreen message={error} onRetry={loadData} />

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {toast && <Toast message={toast} />}
      {receiptRequest && (
        <PrintableReceipt
          // A new key per request remounts the component, so its print effect
          // runs again even when the same order is printed twice in a row.
          key={receiptRequest.n}
          order={receiptRequest.order}
          memberName={receiptMemberName}
          onDone={() => setReceiptRequest(null)}
        />
      )}
      <Sidebar
        page={page}
        onNavigate={navigate}
        orders={orders}
        members={members}
        user={authUser}
        onLogout={handleLogout}
        connection={connection}
      />
      <main style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', paddingTop: isMobile ? 48 : 0, paddingBottom: isMobile ? 60 : 0 }}>
        {page === 'order' && (
          <OrderPage
            menuItems={managedMenu}
            cart={cart}
            onAddToCart={addToCart}
            onUpdateCartItem={updateCartItem}
            onClearCart={clearCart}
            onPlaceOrder={placeOrder}
            onFindMember={findMemberByPhone}
            onPrintReceipt={printReceipt}
          />
        )}
        {page === 'manage' && (
          <ManageOrderPage
            orders={orders}
            onUpdateStatus={updateOrderStatus}
            onDeleteOrder={deleteOrder}
            canDeleteOrders={authUser.role === 'manager'}
            onPrintReceipt={printReceipt}
            onLoadMore={ordersCursor ? loadMoreOrders : undefined}
            loadingMore={loadingMore}
          />
        )}
        {page === 'menu' && (
          <MenuManagePage
            menuItems={managedMenu}
            onUpdateItem={updateMenuItem}
            onAddItem={addMenuItem}
            onDeleteItem={deleteMenuItem}
          />
        )}
        {page === 'summary' && <SummaryPage ordersVersion={ordersVersion} />}
        {page === 'members' && (
          <MembershipPage
            members={members}
            onAddMember={addMember}
            onDeleteMember={deleteMember}
          />
        )}
        {page === 'settings' && <SettingsPage />}
      </main>
    </div>
  )
}

function LoadingScreen({ message }: { message: string }) {
  return (
    <div style={{
      height: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', background: colors.surface, gap: 16,
    }}>
      <div style={{ fontSize: 52 }}>☕</div>
      <div style={{ fontSize: 20, fontWeight: 800, color: colors.primary, letterSpacing: 1 }}>Shesha Cafe POS</div>
      <div style={{ fontSize: 14, color: colors.beige }}>{message}</div>
    </div>
  )
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div style={{
      height: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', background: colors.surface, gap: 16,
    }}>
      <div style={{ fontSize: 52 }}>⚠️</div>
      <div style={{ fontSize: 20, fontWeight: 800, color: colors.primary }}>Cannot reach database</div>
      <div style={{
        fontSize: 13, color: colors.beige, maxWidth: 380, textAlign: 'center', lineHeight: 1.6,
      }}>{message}</div>
      <div style={{ fontSize: 12, color: colors.textPlaceholder, maxWidth: 380, textAlign: 'center' }}>
        Make sure the server is running: <code>npm run dev:all</code>
      </div>
      <button
        onClick={onRetry}
        style={{
          marginTop: 8, padding: '11px 28px', borderRadius: 10,
          background: colors.primary, color: colors.white, fontSize: 14, fontWeight: 700,
        }}
      >
        Retry
      </button>
    </div>
  )
}

function Toast({ message }: { message: string }) {
  return (
    <div style={{
      position: 'fixed', top: 20, left: '50%', transform: 'translateX(-50%)',
      background: colors.text, color: colors.white, padding: '10px 20px',
      borderRadius: 10, fontSize: 13, fontWeight: 600, zIndex: 9999,
      boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
    }}>
      {message}
    </div>
  )
}
