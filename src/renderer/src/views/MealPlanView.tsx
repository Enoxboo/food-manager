import { useState, useEffect, useCallback, type FormEvent } from 'react'
import type { MealPlan, Recipe } from '../../../../shared/types'
import { api } from '../api'
import RecipeDetailModal from '../components/RecipeDetailModal'

interface Props {
  refreshKey: number
  onCookRequest: (entry: MealPlan) => void
  onToast?: (msg: string, ok?: boolean) => void
}

const SLOT_LABEL: Record<string, string> = {
  breakfast: 'MORNING',
  lunch:     'MIDDAY',
  dinner:    'EVENING',
}

export default function MealPlanView({ refreshKey, onCookRequest, onToast }: Props): JSX.Element {
  const [entries, setEntries]           = useState<MealPlan[]>([])
  const [recipes, setRecipes]           = useState<Recipe[]>([])
  const [loading, setLoading]           = useState(true)
  const [error, setError]               = useState('')
  const [showAdd, setShowAdd]           = useState(false)
  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null)

  const todayStr = new Date().toISOString().split('T')[0]

  const loadEntries = useCallback(async () => {
    try {
      const [{ entries: rows }, { recipes: recipeRows }] = await Promise.all([api.getMealPlan(), api.getRecipes()])
      setEntries(rows); setRecipes(recipeRows); setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load schedule')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { setLoading(true); loadEntries() }, [loadEntries, refreshKey])

  async function handleDelete(id: number) {
    try {
      await api.deleteMealPlanEntry(id)
      setEntries((prev) => prev.filter((e) => e.id !== id))
      onToast?.('INTAKE REMOVED')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove entry')
    }
  }

  function handleOpenRecipe(entry: MealPlan) {
    if (entry.recipe_id !== null) {
      const recipe = recipes.find((r) => r.id === entry.recipe_id)
      if (recipe) setDetailRecipe(recipe)
    }
  }

  const grouped = entries.reduce<Record<string, MealPlan[]>>((acc, entry) => {
    if (!acc[entry.date]) acc[entry.date] = []
    acc[entry.date].push(entry)
    return acc
  }, {})
  const dates = Object.keys(grouped).sort()

  return (
    <main className="flex-1 overflow-y-auto px-6 py-5">
      <div className="flex items-center justify-between mb-5">
        <p className="data-readout text-xs">
          {loading ? 'LOADING SCHEDULE…' : `${entries.length} INTAKE${entries.length !== 1 ? 'S' : ''} SCHEDULED`}
        </p>
        <button onClick={() => setShowAdd(true)} className="btn-primary px-4 py-1.5 text-xs">
          + SCHEDULE INTAKE
        </button>
      </div>

      {error && <p className="text-cp-magenta font-mono mb-4" style={{ fontSize: '10px' }}>[ERR] {error}</p>}

      {!loading && entries.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
          <p className="text-cp-muted font-mono uppercase tracking-widest" style={{ fontSize: '11px' }}>SCHEDULE EMPTY</p>
          <p className="text-cp-muted/40 font-mono" style={{ fontSize: '10px' }}>Query system to generate a sustenance protocol</p>
        </div>
      )}

      <div className="space-y-6 max-w-2xl">
        {dates.map((date) => {
          const isToday = date === todayStr
          const isPast  = date < todayStr
          return (
            <div key={date}>
              <div className="flex items-center gap-2 mb-2">
                {isToday && (
                  <span className="font-mono text-cp-yellow" style={{ fontSize: '8px', letterSpacing: '0.08em' }}>→</span>
                )}
                <p className={`font-chakra uppercase ${isToday ? 'text-cp-yellow' : isPast ? 'text-cp-muted/35' : 'text-cp-muted'}`}
                  style={{ fontSize: '9px', letterSpacing: '0.2em' }}>
                  {formatDate(date)}
                </p>
                {isToday && (
                  <span className="font-mono text-cp-yellow border border-cp-yellow/30 px-1.5"
                    style={{ fontSize: '7px', letterSpacing: '0.15em', background: 'rgba(200,138,12,0.08)' }}>
                    TODAY
                  </span>
                )}
              </div>
              <div className="space-y-2" style={{ opacity: isPast ? 0.45 : 1 }}>
                {grouped[date]
                  .sort((a, b) => slotOrder(a.meal_slot) - slotOrder(b.meal_slot))
                  .map((entry) => (
                    <MealPlanRow
                      key={entry.id}
                      entry={entry}
                      hasRecipe={entry.recipe_id !== null && recipes.some((r) => r.id === entry.recipe_id)}
                      onDelete={handleDelete}
                      onCookRequest={onCookRequest}
                      onOpenRecipe={handleOpenRecipe}
                    />
                  ))}
              </div>
            </div>
          )
        })}
      </div>

      {showAdd && (
        <AddMealModal
          onClose={() => setShowAdd(false)}
          onAdd={async (body) => { await api.createMealPlanEntry(body); await loadEntries() }}
          onToast={onToast}
        />
      )}

      {detailRecipe && <RecipeDetailModal recipe={detailRecipe} onClose={() => setDetailRecipe(null)} />}
    </main>
  )
}

function MealPlanRow({ entry, hasRecipe, onDelete, onCookRequest, onOpenRecipe }: {
  entry: MealPlan; hasRecipe: boolean
  onDelete: (id: number) => void
  onCookRequest: (entry: MealPlan) => void
  onOpenRecipe: (entry: MealPlan) => void
}): JSX.Element {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const description = entry.free_text ?? SLOT_LABEL[entry.meal_slot] ?? entry.meal_slot

  return (
    <div className="bg-panel border border-cp-cyan/20 cp-panel hud-panel px-4 py-3 flex items-center gap-3">
      <span className="font-chakra uppercase flex-shrink-0"
        style={{ fontSize: '9px', letterSpacing: '0.15em', color: '#6A6055', width: '64px' }}>
        {SLOT_LABEL[entry.meal_slot] ?? entry.meal_slot}
      </span>

      {hasRecipe ? (
        <button onClick={() => onOpenRecipe(entry)}
          className="text-sm text-cp-primary flex-1 min-w-0 truncate text-left hover:text-cp-cyan transition-colors font-rajdhani">
          {description}
        </button>
      ) : (
        <span className="text-sm text-cp-primary flex-1 min-w-0 truncate font-rajdhani">{description}</span>
      )}

      <div className="flex items-center gap-2 flex-shrink-0">
        {!confirmDelete && (
          <>
            <button onClick={() => onCookRequest(entry)} className="btn-outline px-2.5 py-1 text-xs">
              <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '9px' }}>MARK EXECUTED</span>
            </button>
            <button onClick={() => setConfirmDelete(true)}
              className="text-cp-muted/35 hover:text-cp-magenta transition-colors" title="Remove entry">
              <TrashIcon />
            </button>
          </>
        )}
        {confirmDelete && (
          <div className="flex items-center gap-1.5"
            style={{ background: 'rgba(196,28,28,0.07)', border: '1px solid rgba(196,28,28,0.28)', padding: '3px 8px' }}>
            <span className="font-mono text-cp-muted/60" style={{ fontSize: '9px' }}>REMOVE?</span>
            <button onClick={() => onDelete(entry.id)}
              className="font-chakra uppercase text-cp-magenta hover:opacity-70 transition-opacity"
              style={{ fontSize: '9px', letterSpacing: '0.1em' }}>YES</button>
            <span className="text-cp-muted/25" style={{ fontSize: '10px' }}>·</span>
            <button onClick={() => setConfirmDelete(false)}
              className="font-chakra uppercase text-cp-muted hover:text-cp-primary transition-colors"
              style={{ fontSize: '9px' }}>NO</button>
          </div>
        )}
      </div>
    </div>
  )
}

