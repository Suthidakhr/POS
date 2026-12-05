const { Pool } = require('pg')
const bcrypt = require('bcrypt')
const { SEED_MENU } = require('./lib/seed-menu')
const { CATEGORIES, ORDER_STATUSES, PAYMENT_METHODS, ROLES } = require('./lib/constants')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('neon.tech') ? { rejectUnauthorized: false } : false
})

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

function mapMenuItem(r) {
  return { id: r.id, name: r.name, category: r.category, price: r.price, description: r.description, emoji: r.emoji, available: r.available }
}

function mapMember(r) {
  return { id: r.id, name: r.name, phone: r.phone, email: r.email, joinedAt: r.joined_at, totalSpent: r.total_spent, totalOrders: r.total_orders }
}

function mapOrderItem(i) {
  return {
    menuItem: {
      id: i.menu_item_id || '',
      name: i.item_name,
      price: i.item_price,
      emoji: i.item_emoji,
      category: i.item_category,
      description: '',
      available: true,
    },
    quantity: i.quantity,
    note: i.note || undefined,
  }
}

/**
 * snake_case row → camelCase API shape.
 * @param {object} o          a row from `orders`
 * @param {object[]} itemRows the `order_items` rows belonging to that order
 */
function mapOrder(o, itemRows = []) {
  return {
    id: o.id,
    orderNumber: o.order_number,
    status: o.status,
    tableNumber: o.table_number,
    customerName: o.customer_name,
    createdAt: o.created_at,
    completedAt: o.completed_at,
    subtotal: o.subtotal,
    total: o.total,
    discount: o.discount,
    memberDiscount: o.member_discount,
    tax: o.tax,
    paymentMethod: o.payment_method,
    memberId: o.member_id,
    items: itemRows.map(mapOrderItem),
  }
}

/** order_items rows (any number of orders) → Map<order_id, rows[]>, one pass. */
function groupItemsByOrder(itemRows) {
  const byOrder = new Map()
  for (const row of itemRows) {
    const list = byOrder.get(row.order_id)
    if (list) list.push(row)
    else byOrder.set(row.order_id, [row])
  }
  return byOrder
}

const sqlList = values => values.map(v => `'${v}'`).join(', ')

// ─── Schema ──────────────────────────────────────────────────────────────────

const CREATE_TABLES = `
  CREATE TABLE IF NOT EXISTS menu_items (
    id          VARCHAR(20) PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    category    VARCHAR(20)  NOT NULL,
    price       INTEGER      NOT NULL,
    description TEXT         DEFAULT '',
    emoji       VARCHAR(10)  DEFAULT '☕',
    available   BOOLEAN      DEFAULT TRUE
  );

  CREATE TABLE IF NOT EXISTS members (
    id           VARCHAR(20) PRIMARY KEY,
    name         VARCHAR(100) NOT NULL,
    phone        VARCHAR(20)  UNIQUE NOT NULL,
    email        VARCHAR(100),
    joined_at    TIMESTAMPTZ  DEFAULT NOW(),
    total_spent  INTEGER      DEFAULT 0,
    total_orders INTEGER      DEFAULT 0
  );

  CREATE SEQUENCE IF NOT EXISTS order_number_seq START 1;

  CREATE TABLE IF NOT EXISTS orders (
    id              VARCHAR(20) PRIMARY KEY,
    order_number    INTEGER     DEFAULT nextval('order_number_seq'),
    status          VARCHAR(20) DEFAULT 'pending',
    table_number    INTEGER,
    customer_name   VARCHAR(100),
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    completed_at    TIMESTAMPTZ,
    subtotal        INTEGER     NOT NULL DEFAULT 0,
    total           INTEGER     NOT NULL,
    discount        INTEGER     DEFAULT 0,
    member_discount INTEGER     DEFAULT 0,
    tax             INTEGER     DEFAULT 0,
    payment_method  VARCHAR(10),
    member_id       VARCHAR(20) REFERENCES members(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id            SERIAL      PRIMARY KEY,
    order_id      VARCHAR(20) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id  VARCHAR(20),
    item_name     VARCHAR(100) NOT NULL,
    item_price    INTEGER      NOT NULL,
    item_emoji    VARCHAR(10)  DEFAULT '',
    item_category VARCHAR(20)  DEFAULT '',
    quantity      INTEGER      NOT NULL DEFAULT 1,
    note          TEXT         DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS staff (
    id         VARCHAR(20) PRIMARY KEY,
    name       VARCHAR(100) NOT NULL UNIQUE,
    pin_hash   VARCHAR(100) NOT NULL,
    role       VARCHAR(10)  NOT NULL DEFAULT 'cashier',
    active     BOOLEAN      DEFAULT TRUE,
    created_at TIMESTAMPTZ  DEFAULT NOW()
  );
`

