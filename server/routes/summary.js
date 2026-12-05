const { Router } = require('express')
const { pool } = require('../db')
const { OPEN_STATUSES, REPORT_TIMEZONE } = require('../lib/constants')
const requireRole = require('../middleware/requireRole')
const v = require('../lib/validate')

const router = Router()

// Reports are a manager's view of the business.
router.use(requireRole('manager'))

const PERIODS = ['today', 'week', 'all']

/** Opening hours shown on the hourly chart. */
const FIRST_HOUR = 7
const LAST_HOUR = 20

/**
 * Start of the requested period, as a timestamptz, evaluated in
 * REPORT_TIMEZONE rather than the database's zone.
 *
 * `today` means midnight local time, not midnight UTC — on a Neon instance
 * running in UTC those are seven hours apart, which would put a whole evening
 * of trade in the wrong day.
 */
const PERIOD_START = `
  CASE $1
    WHEN 'today' THEN (date_trunc('day', now() AT TIME ZONE $2) AT TIME ZONE $2)
    WHEN 'week'  THEN ((date_trunc('day', now() AT TIME ZONE $2) - INTERVAL '6 days') AT TIME ZONE $2)
    ELSE TIMESTAMPTZ '-infinity'
  END
`

// Every figure below counts completed orders only — an order still being made
// is not revenue yet. The two exceptions are the active and cancelled counts,
// which exist precisely to show what is not completed.
const QUERIES = {
  totals: `
    SELECT COUNT(*)::int                   AS orders_completed,
           COALESCE(SUM(total), 0)::int    AS revenue,
           COALESCE(SUM(tax), 0)::int      AS tax_collected
      FROM orders
     WHERE status = 'completed' AND created_at >= (${PERIOD_START})
  `,
  itemsSold: `
    SELECT COALESCE(SUM(oi.quantity), 0)::int AS items_sold
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
     WHERE o.status = 'completed' AND o.created_at >= (${PERIOD_START})
  `,
  stateCounts: `
    SELECT COUNT(*) FILTER (WHERE status = ANY($3))::int      AS active_orders,
           COUNT(*) FILTER (WHERE status = 'cancelled')::int  AS cancelled_orders
      FROM orders
     WHERE created_at >= (${PERIOD_START})
  `,
  revenueByHour: `
    SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE $2)::int AS hour,
           COALESCE(SUM(total), 0)::int                       AS revenue
      FROM orders
     WHERE status = 'completed' AND created_at >= (${PERIOD_START})
     GROUP BY 1
  `,
  paymentBreakdown: `
    SELECT COALESCE(payment_method, 'cash')  AS method,
           COUNT(*)::int                     AS orders,
           COALESCE(SUM(total), 0)::int      AS revenue
      FROM orders
     WHERE status = 'completed' AND created_at >= (${PERIOD_START})
     GROUP BY 1
  `,
  // Grouped by the snapshot name rather than menu_item_id: an item deleted
  // from the menu has a dangling id, and a report that splits "Latte" into two
  // rows because the item was recreated is not what anyone wants to read.
  topItems: `
    SELECT oi.item_name                              AS name,
           MAX(oi.item_emoji)                        AS emoji,
           SUM(oi.quantity)::int                     AS quantity,
           SUM(oi.item_price * oi.quantity)::int     AS revenue
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
     WHERE o.status = 'completed' AND o.created_at >= (${PERIOD_START})
     GROUP BY oi.item_name
     ORDER BY quantity DESC, revenue DESC
     LIMIT 8
  `,
  // Line revenue, before order-level discounts — the same basis the page used
  // when it computed this in the browser, so the numbers do not shift.
  revenueByCategory: `
    SELECT oi.item_category                          AS category,
           SUM(oi.item_price * oi.quantity)::int     AS revenue
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
     WHERE o.status = 'completed' AND o.created_at >= (${PERIOD_START})
       AND oi.item_category <> ''
     GROUP BY 1
     ORDER BY revenue DESC
  `,
  recentCompleted: `
    SELECT id, order_number, created_at, completed_at, customer_name,
           table_number, total, payment_method
      FROM orders
     WHERE status = 'completed' AND created_at >= (${PERIOD_START})
     ORDER BY created_at DESC
     LIMIT 10
  `,
}

/**
 * Postgres rejects a bind with more parameters than the statement uses, and
 * only some of these queries need the open-status list. Slice the shared list
 * down to each statement's highest placeholder.
 */
function paramsFor(sql, params) {
  const highest = Math.max(...[...sql.matchAll(/\$(\d+)/g)].map(m => Number(m[1])))
  return params.slice(0, highest)
}

/**
 * GET /api/summary?period=today|week|all
 *
 * Returns the Sales Summary screen's figures already aggregated. The page used
 * to derive all of this from every order held in the browser, which meant
 * downloading the entire order history to show one number.
 */
router.get('/', async (req, res, next) => {
  try {
    const period = v.oneOf(req.query.period, 'period', PERIODS, { required: false, fallback: 'today' })
    const params = [period, REPORT_TIMEZONE, OPEN_STATUSES]

    const [totals, itemsSold, stateCounts, byHour, payments, topItems, byCategory, recent] =
      await Promise.all(Object.values(QUERIES).map(sql => pool.query(sql, paramsFor(sql, params))))

    const t = totals.rows[0]
    const hourly = new Map(byHour.rows.map(r => [r.hour, r.revenue]))

    res.json({
      period,
      timezone: REPORT_TIMEZONE,
      revenue: t.revenue,
      ordersCompleted: t.orders_completed,
      // Rounded here rather than in SQL so the division is done once, on a
      // basis the client can re-derive from the two numbers above.
      avgOrderValue: t.orders_completed ? Math.round(t.revenue / t.orders_completed) : 0,
      itemsSold: itemsSold.rows[0].items_sold,
      taxCollected: t.tax_collected,
      activeOrders: stateCounts.rows[0].active_orders,
      cancelledOrders: stateCounts.rows[0].cancelled_orders,
      // Dense series across opening hours, so the chart does not have to
      // invent the gaps.
      revenueByHour: Array.from(
        { length: LAST_HOUR - FIRST_HOUR + 1 },
        (_, i) => ({ hour: FIRST_HOUR + i, revenue: hourly.get(FIRST_HOUR + i) || 0 })
      ),
      paymentBreakdown: payments.rows,
      topItems: topItems.rows,
      revenueByCategory: byCategory.rows,
      recentCompleted: recent.rows.map(r => ({
        id: r.id,
        orderNumber: r.order_number,
        createdAt: r.created_at,
        completedAt: r.completed_at,
        customerName: r.customer_name,
        tableNumber: r.table_number,
        total: r.total,
        paymentMethod: r.payment_method,
      })),
    })
  } catch (e) { next(e) }
})

module.exports = router
