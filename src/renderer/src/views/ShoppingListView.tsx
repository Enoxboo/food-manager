import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react'
import type { ShoppingListItem, Ingredient, IngredientCatalog } from '../../../../shared/types'
import { api } from '../api'
import AddIngredientModal from '../components/AddIngredientModal'
import CatalogInput from '../components/CatalogInput'
import type { CreateIngredientBody } from '../api'

interface Props {
  refreshKey: number
  onIngredientsChange: (updated: Ingredient[]) => void
  onAddIngredient: (body: CreateIngredientBody) => Promise<void>
  onToast?: (msg: string, ok?: boolean) => void
  onShoppingCountChange?: (n: number) => void
}

export default function ShoppingListView({
  refreshKey, onIngredientsChange: _onIngredientsChange, onAddIngredient,
  onToast, onShoppingCountChange,
}: Props): JSX.Element {
  const [items, setItems]           = useState<ShoppingListItem[]>([])
  const [loading, setLoading]       = useState(true)
  const [error, setError]           = useState('')
  const [showAdd, setShowAdd]       = useState(false)
  const [prefillItem, setPrefillItem] = useState<ShoppingListItem | null>(null)

  const countChangeRef = useRef(onShoppingCountChange)
  countChangeRef.current = onShoppingCountChange

  // Report pending count whenever items change
  useEffect(() => {
    countChangeRef.current?.(items.filter((i) => !i.checked).length)
  }, [items])

  const loadItems = useCallback(async () => {
    try {
      const { items: rows } = await api.getShoppingList()
      setItems(rows); setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load procurement queue')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { setLoading(true); loadItems() }, [loadItems, refreshKey])

  async function handleDelete(id: number) {
    try {
      await api.deleteShoppingItem(id)
      setItems((prev) => prev.filter((i) => i.id !== id))
      onToast?.('ASSET DEQUEUED')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item')
    }
  }

  async function handleToggleCheck(item: ShoppingListItem) {
    if (!item.checked) {
      setPrefillItem(item)
    } else {
      try {
        const { item: updated } = await api.updateShoppingItem(item.id, { checked: false })
        setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update item')
      }
    }
  }

  async function handleAddToFridge(body: CreateIngredientBody) {
    if (!prefillItem) return
    await onAddIngredient(body)
    const { item: updated } = await api.updateShoppingItem(prefillItem.id, { checked: true })
    setItems((prev) => prev.map((i) => (i.id === prefillItem.id ? updated : i)))
    onToast?.(`TRANSFERRED — ${body.name.toUpperCase()}`)
    setPrefillItem(null)
  }

  const unchecked = items.filter((i) => !i.checked)
  const checked   = items.filter((i) => i.checked)

  return (
    <main className="flex-1 overflow-y-auto px-6 py-5">
      <div className="flex items-center justify-between mb-5">
        <p className="data-readout text-xs">
          {loading ? 'LOADING QUEUE…' : `${unchecked.length} ASSET${unchecked.length !== 1 ? 'S' : ''} PENDING`}
        </p>
        <button onClick={() => setShowAdd(true)} className="btn-primary px-4 py-1.5 text-xs">
          + ADD TO QUEUE
        </button>
      </div>

      {error && <p className="text-cp-magenta font-mono mb-4" style={{ fontSize: '10px' }}>[ERR] {error}</p>}

      {!loading && items.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
          <p className="text-cp-muted font-mono uppercase tracking-widest" style={{ fontSize: '11px' }}>PROCUREMENT QUEUE: EMPTY</p>
          <p className="text-cp-muted/40 font-mono" style={{ fontSize: '10px' }}>Query system to generate acquisition manifest</p>
        </div>
      )}

      <div className="max-w-2xl space-y-1">
        {unchecked.map((item) => (
          <ShoppingRow key={item.id} item={item} onToggle={handleToggleCheck} onDelete={handleDelete} />
        ))}

        {checked.length > 0 && unchecked.length > 0 && (
          <div className="my-4" style={{ borderTop: '1px solid rgba(200,138,12,0.1)' }} />
        )}

        {checked.map((item) => (
          <ShoppingRow key={item.id} item={item} onToggle={handleToggleCheck} onDelete={handleDelete} />
        ))}
      </div>

      {showAdd && (
        <AddItemModal
          onClose={() => setShowAdd(false)}
          onAdd={async (body) => { await api.createShoppingItem(body); await loadItems() }}
          onToast={onToast}
        />
      )}

      {prefillItem && (
        <AddIngredientModal
          onClose={() => setPrefillItem(null)}
          onAdd={handleAddToFridge}
          prefill={parseShoppingItem(prefillItem)}
        />
      )}
    </main>
  )
}

function ShoppingRow({ item, onToggle, onDelete }: {
  item: ShoppingListItem
  onToggle: (item: ShoppingListItem) => void
  onDelete: (id: number) => void
}): JSX.Element {
  const [confirmDelete, setConfirmDelete] = useState(false)

  return (
    <div className={`flex items-center gap-3 bg-panel border border-cp-cyan/20 cp-panel hud-panel px-4 py-3 ${item.checked ? 'opacity-35' : ''}`}>
      <button
        onClick={() => onToggle(item)}
        title={item.checked ? 'Mark as pending' : 'Mark acquired — add to fridge'}
        className={`flex-shrink-0 w-5 h-5 border-2 flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cp-yellow ${
          item.checked ? 'bg-cp-yellow border-cp-yellow' : 'border-cp-muted/50 hover:border-cp-yellow'
        }`}
        style={{ clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}
      >
        {item.checked && <CheckIcon />}
      </button>

      <span className={`text-sm flex-1 min-w-0 truncate font-rajdhani ${item.checked ? 'line-through text-cp-muted' : 'text-cp-primary'}`}>
        {item.item_name}
      </span>

      <span className="font-mono text-cp-muted flex-shrink-0" style={{ fontSize: '10px' }}>{item.quantity}</span>

      <span className={`font-chakra uppercase px-1.5 py-0.5 border flex-shrink-0 ${
        item.reason === 'auto'
          ? 'bg-cp-cyan/8 text-cp-cyan border-cp-cyan/30'
          : 'bg-cp-muted/8 text-cp-muted border-cp-muted/25'
      }`}
        style={{ fontSize: '7px', letterSpacing: '0.12em', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}>
        {item.reason === 'auto' ? 'SYS-GEN' : 'MANUAL'}
      </span>

      {confirmDelete ? (
        <div className="flex items-center gap-1.5 flex-shrink-0"
          style={{ background: 'rgba(196,28,28,0.07)', border: '1px solid rgba(196,28,28,0.28)', padding: '3px 8px' }}>
          <span className="font-mono text-cp-muted/60" style={{ fontSize: '9px' }}>REMOVE?</span>
          <button onClick={() => onDelete(item.id)}
            className="font-chakra uppercase text-cp-magenta hover:opacity-70 transition-opacity"
            style={{ fontSize: '9px', letterSpacing: '0.1em' }}>YES</button>
          <span className="text-cp-muted/25" style={{ fontSize: '10px' }}>·</span>
          <button onClick={() => setConfirmDelete(false)}
            className="font-chakra uppercase text-cp-muted hover:text-cp-primary transition-colors"
            style={{ fontSize: '9px' }}>NO</button>
        </div>
      ) : (
        <button onClick={() => setConfirmDelete(true)}
          className="flex-shrink-0 text-cp-muted/35 hover:text-cp-magenta transition-colors" title="Remove">
          <TrashIcon />
        </button>
      )}
    </div>
  )
}

function AddItemModal({ onClose, onAdd, onToast }: {
  onClose: () => void
  onAdd: (body: { item_name: string; quantity: string }) => Promise<void>
  onToast?: (msg: string, ok?: boolean) => void
}): JSX.Element {
  const [catalog, setCatalog] = useState<IngredientCatalog[]>([])
  const [itemName, setItemName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')

  useEffect(() => {
    api.getCatalog().then(({ catalog: rows }) => setCatalog(rows)).catch(() => {})
  }, [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!itemName.trim() || !quantity.trim()) return
    setSaving(true); setError('')
    try {
      await onAdd({ item_name: itemName.trim(), quantity: quantity.trim() })
      onToast?.(`ENQUEUED — ${itemName.trim().toUpperCase()}`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add to queue')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel p-6 w-full max-w-sm">
        <h2 className="glitch-title font-chakra uppercase text-cp-yellow mb-5"
          data-text="ADD TO QUEUE" style={{ fontSize: '11px', letterSpacing: '0.22em' }}>
          ADD TO QUEUE
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>ASSET NAME *</label>
            <CatalogInput value={itemName} onChange={setItemName} onCatalogMatch={() => {}}
              catalog={catalog} placeholder="e.g. Lait" required className={inputCls} />
          </div>
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>QUANTITY *</label>
            <input required value={quantity} onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g. 2 L, 500 g, 6 pcs" className={inputCls} />
          </div>
          {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '10px' }}>[ERR] {error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={saving} className="btn-primary flex-1 px-4 py-2">
              <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
                {saving ? 'QUEUEING…' : 'ENQUEUE'}
              </span>
            </button>
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>ABORT</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function parseShoppingItem(item: ShoppingListItem): { name: string; quantity: string; unit: string } {
  const match = item.quantity.match(/^(\d+(?:\.\d+)?)\s*(.+)$/)
  if (match) return { name: item.item_name, quantity: match[1], unit: match[2].trim() }
  return { name: item.item_name, quantity: '', unit: item.quantity.trim() }
}

function CheckIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
}

const inputCls =
  'w-full bg-void border border-cp-cyan/25 px-3 py-2 text-sm text-cp-primary placeholder-cp-muted/50 focus:outline-none focus:border-cp-yellow focus:ring-1 focus:ring-cp-yellow font-mono'
