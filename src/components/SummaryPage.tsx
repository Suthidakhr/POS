import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../api'
import { SalesSummary, SummaryPeriod } from '../types'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { colors } from '../theme'

interface Props {
  /**
   * Increments on every change to the order list. The report re-aggregates
   * when it moves, so a manager watching this screen sees sales land without
   * the page having to hold the order history itself.
   */
  ordersVersion: number
}

/** Delay before re-aggregating, so a rush of orders is one request, not five. */
const REFRESH_DEBOUNCE_MS = 800

const PERIOD_LABEL: Record<SummaryPeriod, string> = {
  today: 'Today',
  week: '7 Days',
  all: 'All Time',
}

export default function SummaryPage({ ordersVersion }: Props) {
  const { isMobile, isTablet } = useBreakpoint()
  const [period, setPeriod] = useState<SummaryPeriod>('today')
  const [summary, setSummary] = useState<SalesSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (p: SummaryPeriod) => {
    setError(null)
    try {
      setSummary(await api.fetchSummary(p))
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load the sales summary')
    } finally {
      setLoading(false)
    }
  }, [])

  // Switching period should feel immediate; an order arriving should not cause
  // a visible reload, so only the first fetch for a period shows the spinner.
  useEffect(() => {
    setLoading(true)
    load(period)
  }, [period, load])

  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    const timer = setTimeout(() => load(period), REFRESH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [ordersVersion, period, load])

  const hours = summary?.revenueByHour ?? []
  const maxHourly = Math.max(...hours.map(h => h.revenue), 1)
  const revenue = summary?.revenue ?? 0
  const payByMethod = new Map((summary?.paymentBreakdown ?? []).map(p => [p.method, p.revenue]))
  const catTotal = (summary?.revenueByCategory ?? []).reduce((s, c) => s + c.revenue, 0)

  const catColors: Record<string, string> = {
    coffee: colors.primary, tea: colors.accent, smoothie: colors.highlight, food: colors.cta, bakery: colors.beige
  }

  const pad = isMobile ? '16px' : '20px 28px'
  const kpiCols = isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)'
  const statCols = isMobile ? '1fr' : isTablet ? 'repeat(3, 1fr)' : 'repeat(3, 1fr)'
  const chartsCols = isMobile ? '1fr' : '2fr 1fr'
  const itemsCols = isMobile ? '1fr' : '1fr 1fr'

  return (
    <div style={{ height: '100%', overflowY: 'auto', background: colors.surface, padding: pad }}>
      {/* Header */}
      <div style={{
        display: 'flex', flexDirection: isMobile ? 'column' : 'row',
        justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center',
        marginBottom: 20, gap: isMobile ? 10 : 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <h1 style={{ fontSize: isMobile ? 18 : 22, fontWeight: 700, color: colors.primary }}>Sales Summary</h1>
          {loading && (
            <span style={{ fontSize: 11, color: colors.beige }}>
              {summary ? 'updating…' : 'loading…'}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['today', 'week', 'all'] as SummaryPeriod[]).map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              style={{
                padding: isMobile ? '6px 12px' : '7px 16px', borderRadius: 8,
                background: period === p ? colors.primary : colors.white,
                color: period === p ? colors.white : colors.primary,
                border: `1.5px solid ${period === p ? colors.primary : colors.beige}`,
                fontSize: 13, fontWeight: 600, textTransform: 'capitalize',
              }}
            >
              {PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: kpiCols, gap: 14, marginBottom: 16 }}>
        <KpiCard label="Revenue" value={`฿${revenue.toLocaleString()}`} icon="💰" color={colors.cta} />
        <KpiCard label="Orders" value={`${summary?.ordersCompleted ?? 0}`} icon="✅" color={colors.primary} />
        <KpiCard label="Avg. Order" value={`฿${summary?.avgOrderValue ?? 0}`} icon="📈" color={colors.accent} />
        <KpiCard label="Items Sold" value={`${summary?.itemsSold ?? 0}`} icon="🛍️" color={colors.beige} />
      </div>

      {error && (
        <div style={{
          background: colors.dangerBg, border: `1px solid ${colors.dangerBorder}`,
          borderRadius: 10, padding: '12px 16px', marginBottom: 16,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <span style={{ fontSize: 13, color: colors.dangerStrong }}>
            {error}
            {summary && ' — showing the last figures loaded.'}
          </span>
          <button
            onClick={() => load(period)}
            style={{
              padding: '6px 14px', borderRadius: 8, background: colors.white,
              color: colors.dangerStrong, border: `1px solid ${colors.dangerBorder}`,
              fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Status Row */}
      <div style={{ display: 'grid', gridTemplateColumns: statCols, gap: 14, marginBottom: 16 }}>
        <StatBox label="Active Orders" value={summary?.activeOrders ?? 0} color={colors.warningBg} textColor={colors.ctaDark} />
        <StatBox label="Cancelled" value={summary?.cancelledOrders ?? 0} color={colors.dangerBgSoft} textColor={colors.dangerAlt} />
        <StatBox label="Tax Collected" value={`฿${summary?.taxCollected ?? 0}`} color={colors.surface} textColor={colors.primary} />
      </div>

      {/* Charts Row */}
      <div style={{ display: 'grid', gridTemplateColumns: chartsCols, gap: 14, marginBottom: 16 }}>
        <div style={{ background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`, padding: '18px 20px' }}>
          <div style={{ fontWeight: 700, color: colors.primary, marginBottom: 14, fontSize: 14 }}>Revenue by Hour</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: isMobile ? 3 : 6, height: 100 }}>
            {hours.map(({ hour, revenue: val }) => {
              const pct = val / maxHourly
              return (
                <div key={hour} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <div style={{
                    width: '100%', background: pct > 0 ? colors.accent : colors.border,
                    borderRadius: '4px 4px 0 0',
                    height: `${Math.max(pct * 80, pct > 0 ? 4 : 0)}px`,
                    transition: 'height 0.3s',
                  }} title={`฿${val}`} />
                  <div style={{ fontSize: 8, color: colors.beige }}>{hour}</div>
                </div>
              )
            })}
          </div>
          <div style={{ fontSize: 11, color: colors.beige, marginTop: 6, textAlign: 'center' }}>
            Hour of day (7–20) · {summary?.timezone ?? ''}
          </div>
        </div>

        <div style={{ background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`, padding: '18px 20px' }}>
          <div style={{ fontWeight: 700, color: colors.primary, marginBottom: 14, fontSize: 14 }}>Payment Methods</div>
          {payByMethod.size === 0 && <div style={{ color: colors.beige, fontSize: 13 }}>No data yet</div>}
          {(['cash', 'card', 'qr'] as const).map(m => {
            const val = payByMethod.get(m) || 0
            const pct = revenue > 0 ? (val / revenue) * 100 : 0
            const icons: Record<string, string> = { cash: '💵', card: '💳', qr: '📱' }
            return (
              <div key={m} style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
                  <span>{icons[m]} {m.toUpperCase()}</span>
                  <span style={{ fontWeight: 600 }}>฿{val} ({Math.round(pct)}%)</span>
                </div>
                <div style={{ background: colors.border, borderRadius: 4, height: 6, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, background: colors.cta, height: '100%', borderRadius: 4 }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Top Items + Category Revenue */}
      <div style={{ display: 'grid', gridTemplateColumns: itemsCols, gap: 14, marginBottom: 16 }}>
        <div style={{ background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`, padding: '18px 20px' }}>
          <div style={{ fontWeight: 700, color: colors.primary, marginBottom: 14, fontSize: 14 }}>Top Selling Items</div>
          {(summary?.topItems.length ?? 0) === 0 && <div style={{ color: colors.beige, fontSize: 13 }}>No sales yet</div>}
          {(summary?.topItems ?? []).map((item, i, all) => (
            <div key={item.name} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0',
              borderBottom: i < all.length - 1 ? `1px solid ${colors.surfaceMuted}` : 'none',
            }}>
              <span style={{
                width: 22, height: 22, background: i < 3 ? colors.highlight : colors.border,
                borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 10, fontWeight: 800, color: colors.primary,
              }}>{i + 1}</span>
              <span style={{ fontSize: 18 }}>{item.emoji}</span>
              <span style={{ flex: 1, fontSize: 13, fontWeight: 500, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
              <span style={{ fontSize: 12, color: colors.beige, flexShrink: 0 }}>{item.quantity}×</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: colors.cta, flexShrink: 0 }}>฿{item.revenue}</span>
            </div>
          ))}
        </div>

        <div style={{ background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`, padding: '18px 20px' }}>
          <div style={{ fontWeight: 700, color: colors.primary, marginBottom: 14, fontSize: 14 }}>Revenue by Category</div>
          {catTotal === 0 && <div style={{ color: colors.beige, fontSize: 13 }}>No sales yet</div>}
          {(summary?.revenueByCategory ?? []).map(({ category: cat, revenue: val }) => {
            const pct = catTotal > 0 ? (val / catTotal) * 100 : 0
            const catEmojis: Record<string, string> = { coffee: '☕', tea: '🍵', smoothie: '🥤', food: '🍽️', bakery: '🥐' }
            return (
              <div key={cat} style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
                  <span>{catEmojis[cat] || '✨'} {cat.charAt(0).toUpperCase() + cat.slice(1)}</span>
                  <span style={{ fontWeight: 600 }}>฿{val} ({Math.round(pct)}%)</span>
                </div>
                <div style={{ background: colors.border, borderRadius: 4, height: 7, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, background: catColors[cat] || colors.accent, height: '100%', borderRadius: 4 }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Recent Completed Orders */}
      <div style={{ background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`, padding: '18px 20px', marginBottom: 20 }}>
        <div style={{ fontWeight: 700, color: colors.primary, marginBottom: 14, fontSize: 14 }}>Recent Completed Orders</div>
        {(summary?.recentCompleted.length ?? 0) === 0 && <div style={{ color: colors.beige, fontSize: 13 }}>No completed orders yet</div>}
        <div style={{ display: 'grid', gap: 8, overflowX: 'auto' }}>
          {(summary?.recentCompleted ?? []).map(o => (
            <div key={o.id} style={{
              display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 12,
              padding: '8px 0', borderBottom: `1px solid ${colors.surfaceMuted}`, fontSize: 13,
            }}>
              <span style={{
                background: colors.highlight, color: colors.primary, fontWeight: 800,
                borderRadius: 6, padding: '3px 8px', fontSize: 12, flexShrink: 0,
              }}>#{o.orderNumber}</span>
              <span style={{ flex: 1, color: colors.textMuted, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {o.customerName || '-'}
                {o.tableNumber && <span style={{ color: colors.beige }}> · T{o.tableNumber}</span>}
              </span>
              {!isMobile && (
                <span style={{ color: colors.beige, flexShrink: 0 }}>
                  {new Date(o.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              {!isMobile && <span style={{ color: colors.textFaint, flexShrink: 0 }}>{o.paymentMethod?.toUpperCase()}</span>}
              <span style={{ fontWeight: 700, color: colors.cta, flexShrink: 0 }}>฿{o.total}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function KpiCard({ label, value, icon, color }: { label: string; value: string; icon: string; color: string }) {
  return (
    <div style={{
      background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`,
      padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 22 }}>{icon}</span>
        <div style={{ width: 8, height: 8, borderRadius: 4, background: color }} />
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color, letterSpacing: -0.5 }}>{value}</div>
      <div style={{ fontSize: 11, color: colors.beige, fontWeight: 500 }}>{label}</div>
    </div>
  )
}

function StatBox({ label, value, color, textColor }: { label: string; value: string | number; color: string; textColor: string }) {
  return (
    <div style={{
      background: color, borderRadius: 12, padding: '14px 18px',
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    }}>
      <span style={{ fontSize: 13, color: textColor, fontWeight: 500 }}>{label}</span>
      <span style={{ fontSize: 20, fontWeight: 800, color: textColor }}>{value}</span>
    </div>
  )
}
