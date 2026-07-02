import { useState } from 'react'
import type { Ingredient } from '../../../../shared/types'
import type { UpdateIngredientBody } from '../api'

interface Props {
  ingredient: Ingredient
  onUpdate: (id: number, body: UpdateIngredientBody) => Promise<void>
  onDelete: (id: number) => Promise<void>
}

type ExpStatus = 'none' | 'ok' | 'warning' | 'expired'

function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function getExpStatus(expDate: string | null): ExpStatus {
  if (!expDate) return 'none'
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const diffDays = Math.ceil((parseLocalDate(expDate).getTime() - today.getTime()) / 86_400_000)
  if (diffDays < 0) return 'expired'
  if (diffDays <= 3) return 'warning'
  return 'ok'
}

function formatDate(dateStr: string): string {
  return parseLocalDate(dateStr).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

function ExpiryGauge({ expDate }: { expDate: string | null }): JSX.Element | null {
  if (!expDate) return null
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const diffDays = Math.ceil((parseLocalDate(expDate).getTime() - today.getTime()) / 86_400_000)
  if (diffDays > 14) return null
  const fill = Math.max(0, Math.min(100, (diffDays / 14) * 100))
  const fillColor = diffDays <= 3 ? '#C41C1C' : '#C88A0C'
  const label = diffDays <= 0 ? 'EXPIRED' : diffDays === 1 ? 'TOMORROW' : `${diffDays}D`
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0">
      <div className="w-12 h-1 overflow-hidden" style={{ background: 'rgba(238,232,223,0.1)' }}>
        <div className="h-full transition-all duration-300" style={{ width: `${fill}%`, background: fillColor }} />
      </div>
      <span className="font-mono" style={{ fontSize: '9px', color: fillColor }}>{label}</span>
    </div>
  )
}

const borderByStatus: Record<ExpStatus, string> = {
  none:    'border-cp-cyan/15',
  ok:      'border-cp-cyan/15',
  warning: 'border-cp-yellow/50',
  expired: 'border-cp-magenta/50',
}

