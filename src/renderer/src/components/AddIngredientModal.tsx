import { useState, useRef, useEffect, type FormEvent } from 'react'
import type { IngredientCatalog } from '../../../../shared/types'
import type { CreateIngredientBody } from '../api'
import { api } from '../api'
import CatalogInput from './CatalogInput'

interface Props {
  onClose: () => void
  onAdd: (body: CreateIngredientBody) => Promise<void>
  prefill?: { name?: string; quantity?: string; unit?: string }
}

export default function AddIngredientModal({ onClose, onAdd, prefill }: Props): JSX.Element {
  const [catalog, setCatalog] = useState<IngredientCatalog[]>([])
  const [matchedEntry, setMatchedEntry] = useState<IngredientCatalog | null>(null)
  const [form, setForm] = useState({
    name: prefill?.name ?? '',
    quantity: prefill?.quantity ?? '',
    unit: prefill?.unit ?? '',
    category: '',
    expiration_date: '',
    calories_per_unit: '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api.getCatalog().then(({ catalog: rows }) => setCatalog(rows)).catch(() => {})
    nameRef.current?.focus()
  }, [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  function handleCatalogMatch(entry: IngredientCatalog | null) {
    setMatchedEntry(entry)
    if (entry) {
      setForm((f) => ({
        ...f,
        unit: f.unit || entry.default_unit,
        category: f.category || entry.category || '',
      }))
    }
  }

  function setField(field: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [field]: e.target.value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onAdd({
        name: form.name.trim(),
        catalog_id: matchedEntry?.id ?? null,
        quantity: Number(form.quantity),
        unit: form.unit.trim(),
        category: form.category.trim() || null,
        expiration_date: form.expiration_date || null,
        calories_per_unit: form.calories_per_unit !== '' ? Number(form.calories_per_unit) : null,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Injection failed')
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel p-6 w-full max-w-md">
        <h2
          className="glitch-title font-chakra uppercase text-cp-yellow mb-5"
          data-text="INJECT ASSET"
          style={{ fontSize: '11px', letterSpacing: '0.22em' }}
        >
          INJECT ASSET
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>ASSET NAME *</label>
              <CatalogInput
                value={form.name}
                onChange={(v) => setForm((f) => ({ ...f, name: v }))}
                onCatalogMatch={handleCatalogMatch}
                catalog={catalog}
                placeholder="e.g. Oeufs"
                required
                inputRef={nameRef}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>QUANTITY *</label>
              <input required type="number" min={0} step="any" value={form.quantity} onChange={setField('quantity')} placeholder="6" className={inputCls} />
            </div>

            <div>
              <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>UNIT *</label>
              <input required value={form.unit} onChange={setField('unit')} placeholder="pcs / g / L" className={inputCls} />
            </div>

            <div>
              <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>CATEGORY</label>
              <input value={form.category} onChange={setField('category')} placeholder="Dairy, Produce…" className={inputCls} />
            </div>

            <div>
              <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>DEGRADES ON</label>
              <input type="date" value={form.expiration_date} onChange={setField('expiration_date')} className={inputCls} />
            </div>

            <div className="col-span-2">
              <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>ENERGY / UNIT (OPTIONAL)</label>
              <input type="number" min={0} step="any" value={form.calories_per_unit} onChange={setField('calories_per_unit')} placeholder="kCAL" className={inputCls} />
            </div>
          </div>

          {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '10px' }}>[ERR] {error}</p>}

          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={saving} className="btn-primary flex-1 px-4 py-2">
              <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
                {saving ? 'INJECTING…' : 'INJECT'}
              </span>
            </button>
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
              ABORT
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

const inputCls =
  'w-full bg-void border border-cp-cyan/25 px-3 py-2 text-sm text-cp-primary placeholder-cp-muted/50 focus:outline-none focus:border-cp-yellow focus:ring-1 focus:ring-cp-yellow font-mono'