// Brings a database created by an earlier version up to the current shape.
// Every statement is safe to run on every startup, and safe to run against a
// brand-new database that CREATE_TABLES just built.
const MIGRATE = `
  -- Added in 1.0: the subtotal the server calculated, kept so a receipt can be
  -- reprinted without re-deriving it from the line items.
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal INTEGER NOT NULL DEFAULT 0;
  UPDATE orders
     SET subtotal = GREATEST(0, total - COALESCE(tax,0) + COALESCE(discount,0) + COALESCE(member_discount,0))
   WHERE subtotal = 0 AND total <> 0;

  -- Columns that have always had a default but allowed an explicit NULL.
  UPDATE orders SET status     = 'pending' WHERE status IS NULL;
  UPDATE orders SET created_at = NOW()     WHERE created_at IS NULL;
  UPDATE orders SET discount = 0 WHERE discount IS NULL;
  UPDATE orders SET member_discount = 0 WHERE member_discount IS NULL;
  UPDATE orders SET tax = 0 WHERE tax IS NULL;
  UPDATE members SET total_spent  = 0 WHERE total_spent  IS NULL;
  UPDATE members SET total_orders = 0 WHERE total_orders IS NULL;
  UPDATE menu_items SET available = TRUE WHERE available IS NULL;
  UPDATE staff SET active = TRUE WHERE active IS NULL;

  ALTER TABLE orders     ALTER COLUMN status          SET NOT NULL;
  ALTER TABLE orders     ALTER COLUMN created_at      SET NOT NULL;
  ALTER TABLE orders     ALTER COLUMN discount        SET NOT NULL;
  ALTER TABLE orders     ALTER COLUMN member_discount SET NOT NULL;
  ALTER TABLE orders     ALTER COLUMN tax             SET NOT NULL;
  ALTER TABLE members    ALTER COLUMN total_spent     SET NOT NULL;
  ALTER TABLE members    ALTER COLUMN total_orders    SET NOT NULL;
  ALTER TABLE menu_items ALTER COLUMN available       SET NOT NULL;
  ALTER TABLE staff      ALTER COLUMN active          SET NOT NULL;

  -- Covers the ORDER BY on the orders board, the Summary page date filters,
  -- and every foreign-key join. Without these each read is a full table scan.
  CREATE INDEX IF NOT EXISTS idx_orders_created_at  ON orders (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_status      ON orders (status);
  CREATE INDEX IF NOT EXISTS idx_orders_member_id   ON orders (member_id);
  CREATE INDEX IF NOT EXISTS idx_order_items_order  ON order_items (order_id);
  CREATE INDEX IF NOT EXISTS idx_menu_items_category ON menu_items (category);
`

// CHECK constraints need an existence test — Postgres has no
// ADD CONSTRAINT IF NOT EXISTS. A constraint that cannot be added because
// legacy rows violate it logs a warning rather than blocking startup, so an
// upgrade never leaves a cafe unable to open.
const CONSTRAINTS = [
  ['orders', 'orders_status_check', `status IN (${sqlList(ORDER_STATUSES)})`],
  ['orders', 'orders_payment_method_check', `payment_method IS NULL OR payment_method IN (${sqlList(PAYMENT_METHODS)})`],
  ['orders', 'orders_amounts_check', 'subtotal >= 0 AND total >= 0 AND discount >= 0 AND member_discount >= 0 AND tax >= 0'],
  ['order_items', 'order_items_quantity_check', 'quantity >= 1'],
  ['order_items', 'order_items_price_check', 'item_price >= 0'],
  ['menu_items', 'menu_items_price_check', 'price >= 0'],
  ['menu_items', 'menu_items_category_check', `category IN (${sqlList(CATEGORIES)})`],
  ['members', 'members_totals_check', 'total_spent >= 0 AND total_orders >= 0'],
  ['staff', 'staff_role_check', `role IN (${sqlList(ROLES)})`],
]

function constraintSql([table, name, expression]) {
  return `
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = '${name}' AND conrelid = '${table}'::regclass
      ) THEN
        BEGIN
          ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${expression});
        EXCEPTION WHEN others THEN
          RAISE WARNING 'Skipped constraint ${name}: %', SQLERRM;
        END;
      END IF;
    END $$;
  `
}

async function initDB() {
  const client = await pool.connect()
  try {
    await client.query(CREATE_TABLES)
    await client.query(MIGRATE)
    for (const constraint of CONSTRAINTS) {
      await client.query(constraintSql(constraint))
    }

    const { rows } = await client.query('SELECT COUNT(*) FROM menu_items')
    if (parseInt(rows[0].count) === 0) {
      for (const item of SEED_MENU) {
        await client.query(
          'INSERT INTO menu_items (id,name,category,price,description,emoji,available) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [item.id, item.name, item.category, item.price, item.description, item.emoji, item.available]
        )
      }
      console.log('✓ Menu seeded with', SEED_MENU.length, 'items')
    }

    const { rows: staffRows } = await client.query('SELECT COUNT(*) FROM staff')
    if (parseInt(staffRows[0].count) === 0) {
      const pin = process.env.SEED_MANAGER_PIN || '1234'
      const pinHash = await bcrypt.hash(pin, 10)
      await client.query(
        'INSERT INTO staff (id, name, pin_hash, role) VALUES ($1, $2, $3, $4)',
        [genId(), 'Manager', pinHash, 'manager']
      )
      console.log(`✓ Default Manager account seeded (PIN: ${pin}) — change it from Settings now`)
    }
  } finally {
    client.release()
  }
}

module.exports = {
  pool, genId, initDB,
  mapMenuItem, mapMember, mapOrder, mapOrderItem, groupItemsByOrder,
}
