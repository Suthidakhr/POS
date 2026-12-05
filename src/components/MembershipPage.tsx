import { useState } from 'react'
import { Member } from '../types'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { colors } from '../theme'

interface Props {
  members: Member[]
  onAddMember: (m: Omit<Member, 'id' | 'joinedAt' | 'totalSpent' | 'totalOrders'>) => Promise<Member>
  onDeleteMember: (id: string) => Promise<void>
}

function formatDate(d: Date) {
  return new Date(d).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: 'numeric' })
}

const emptyForm = { name: '', phone: '', email: '' }

export default function MembershipPage({ members, onAddMember, onDeleteMember }: Props) {
  const { isMobile } = useBreakpoint()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState<Partial<typeof emptyForm>>({})
  const [search, setSearch] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [successName, setSuccessName] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const filtered = members.filter(m =>
    m.name.toLowerCase().includes(search.toLowerCase()) || m.phone.includes(search)
  )

  const validate = () => {
    const e: Partial<typeof emptyForm> = {}
    if (!form.name.trim()) e.name = 'Name is required'
    if (!form.phone.trim()) e.phone = 'Phone is required'
    else if (members.some(m => m.phone === form.phone.trim())) e.phone = 'Phone already registered'
    return e
  }

  const handleSubmit = async () => {
    const e = validate()
    if (Object.keys(e).length > 0) { setErrors(e); return }
    setSubmitting(true)
    setSubmitError(null)
    try {
      const newMember = await onAddMember({ name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() || undefined })
      setSuccessName(newMember.name)
      setForm(emptyForm)
      setErrors({})
      setShowForm(false)
      setTimeout(() => setSuccessName(null), 3000)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setSubmitting(false)
    }
  }

  const hPad = isMobile ? '16px' : '20px 28px 16px'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: colors.surface }}>
      {/* Header */}
      <div style={{ padding: hPad, background: colors.white, borderBottom: `1px solid ${colors.border}` }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
          marginBottom: 12, gap: 10,
        }}>
          <div>
            <h1 style={{ fontSize: isMobile ? 18 : 22, fontWeight: 700, color: colors.primary }}>Membership</h1>
            <p style={{ fontSize: 12, color: colors.beige, marginTop: 2 }}>Members enjoy 10% discount on every order</p>
          </div>
          <button
            onClick={() => { setShowForm(true); setErrors({}) }}
            style={{
              background: colors.cta, color: colors.white,
              padding: isMobile ? '8px 14px' : '10px 20px',
              borderRadius: 10, fontSize: 13, fontWeight: 700, flexShrink: 0,
            }}
          >
            + Register
          </button>
        </div>

        {/* Stats row */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{
            background: colors.surface, borderRadius: 10, padding: '10px 14px',
            border: `1px solid ${colors.border}`, display: 'flex', gap: 8, alignItems: 'center',
          }}>
            <span style={{ fontSize: 20 }}>👤</span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16, color: colors.primary }}>{members.length}</div>
              <div style={{ fontSize: 10, color: colors.beige }}>Total Members</div>
            </div>
          </div>
          <div style={{
            background: colors.surface, borderRadius: 10, padding: '10px 14px',
            border: `1px solid ${colors.border}`, display: 'flex', gap: 8, alignItems: 'center',
          }}>
            <span style={{ fontSize: 20 }}>💰</span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16, color: colors.cta }}>
                ฿{members.reduce((s, m) => s + m.totalSpent, 0).toLocaleString()}
              </div>
              <div style={{ fontSize: 10, color: colors.beige }}>Member Spend</div>
            </div>
          </div>
          <div style={{
            background: colors.warningBg, borderRadius: 10, padding: '10px 14px',
            border: `1px solid ${colors.highlight}`, display: 'flex', gap: 8, alignItems: 'center',
          }}>
            <span style={{ fontSize: 20 }}>🏷️</span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16, color: colors.ctaDark }}>10%</div>
              <div style={{ fontSize: 10, color: colors.ctaDark }}>Discount</div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 16 : '16px 28px' }}>
        {/* Register Form */}
        {showForm && (
          <div style={{
            background: colors.white, borderRadius: 14, border: `2px solid ${colors.highlight}`,
            padding: isMobile ? 16 : 24, marginBottom: 20,
            boxShadow: '0 4px 20px rgba(232,182,52,0.1)',
          }}>
            <div style={{ fontWeight: 700, color: colors.primary, fontSize: 15, marginBottom: 16 }}>
              Register New Member
            </div>
            <div style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr',
              gap: 12, marginBottom: 14,
            }}>
              <div>
                <label style={labelStyle}>Full Name *</label>
                <input
                  value={form.name}
                  onChange={e => { setForm({ ...form, name: e.target.value }); setErrors({ ...errors, name: undefined }) }}
                  placeholder="e.g. Suthida K."
                  style={{ ...formInput, borderColor: errors.name ? colors.danger : colors.borderStrong }}
                />
                {errors.name && <div style={errorStyle}>{errors.name}</div>}
              </div>
              <div>
                <label style={labelStyle}>Phone Number *</label>
                <input
                  value={form.phone}
                  onChange={e => { setForm({ ...form, phone: e.target.value }); setErrors({ ...errors, phone: undefined }) }}
                  placeholder="e.g. 0812345678"
                  style={{ ...formInput, borderColor: errors.phone ? colors.danger : colors.borderStrong }}
                />
                {errors.phone && <div style={errorStyle}>{errors.phone}</div>}
              </div>
              <div>
                <label style={labelStyle}>Email (optional)</label>
                <input
                  value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                  placeholder="e.g. user@email.com"
                  style={formInput}
                />
              </div>
            </div>

            <div style={{
              background: colors.successBgSoft, border: `1px solid ${colors.accent}`, borderRadius: 8,
              padding: '10px 14px', marginBottom: 14, fontSize: 13, color: colors.primary,
            }}>
              🎁 This member will receive <strong>10% discount</strong> on every order automatically.
            </div>

            {submitError && (
              <div style={{
                fontSize: 12, color: colors.danger, background: colors.dangerBg,
                border: `1px solid ${colors.dangerBorder}`, borderRadius: 8, padding: '8px 12px', marginBottom: 12,
              }}>{submitError}</div>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                style={{
                  padding: '10px 24px', borderRadius: 10,
                  background: submitting ? colors.textPlaceholder : colors.primary,
                  color: colors.white, fontWeight: 700, fontSize: 14,
                }}
              >{submitting ? 'Registering…' : 'Register'}</button>
              <button
                onClick={() => { setShowForm(false); setForm(emptyForm); setErrors({}); setSubmitError(null) }}
                disabled={submitting}
                style={{ padding: '10px 20px', borderRadius: 10, background: colors.border, color: colors.textFaint, fontSize: 14 }}
              >Cancel</button>
            </div>
          </div>
        )}

        {/* Search */}
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by name or phone..."
          style={{
            width: '100%', padding: '10px 16px', borderRadius: 10,
            border: `1.5px solid ${colors.beige}`, fontSize: 14, outline: 'none',
            background: colors.white, marginBottom: 14, boxSizing: 'border-box',
          }}
        />

        {/* Member List */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', color: colors.beige, padding: '60px 0' }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>👤</div>
            <div style={{ fontSize: 15 }}>
              {members.length === 0 ? 'No members yet — register the first one!' : 'No members match your search'}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {filtered.map(member => (
              <MemberCard
                key={member.id}
                member={member}
                confirmDelete={confirmDelete}
                onDelete={() => setConfirmDelete(member.id)}
                onConfirmDelete={async () => { await onDeleteMember(member.id); setConfirmDelete(null) }}
                onCancelDelete={() => setConfirmDelete(null)}
              />
            ))}
          </div>
        )}
      </div>

      {successName && (
        <div style={{
          position: 'fixed', bottom: 80, left: '50%', transform: 'translateX(-50%)',
          background: colors.primary, color: colors.white, padding: '14px 28px',
          borderRadius: 12, fontSize: 15, fontWeight: 600, zIndex: 1000,
          boxShadow: '0 4px 20px rgba(0,0,0,0.2)', whiteSpace: 'nowrap',
        }}>
          ✓ {successName} registered as member!
        </div>
      )}
    </div>
  )
}

