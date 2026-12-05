import { useState } from 'react'
import { MenuItem, Category } from '../types'
import { categories } from '../data/menu'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { colors } from '../theme'

interface Props {
  menuItems: MenuItem[]
  onUpdateItem: (item: MenuItem) => Promise<void>
  onAddItem: (item: Omit<MenuItem, 'id'>) => Promise<void>
  onDeleteItem: (id: string) => Promise<void>
}

const emptyItem = (): Omit<MenuItem, 'id'> => ({
  name: '', category: 'coffee', price: 0, description: '', emoji: '☕', available: true
})

export default function MenuManagePage({ menuItems, onUpdateItem, onAddItem, onDeleteItem }: Props) {
  const { isMobile } = useBreakpoint()
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null)
  const [addingNew, setAddingNew] = useState(false)
  const [newItem, setNewItem] = useState(emptyItem())
  const [search, setSearch] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const filtered = menuItems.filter(m => {
    const catMatch = selectedCategory === 'all' || m.category === selectedCategory
    const searchMatch = m.name.toLowerCase().includes(search.toLowerCase())
    return catMatch && searchMatch
  })

  const handleSaveEdit = async () => {
    if (!editingItem || busy) return
    setBusy(true)
    setFormError(null)
    try {
      await onUpdateItem(editingItem)
      setEditingItem(null)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const handleAddNew = async () => {
    if (!newItem.name.trim() || busy) return
    setBusy(true)
    setFormError(null)
    try {
      await onAddItem(newItem)
      setNewItem(emptyItem())
      setAddingNew(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Add failed')
    } finally {
      setBusy(false)
    }
  }

  const hPad = isMobile ? '14px 16px 0' : '20px 28px 0'
  const listPad = isMobile ? '12px 16px' : '16px 28px'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: colors.surface }}>
      {/* Header */}
      <div style={{ padding: hPad, background: colors.white, borderBottom: `1px solid ${colors.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h1 style={{ fontSize: isMobile ? 18 : 22, fontWeight: 700, color: colors.primary }}>Menu Management</h1>
          <button
            onClick={() => { setAddingNew(true); setEditingItem(null) }}
            style={{
              background: colors.cta, color: colors.white,
              padding: isMobile ? '8px 14px' : '9px 18px',
              borderRadius: 10, fontSize: 13, fontWeight: 700,
            }}
          >
            + Add Item
          </button>
        </div>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search menu..."
          style={{
            width: '100%', padding: '9px 14px', borderRadius: 10,
            border: `1.5px solid ${colors.beige}`, fontSize: 14, outline: 'none',
            background: colors.surfaceAlt, marginBottom: 12, boxSizing: 'border-box',
          }}
        />
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 12 }}>
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              style={{
                padding: '6px 14px', borderRadius: 20,
                background: selectedCategory === cat.id ? colors.primary : colors.white,
                color: selectedCategory === cat.id ? colors.white : colors.primary,
                border: `1.5px solid ${selectedCategory === cat.id ? colors.primary : colors.beige}`,
                fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap',
              }}
            >
              {cat.emoji} {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: listPad }}>
        {addingNew && (
          <ItemForm
            item={newItem as MenuItem}
            onChange={v => setNewItem(v as Omit<MenuItem, 'id'>)}
            onSave={handleAddNew}
            onCancel={() => { setAddingNew(false); setNewItem(emptyItem()); setFormError(null) }}
            isNew
            busy={busy}
            error={formError}
            isMobile={isMobile}
          />
        )}

        <div style={{ background: colors.white, borderRadius: 14, border: `1.5px solid ${colors.border}`, overflow: 'hidden' }}>
          {/* Table header — hidden on mobile */}
          {!isMobile && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: '36px 1fr 80px 72px 80px',
              padding: '10px 18px',
              background: colors.surface,
              fontSize: 11, color: colors.beige, fontWeight: 700, textTransform: 'uppercase', gap: 8,
            }}>
              <span></span>
              <span>Item</span>
              <span>Price</span>
              <span>Status</span>
              <span></span>
            </div>
          )}

          {filtered.map((item, i) => (
            <div key={item.id}>
              {editingItem?.id === item.id ? (
                <div style={{ padding: '12px 16px', background: colors.highlightSoft, borderTop: `1px solid ${colors.border}` }}>
                  <ItemForm
                    item={editingItem}
                    onChange={v => setEditingItem(v as MenuItem)}
                    onSave={handleSaveEdit}
                    onCancel={() => { setEditingItem(null); setFormError(null) }}
                    busy={busy}
                    error={formError}
                    isMobile={isMobile}
                  />
                </div>
              ) : isMobile ? (
                // Mobile card row
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '12px 16px',
                  borderTop: i === 0 ? 'none' : `1px solid ${colors.surfaceMuted}`,
                  opacity: item.available ? 1 : 0.5,
                }}>
                  <span style={{ fontSize: 22, flexShrink: 0 }}>{item.emoji}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</div>
                    <div style={{ fontSize: 11, color: colors.beige }}>{item.category} · <span style={{ fontWeight: 700, color: colors.cta }}>฿{item.price}</span></div>
                  </div>
                  <button
                    onClick={() => onUpdateItem({ ...item, available: !item.available })}
                    style={{
                      padding: '4px 8px', borderRadius: 8, fontSize: 11, fontWeight: 600,
                      background: item.available ? colors.successBg : colors.border,
                      color: item.available ? colors.success : colors.textPlaceholder,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.available ? '✓' : '✗'}
                  </button>
                  <button
                    onClick={() => { setEditingItem({ ...item }); setAddingNew(false); setFormError(null) }}
                    style={{ padding: '5px 10px', borderRadius: 7, background: colors.highlight, color: colors.ctaText, fontSize: 12, fontWeight: 600 }}
                  >Edit</button>
                  {confirmDelete === item.id ? (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button onClick={async () => { await onDeleteItem(item.id); setConfirmDelete(null) }}
                        style={{ padding: '5px 8px', borderRadius: 7, background: colors.danger, color: colors.white, fontSize: 11, fontWeight: 700 }}>✓</button>
                      <button onClick={() => setConfirmDelete(null)}
                        style={{ padding: '5px 8px', borderRadius: 7, background: colors.border, color: colors.textFaint, fontSize: 11 }}>✗</button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmDelete(item.id)}
                      style={{ padding: '5px 8px', borderRadius: 7, background: colors.surfaceMuted, color: colors.beige, fontSize: 13, border: `1px solid ${colors.borderMuted}` }}>🗑</button>
                  )}
                </div>
              ) : (
                // Desktop table row
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: '36px 1fr 80px 72px 80px',
                  padding: '11px 18px', alignItems: 'center', gap: 8,
                  borderTop: i === 0 ? 'none' : `1px solid ${colors.surfaceMuted}`,
                  opacity: item.available ? 1 : 0.5,
                }}>
                  <span style={{ fontSize: 20 }}>{item.emoji}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</div>
                    <div style={{ fontSize: 11, color: colors.beige, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.category} · {item.description}</div>
                  </div>
                  <span style={{ fontWeight: 700, color: colors.cta, fontSize: 14 }}>฿{item.price}</span>
                  <button
                    onClick={() => onUpdateItem({ ...item, available: !item.available })}
                    style={{
                      padding: '4px 8px', borderRadius: 8, fontSize: 11, fontWeight: 600,
                      background: item.available ? colors.successBg : colors.border,
                      color: item.available ? colors.success : colors.textPlaceholder,
                      border: 'none', whiteSpace: 'nowrap',
                    }}
                  >
                    {item.available ? '✓ On' : '✗ Off'}
                  </button>
                  <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                    <button
                      onClick={() => { setEditingItem({ ...item }); setAddingNew(false); setFormError(null) }}
                      style={{ padding: '5px 10px', borderRadius: 7, background: colors.highlight, color: colors.ctaText, fontSize: 12, fontWeight: 600 }}
                    >Edit</button>
                    {confirmDelete === item.id ? (
                      <>
                        <button onClick={async () => { await onDeleteItem(item.id); setConfirmDelete(null) }}
                          style={{ padding: '5px 8px', borderRadius: 7, background: colors.danger, color: colors.white, fontSize: 11, fontWeight: 700 }}>✓</button>
                        <button onClick={() => setConfirmDelete(null)}
                          style={{ padding: '5px 8px', borderRadius: 7, background: colors.border, color: colors.textFaint, fontSize: 11 }}>✗</button>
                      </>
                    ) : (
                      <button onClick={() => setConfirmDelete(item.id)}
                        style={{ padding: '5px 8px', borderRadius: 7, background: colors.surfaceMuted, color: colors.beige, fontSize: 13, border: `1px solid ${colors.borderMuted}` }}>🗑</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
          {filtered.length === 0 && (
            <div style={{ padding: '40px', textAlign: 'center', color: colors.beige }}>No items found</div>
          )}
        </div>
      </div>
    </div>
  )
}

function ItemForm({
  item, onChange, onSave, onCancel, isNew, busy, error, isMobile
}: {
  item: MenuItem | Omit<MenuItem, 'id'>
  onChange: (v: MenuItem | Omit<MenuItem, 'id'>) => void
  onSave: () => void
  onCancel: () => void
  isNew?: boolean
  busy?: boolean
  error?: string | null
  isMobile?: boolean
}) {
  const cats: Category[] = ['coffee', 'tea', 'smoothie', 'food', 'bakery']
  const emojis = ['☕', '🍵', '🧋', '🥤', '🍫', '🥭', '🫐', '🍌', '🥑', '🍳', '🥐', '🥪', '🍋', '🌀', '🍽️', '🫙', '🥗', '🌼', '🫖', '🧊']

  return (
    <div style={{
      background: colors.highlightSoft, border: `1.5px solid ${colors.highlight}`,
      borderRadius: 12, padding: isMobile ? 14 : 18, marginBottom: 16,
    }}>
      <div style={{ fontWeight: 700, color: colors.primary, fontSize: 14, marginBottom: 14 }}>
        {isNew ? '+ New Menu Item' : 'Edit Item'}
      </div>
      <div style={{
        display: 'grid',
        gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 1fr 1fr',
        gap: 10, marginBottom: 10,
      }}>
        <input
          value={item.name}
          onChange={e => onChange({ ...item, name: e.target.value })}
          placeholder="Item name *"
          style={{ ...formInput, gridColumn: isMobile ? '1 / -1' : undefined }}
        />
        <input
          value={item.price}
          onChange={e => onChange({ ...item, price: Number(e.target.value) })}
          placeholder="Price (฿)"
          type="number"
          style={formInput}
        />
        <select
          value={item.category}
          onChange={e => onChange({ ...item, category: e.target.value as Category })}
          style={formInput}
        >
          {cats.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <input
        value={item.description}
        onChange={e => onChange({ ...item, description: e.target.value })}
        placeholder="Description"
        style={{ ...formInput, width: '100%', marginBottom: 10, boxSizing: 'border-box' }}
      />
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, color: colors.textFaint, marginBottom: 6 }}>Emoji</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {emojis.map(e => (
            <button
              key={e}
              onClick={() => onChange({ ...item, emoji: e })}
              style={{
                fontSize: 20, padding: '4px 6px', borderRadius: 6,
                background: item.emoji === e ? colors.highlight : colors.surfaceMuted,
                border: item.emoji === e ? `1.5px solid ${colors.cta}` : '1.5px solid transparent',
              }}
            >{e}</button>
          ))}
        </div>
      </div>
      {error && (
        <div style={{
          fontSize: 12, color: colors.danger, background: colors.dangerBg,
          border: `1px solid ${colors.dangerBorder}`, borderRadius: 8, padding: '8px 12px', marginBottom: 10,
        }}>{error}</div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={onSave} disabled={busy} style={{
          padding: '9px 20px', borderRadius: 9,
          background: busy ? colors.textPlaceholder : colors.primary,
          color: colors.white, fontWeight: 700, fontSize: 13,
        }}>
          {busy ? 'Saving…' : isNew ? 'Add Item' : 'Save Changes'}
        </button>
        <button onClick={onCancel} disabled={busy} style={{
          padding: '9px 20px', borderRadius: 9, background: colors.border, color: colors.textFaint, fontSize: 13,
        }}>Cancel</button>
      </div>
    </div>
  )
}

const formInput: React.CSSProperties = {
  padding: '9px 12px', borderRadius: 8, border: `1.5px solid ${colors.borderStrong}`,
  fontSize: 13, outline: 'none', background: colors.white, width: '100%', boxSizing: 'border-box',
}