export default function IngredientCard({ ingredient, onUpdate, onDelete }: Props): JSX.Element {
  const [mode, setMode] = useState<'view' | 'edit' | 'confirmDelete'>('view')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const expStatus  = getExpStatus(ingredient.expiration_date)
  const borderCls  = borderByStatus[expStatus]
  const isOutOfStock = ingredient.quantity === 0

  const [editForm, setEditForm] = useState({
    name:              ingredient.name,
    quantity:          String(ingredient.quantity),
    unit:              ingredient.unit,
    category:          ingredient.category ?? '',
    expiration_date:   ingredient.expiration_date ?? '',
    calories_per_unit: ingredient.calories_per_unit != null ? String(ingredient.calories_per_unit) : '',
  })

  function resetEdit() {
    setEditForm({
      name:              ingredient.name,
      quantity:          String(ingredient.quantity),
      unit:              ingredient.unit,
      category:          ingredient.category ?? '',
      expiration_date:   ingredient.expiration_date ?? '',
      calories_per_unit: ingredient.calories_per_unit != null ? String(ingredient.calories_per_unit) : '',
    })
    setError(''); setMode('view')
  }

  async function handleSave() {
    setError(''); setSaving(true)
    try {
      await onUpdate(ingredient.id, {
        name:              editForm.name.trim(),
        quantity:          Number(editForm.quantity),
        unit:              editForm.unit.trim(),
        category:          editForm.category.trim() || null,
        expiration_date:   editForm.expiration_date || null,
        calories_per_unit: editForm.calories_per_unit !== '' ? Number(editForm.calories_per_unit) : null,
      })
      setMode('view')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Patch failed')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    setSaving(true)
    try {
      await onDelete(ingredient.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purge failed')
      setSaving(false); setMode('view')
    }
  }

  function field(key: keyof typeof editForm) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setEditForm((f) => ({ ...f, [key]: e.target.value }))
  }

  // ── View / confirmDelete mode ────────────────────────────────────────────
  if (mode === 'view' || mode === 'confirmDelete') {
    return (
      <div className={`bg-panel ${borderCls} border cp-panel hud-panel p-4 flex flex-col gap-3 transition-colors${isOutOfStock ? ' opacity-35 grayscale' : ''}`}>
        <div className="flex items-start justify-between gap-2">
          <span className="text-cp-primary font-medium leading-snug font-rajdhani">{ingredient.name}</span>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {isOutOfStock && (
              <span className="font-chakra uppercase text-cp-muted border border-cp-muted/30 px-1.5 py-0.5"
                style={{ fontSize: '8px', letterSpacing: '0.12em', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}>
                DEPLETED
              </span>
            )}
            <ExpiryGauge expDate={ingredient.expiration_date} />
          </div>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="data-readout text-xl font-bold">{ingredient.quantity}</span>
          <span className="text-cp-muted text-xs font-mono uppercase">{ingredient.unit}</span>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-cp-muted font-mono">
          {ingredient.category && (
            <span style={{ fontSize: '9px', letterSpacing: '0.08em' }}>{ingredient.category.toUpperCase()}</span>
          )}
          {ingredient.expiration_date && (
            <span style={{ fontSize: '9px' }}>DEGRADES: {formatDate(ingredient.expiration_date).toUpperCase()}</span>
          )}
          {ingredient.calories_per_unit != null && (
            <span className="data-readout" style={{ fontSize: '9px' }}>
              {ingredient.calories_per_unit} kCAL/{ingredient.unit.toUpperCase()}
            </span>
          )}
        </div>

        {mode === 'view' ? (
          <div className="flex items-center gap-2 mt-auto pt-1">
            <button onClick={() => { setMode('edit'); setError('') }}
              className="font-chakra uppercase text-cp-muted hover:text-cp-cyan transition-colors"
              style={{ fontSize: '9px', letterSpacing: '0.15em' }}>
              PATCH
            </button>
            <div className="ml-auto">
              <button
                onClick={() => setMode('confirmDelete')}
                className="text-cp-muted/35 hover:text-cp-magenta transition-colors"
                title="Purge asset"
              >
                <TrashIcon />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 mt-auto pt-1">
            <div className="flex items-center gap-1.5 flex-shrink-0"
              style={{ background: 'rgba(196,28,28,0.07)', border: '1px solid rgba(196,28,28,0.28)', padding: '3px 8px' }}>
              <span className="font-mono text-cp-muted/60" style={{ fontSize: '9px' }}>PURGE?</span>
              <button disabled={saving} onClick={handleDelete}
                className="font-chakra uppercase text-cp-magenta hover:opacity-70 disabled:opacity-40 transition-opacity"
                style={{ fontSize: '9px', letterSpacing: '0.1em' }}>
                {saving ? '…' : 'YES'}
              </button>
              <span className="text-cp-muted/25" style={{ fontSize: '10px' }}>·</span>
              <button onClick={() => setMode('view')}
                className="font-chakra uppercase text-cp-muted hover:text-cp-primary transition-colors"
                style={{ fontSize: '9px' }}>
                NO
              </button>
            </div>
          </div>
        )}

        {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '9px' }}>[ERR] {error}</p>}
      </div>
    )
  }

  // ── Edit mode ────────────────────────────────────────────────────────────
  return (
    <div className={`bg-panel ${borderCls} border cp-panel p-4 flex flex-col gap-3`}>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <input autoFocus value={editForm.name} onChange={field('name')} placeholder="ASSET NAME" className={inputCls} />
        </div>
        <input type="number" min={0} step="any" value={editForm.quantity} onChange={field('quantity')} placeholder="QTY" className={inputCls} />
        <input value={editForm.unit} onChange={field('unit')} placeholder="UNIT" className={inputCls} />
        <input value={editForm.category} onChange={field('category')} placeholder="CATEGORY" className={inputCls} />
        <input type="date" value={editForm.expiration_date} onChange={field('expiration_date')} className={inputCls} />
        <div className="col-span-2">
          <input type="number" min={0} step="any" value={editForm.calories_per_unit} onChange={field('calories_per_unit')} placeholder="kCAL/UNIT (OPTIONAL)" className={inputCls} />
        </div>
      </div>

      {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '9px' }}>[ERR] {error}</p>}

      <div className="flex gap-2">
        <button disabled={saving} onClick={handleSave} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-50">
          {saving ? 'WRITING…' : 'COMMIT'}
        </button>
        <button onClick={resetEdit} className="btn-ghost text-xs px-2">ABORT</button>
      </div>
    </div>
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
  'w-full bg-void border border-cp-cyan/25 px-2.5 py-1.5 text-sm text-cp-primary placeholder-cp-muted/40 focus:outline-none focus:border-cp-yellow focus:ring-1 focus:ring-cp-yellow font-mono'
