import { Page, Order, Member, AuthUser, Role } from '../types'
import { useBreakpoint } from '../hooks/useBreakpoint'
import type { ConnectionState } from '../hooks/useServerEvents'
import { colors } from '../theme'

function SheshaLogo() {
  return (
    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="36" cy="36" r="34" fill="rgba(255,255,255,0.12)" />
      <circle cx="36" cy="36" r="34" stroke="rgba(255,255,255,0.25)" strokeWidth="1.5" />
      <path d="M22 30h28l-3 18H25L22 30z" fill={colors.highlight} />
      <rect x="20" y="27" width="32" height="5" rx="2.5" fill={colors.cta} />
      <path d="M50 33 Q60 33 60 40 Q60 47 50 47" stroke={colors.cta} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M29 24 Q27 20 29 16 Q31 12 29 8" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M36 23 Q34 19 36 15 Q38 11 36 7" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M43 24 Q41 20 43 16 Q45 12 43 8" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M29 39 Q33 35 38 38 Q33 41 29 39z" fill={colors.primary} opacity="0.6" />
    </svg>
  )
}

const ALL_NAV: { id: Page; label: string; icon: string; roles: Role[] }[] = [
  { id: 'order',    label: 'New Order',     icon: '🛒', roles: ['cashier', 'manager'] },
  { id: 'manage',   label: 'Manage Orders', icon: '📋', roles: ['cashier', 'manager'] },
  { id: 'menu',     label: 'Menu',          icon: '🍽️', roles: ['manager'] },
  { id: 'members',  label: 'Members',       icon: '👤', roles: ['manager'] },
  { id: 'summary',  label: 'Summary',       icon: '📊', roles: ['manager'] },
  { id: 'settings', label: 'Settings',      icon: '⚙️', roles: ['manager'] },
]

const CONNECTION_LABEL: Record<ConnectionState, { text: string; colour: string }> = {
  live: { text: 'Live — orders arrive automatically', colour: colors.live },
  connecting: { text: 'Reconnecting…', colour: colors.highlight },
  offline: { text: 'Offline — refresh to see new orders', colour: colors.danger },
}

/**
 * Whether this device is still receiving pushed order updates. Worth showing
 * because a silently dropped connection looks exactly like a quiet shift.
 */
function LiveDot({ connection, size = 7 }: { connection: ConnectionState; size?: number }) {
  const { text, colour } = CONNECTION_LABEL[connection]
  return (
    <span
      title={text}
      aria-label={text}
      style={{
        width: size, height: size, borderRadius: '50%', background: colour,
        flexShrink: 0, display: 'inline-block',
        boxShadow: connection === 'live' ? `0 0 0 2px ${colour}33` : 'none',
      }}
    />
  )
}

interface Props {
  page: Page
  onNavigate: (p: Page) => void
  orders: Order[]
  members: Member[]
  user: AuthUser
  onLogout: () => void
  /** Live-feed status, surfaced as a dot next to the signed-in user. */
  connection: ConnectionState
}