function AddMealModal({ onClose, onAdd, onToast }: {
  onClose: () => void
  onAdd: (body: { date: string; meal_slot: 'breakfast' | 'lunch' | 'dinner'; free_text?: string }) => Promise<void>
  onToast?: (msg: string, ok?: boolean) => void
}): JSX.Element {
  const today = new Date().toISOString().split('T')[0]
  const [date, setDate]   = useState(today)
  const [slot, setSlot]   = useState<'breakfast' | 'lunch' | 'dinner'>('lunch')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault(); setSaving(true); setError('')
    try {
      await onAdd({ date, meal_slot: slot, ...(description.trim() ? { free_text: description.trim() } : {}) })
      onToast?.('INTAKE SCHEDULED')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule intake')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel p-6 w-full max-w-sm">
        <h2 className="glitch-title font-chakra uppercase text-cp-yellow mb-5"
          data-text="SCHEDULE INTAKE" style={{ fontSize: '11px', letterSpacing: '0.22em' }}>
          SCHEDULE INTAKE
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>DATE *</label>
            <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>INTAKE SLOT *</label>
            <select value={slot} onChange={(e) => setSlot(e.target.value as typeof slot)} className={inputCls}>
              <option value="breakfast">MORNING INTAKE</option>
              <option value="lunch">MIDDAY INTAKE</option>
              <option value="dinner">EVENING INTAKE</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>PROTOCOL / DESCRIPTION</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Pasta carbonara" className={inputCls} />
          </div>
          {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '10px' }}>[ERR] {error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={saving} className="btn-primary flex-1 px-4 py-2">
              <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
                {saving ? 'SCHEDULING…' : 'SCHEDULE'}
              </span>
            </button>
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>ABORT</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()
}

function slotOrder(slot: string): number {
  return slot === 'breakfast' ? 0 : slot === 'lunch' ? 1 : 2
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
