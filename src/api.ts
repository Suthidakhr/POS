import {
  MenuItem, Member, Order, OrderPage, OrderStatus, AuthUser, StaffAccount, Role,
  SalesSummary, SummaryPeriod,
} from './types'

const BASE = '/api'

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(BASE + url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(err.error || res.statusText)
  }
  return res.json()
}

// ─── MENU ────────────────────────────────────────────────────────────────────

export const fetchMenu = (): Promise<MenuItem[]> =>
  req('/menu')

export const createMenuItem = (item: Omit<MenuItem, 'id'>): Promise<MenuItem> =>
  req('/menu', { method: 'POST', body: JSON.stringify(item) })

export const updateMenuItem = (item: MenuItem): Promise<MenuItem> =>
  req(`/menu/${item.id}`, { method: 'PUT', body: JSON.stringify(item) })

export const deleteMenuItem = (id: string): Promise<void> =>
  req(`/menu/${id}`, { method: 'DELETE' })

// ─── MEMBERS ─────────────────────────────────────────────────────────────────

export const fetchMembers = (): Promise<Member[]> =>
  req('/members')

export const createMember = (data: { name: string; phone: string; email?: string }): Promise<Member> =>
  req('/members', { method: 'POST', body: JSON.stringify(data) })

export const deleteMember = (id: string): Promise<void> =>
  req(`/members/${id}`, { method: 'DELETE' })

// ─── ORDERS ──────────────────────────────────────────────────────────────────

/**
 * One page of orders, newest first.
 *
 * The first page (no `before`) also contains every still-open order, however
 * old — an order left at "preparing" since yesterday must not drop off the
 * board just because newer ones pushed it out of the window.
 */
export const fetchOrders = (opts: { limit?: number; before?: string } = {}): Promise<OrderPage> => {
  const query = new URLSearchParams()
  if (opts.limit != null) query.set('limit', String(opts.limit))
  if (opts.before) query.set('before', opts.before)
  const qs = query.toString()
  return req(`/orders${qs ? `?${qs}` : ''}`)
}

/**
 * Sends only the facts of the order — which items, how many, who for. The
 * server prices every line from menu_items and computes the discounts, tax
 * and total itself, then returns the saved order with those figures.
 */
export const createOrder = (payload: {
  items: { menuItem: { id: string }; quantity: number; note?: string }[]
  tableNumber?: number
  customerName?: string
  discount: number
  paymentMethod: 'cash' | 'card' | 'qr'
  memberId?: string
}): Promise<Order> =>
  req('/orders', { method: 'POST', body: JSON.stringify(payload) })

export const updateOrderStatus = (id: string, status: OrderStatus): Promise<void> =>
  req(`/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) })

export const deleteOrder = (id: string): Promise<void> =>
  req(`/orders/${id}`, { method: 'DELETE' })

// ─── SUMMARY ─────────────────────────────────────────────────────────────────

export const fetchSummary = (period: SummaryPeriod): Promise<SalesSummary> =>
  req(`/summary?period=${period}`)

// ─── AUTH ─────────────────────────────────────────────────────────────────────

export const getMe = (): Promise<AuthUser> =>
  req('/auth/me')

export const login = (name: string, pin: string): Promise<AuthUser> =>
  req('/auth/login', { method: 'POST', body: JSON.stringify({ name, pin }) })

export const logout = (): Promise<void> =>
  req('/auth/logout', { method: 'POST' })

export const fetchStaffNames = (): Promise<{ id: string; name: string }[]> =>
  req('/auth/staff')

// ─── STAFF ────────────────────────────────────────────────────────────────────

export const fetchStaff = (): Promise<StaffAccount[]> =>
  req('/staff')

export const createStaff = (data: { name: string; role: Role; pin: string }): Promise<StaffAccount> =>
  req('/staff', { method: 'POST', body: JSON.stringify(data) })

export const updateStaff = (
  id: string,
  data: Partial<{ name: string; role: Role; pin: string; active: boolean }>
): Promise<StaffAccount> =>
  req(`/staff/${id}`, { method: 'PUT', body: JSON.stringify(data) })
