export type Category = 'coffee' | 'tea' | 'smoothie' | 'food' | 'bakery'

export interface MenuItem {
  id: string
  name: string
  category: Category
  price: number
  description: string
  emoji: string
  available: boolean
}

export interface OrderItem {
  menuItem: MenuItem
  quantity: number
  note?: string
}

export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled'

export interface Order {
  id: string
  orderNumber: number
  items: OrderItem[]
  status: OrderStatus
  tableNumber?: number
  customerName?: string
  createdAt: Date
  completedAt?: Date
  subtotal: number
  total: number
  discount: number
  tax: number
  paymentMethod?: 'cash' | 'card' | 'qr'
  memberId?: string
  memberDiscount: number
}

export interface Member {
  id: string
  name: string
  phone: string
  email?: string
  joinedAt: Date
  totalSpent: number
  totalOrders: number
}

export type Page = 'order' | 'manage' | 'menu' | 'summary' | 'members' | 'settings'

export type Role = 'cashier' | 'manager'

export interface AuthUser {
  id: string
  name: string
  role: Role
}

/** One page of orders, newest first. See API.md § 8. */
export interface OrderPage {
  orders: Order[]
  /** Pass back as `before` to fetch the next page. `null` means no more. */
  nextCursor: string | null
}

export type SummaryPeriod = 'today' | 'week' | 'all'

/**
 * The Sales Summary figures, aggregated by the server.
 *
 * These used to be derived in the browser from every order ever placed, which
 * meant downloading the whole history to render one screen.
 */
export interface SalesSummary {
  period: SummaryPeriod
  /** Timezone the period boundaries and hourly buckets were computed in. */
  timezone: string
  revenue: number
  ordersCompleted: number
  avgOrderValue: number
  itemsSold: number
  taxCollected: number
  activeOrders: number
  cancelledOrders: number
  /** Dense series across opening hours — no gaps to fill in. */
  revenueByHour: { hour: number; revenue: number }[]
  paymentBreakdown: { method: string; orders: number; revenue: number }[]
  topItems: { name: string; emoji: string; quantity: number; revenue: number }[]
  revenueByCategory: { category: string; revenue: number }[]
  recentCompleted: {
    id: string
    orderNumber: number
    createdAt: string
    completedAt: string | null
    customerName: string | null
    tableNumber: number | null
    total: number
    paymentMethod: 'cash' | 'card' | 'qr' | null
  }[]
}

export interface StaffAccount {
  id: string
  name: string
  role: Role
  active: boolean
  createdAt: Date
}