export default function Sidebar({ page, onNavigate, orders, members, user, onLogout, connection }: Props) {
  const { isMobile, isTablet } = useBreakpoint()
  const pending = orders.filter(o => o.status === 'pending').length
  const preparing = orders.filter(o => o.status === 'preparing').length
  const activeCount = pending + preparing

  const navItems = ALL_NAV.filter(item => item.roles.includes(user.role))

  // ── Mobile: fixed top bar + fixed bottom nav ──────────────────────────────
  if (isMobile) {
    return (
      <>
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, height: 48, zIndex: 200,
          background: colors.primary, display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', padding: '0 16px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        }}>
          <div style={{ color: colors.white, fontWeight: 800, fontSize: 16, letterSpacing: 0.5 }}>
            ☕ Shesha Cafe
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: colors.white, fontSize: 12, fontWeight: 600, lineHeight: 1 }}>{user.name}</div>
              <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                <LiveDot connection={connection} size={6} />{user.role}
              </div>
            </div>
            <button
              onClick={onLogout}
              style={{
                background: 'rgba(255,255,255,0.15)', color: colors.white,
                borderRadius: 8, padding: '5px 10px', fontSize: 11, fontWeight: 600,
              }}
            >
              Sign Out
            </button>
          </div>
        </div>

        <div style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, height: 60, zIndex: 200,
          background: colors.primary, display: 'flex', alignItems: 'stretch',
          boxShadow: '0 -2px 8px rgba(0,0,0,0.12)',
        }}>
          {navItems.map(item => {
            const active = page === item.id
            const badge = item.id === 'manage' && activeCount > 0 ? activeCount : null
            const shortLabel = item.label.length > 7 ? item.label.slice(0, 6) + '…' : item.label
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                style={{
                  flex: 1, display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center', gap: 2,
                  background: active ? 'rgba(255,255,255,0.18)' : 'transparent',
                  color: active ? colors.white : 'rgba(255,255,255,0.7)',
                  borderTop: active ? `2px solid ${colors.highlight}` : '2px solid transparent',
                  position: 'relative',
                }}
              >
                <span style={{ fontSize: 18 }}>{item.icon}</span>
                <span style={{ fontSize: 9, fontWeight: active ? 700 : 400 }}>{shortLabel}</span>
                {badge !== null && (
                  <span style={{
                    position: 'absolute', top: 6, right: '50%', marginRight: -18,
                    background: colors.cta, color: colors.white, fontSize: 9, fontWeight: 700,
                    borderRadius: 8, padding: '1px 5px', minWidth: 16, textAlign: 'center',
                  }}>
                    {badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </>
    )
  }

  // ── Tablet: 64px icon-only sidebar ────────────────────────────────────────
  if (isTablet) {
    return (
      <aside style={{
        width: 64, background: colors.primary, display: 'flex',
        flexDirection: 'column', padding: 0, flexShrink: 0,
      }}>
        <div style={{
          padding: '18px 0', borderBottom: '1px solid rgba(255,255,255,0.15)',
          display: 'flex', justifyContent: 'center',
        }}>
          <span style={{ fontSize: 26 }}>☕</span>
        </div>

        <nav style={{ flex: 1, padding: '6px 0' }}>
          {navItems.map(item => {
            const active = page === item.id
            const badge =
              item.id === 'manage' && activeCount > 0 ? activeCount :
              item.id === 'members' && members.length > 0 ? members.length :
              null
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                title={item.label}
                style={{
                  width: '100%', display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center',
                  padding: '11px 0',
                  background: active ? 'rgba(255,255,255,0.18)' : 'transparent',
                  color: active ? colors.white : 'rgba(255,255,255,0.75)',
                  borderLeft: active ? `3px solid ${colors.highlight}` : '3px solid transparent',
                  position: 'relative',
                }}
              >
                <span style={{ fontSize: 20 }}>{item.icon}</span>
                {badge !== null && (
                  <span style={{
                    position: 'absolute', top: 7, right: 8,
                    background: colors.cta, color: colors.white, fontSize: 9, fontWeight: 700,
                    borderRadius: 8, padding: '1px 5px', minWidth: 16, textAlign: 'center',
                  }}>
                    {badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div style={{
          padding: '10px 0 14px', borderTop: '1px solid rgba(255,255,255,0.15)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
        }}>
          <div
            title={`${user.name} (${user.role}) — ${CONNECTION_LABEL[connection].text}`}
            style={{
              width: 34, height: 34, borderRadius: '50%',
              background: 'rgba(255,255,255,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 700, fontSize: 14, color: colors.white,
              position: 'relative',
            }}
          >
            {user.name[0].toUpperCase()}
            <span style={{ position: 'absolute', bottom: -1, right: -1 }}>
              <LiveDot connection={connection} size={9} />
            </span>
          </div>
          <button
            onClick={onLogout}
            title="Sign Out"
            style={{
              background: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.75)',
              borderRadius: 6, padding: '5px 8px', fontSize: 13,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            →
          </button>
        </div>
      </aside>
    )
  }

  // ── Desktop: full 220px sidebar ───────────────────────────────────────────
  return (
    <aside style={{
      width: 220, background: colors.primary,
      display: 'flex', flexDirection: 'column',
      padding: '0', flexShrink: 0,
    }}>
      <div style={{
        padding: '24px 24px 20px',
        borderBottom: '1px solid rgba(255,255,255,0.15)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
      }}>
        <SheshaLogo />
        <div style={{ textAlign: 'center' }}>
          <div style={{ color: colors.white, fontWeight: 800, fontSize: 20, letterSpacing: 1.5, textTransform: 'uppercase' }}>Shesha</div>
          <div style={{ color: colors.highlight, fontSize: 11, marginTop: 1, letterSpacing: 2, textTransform: 'uppercase' }}>Cafe POS</div>
        </div>
      </div>

      <nav style={{ flex: 1, padding: '12px 0' }}>
        {navItems.map(item => {
          const active = page === item.id
          const badge =
            item.id === 'manage' && activeCount > 0 ? activeCount :
            item.id === 'members' && members.length > 0 ? members.length :
            null
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                padding: '13px 24px',
                background: active ? 'rgba(255,255,255,0.18)' : 'transparent',
                color: active ? colors.white : 'rgba(255,255,255,0.75)',
                fontSize: 14, fontWeight: active ? 600 : 400,
                borderLeft: active ? `3px solid ${colors.highlight}` : '3px solid transparent',
                textAlign: 'left', transition: 'all 0.15s', position: 'relative',
              }}
            >
              <span style={{ fontSize: 18 }}>{item.icon}</span>
              <span style={{ flex: 1 }}>{item.label}</span>
              {badge !== null && (
                <span style={{
                  background: colors.cta, color: colors.white, fontSize: 11, fontWeight: 700,
                  borderRadius: 10, padding: '1px 7px', minWidth: 20, textAlign: 'center',
                }}>
                  {badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div style={{ padding: '14px 20px', borderTop: '1px solid rgba(255,255,255,0.15)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 700, fontSize: 13, color: colors.white, flexShrink: 0,
          }}>
            {user.name[0].toUpperCase()}
          </div>
          <div style={{ overflow: 'hidden' }}>
            <div style={{ color: colors.white, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user.name}
            </div>
            <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 5 }}>
              <LiveDot connection={connection} />{user.role}
            </div>
          </div>
        </div>
        <button
          onClick={onLogout}
          style={{
            width: '100%', padding: '8px', borderRadius: 8,
            background: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.75)',
            fontSize: 12, fontWeight: 600, display: 'flex',
            alignItems: 'center', justifyContent: 'center', gap: 6,
          }}
        >
          <span>→</span> Sign Out
        </button>
      </div>
    </aside>
  )
}