function MemberCard({ member, confirmDelete, onDelete, onConfirmDelete, onCancelDelete }: {
  member: Member
  confirmDelete: string | null
  onDelete: () => void
  onConfirmDelete: () => void
  onCancelDelete: () => void
}) {
  return (
    <div style={{
      background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`,
      padding: '18px 20px', boxShadow: '0 1px 6px rgba(0,0,0,0.04)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
          <div style={{
            width: 42, height: 42, borderRadius: 12, background: colors.highlight,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 800, fontSize: 18, color: colors.primary, flexShrink: 0,
          }}>
            {member.name.charAt(0).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: colors.textStrong, wordBreak: 'break-word' }}>{member.name}</div>
            <div style={{ fontSize: 12, color: colors.beige }}>{member.phone}</div>
            {member.email && <div style={{ fontSize: 12, color: colors.beige, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.email}</div>}
          </div>
        </div>
        <span style={{
          background: colors.successBgSoft, color: colors.success, borderRadius: 8,
          padding: '3px 10px', fontSize: 11, fontWeight: 700, flexShrink: 0,
        }}>
          10% OFF
        </span>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1, background: colors.surface, borderRadius: 8, padding: '8px 12px', textAlign: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: colors.primary }}>{member.totalOrders}</div>
          <div style={{ fontSize: 11, color: colors.beige }}>Orders</div>
        </div>
        <div style={{ flex: 1, background: colors.surface, borderRadius: 8, padding: '8px 12px', textAlign: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: colors.cta }}>฿{member.totalSpent.toLocaleString()}</div>
          <div style={{ fontSize: 11, color: colors.beige }}>Total Spent</div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 11, color: colors.beige }}>Since {formatDate(member.joinedAt)}</div>
        {confirmDelete === member.id ? (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: colors.textFaint }}>Remove?</span>
            <button onClick={onConfirmDelete} style={{ padding: '4px 10px', borderRadius: 6, background: colors.danger, color: colors.white, fontSize: 12, fontWeight: 700 }}>Yes</button>
            <button onClick={onCancelDelete} style={{ padding: '4px 10px', borderRadius: 6, background: colors.border, color: colors.textFaint, fontSize: 12 }}>No</button>
          </div>
        ) : (
          <button onClick={onDelete} style={{ fontSize: 12, color: colors.beige, background: 'none', textDecoration: 'underline' }}>Remove</button>
        )}
      </div>
    </div>
  )
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 12, fontWeight: 600, color: colors.textFaint, marginBottom: 5,
}
const formInput: React.CSSProperties = {
  width: '100%', padding: '9px 12px', borderRadius: 8,
  border: `1.5px solid ${colors.borderStrong}`, fontSize: 13, outline: 'none', background: colors.surfaceAlt,
  boxSizing: 'border-box',
}
const errorStyle: React.CSSProperties = {
  fontSize: 11, color: colors.danger, marginTop: 4,
}
