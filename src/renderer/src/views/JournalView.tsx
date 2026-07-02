import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react'
import type { MealLogEntry, Ingredient, Recipe } from '../../../../shared/types'
import { api } from '../api'
import RecipeDetailModal from '../components/RecipeDetailModal'

interface Props {
  refreshKey: number
  ingredients: Ingredient[]
  onInventoryChanged: () => void
  onToast?: (msg: string, ok?: boolean) => void
}

function levenshtein(a: string, b: string): number {
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  )
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])
    }
  }
  return dp[m][n]
}

export default function JournalView({ refreshKey, ingredients, onInventoryChanged, onToast }: Props): JSX.Element {
  const [entries, setEntries] = useState<MealLogEntry[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [editEntry, setEditEntry] = useState<MealLogEntry | null>(null)
  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null)

  const load = useCallback(async () => {
    try {
      const [{ entries: rows }, { recipes: recipeRows }] = await Promise.all([
        api.getJournal(),
        api.getRecipes(),
      ])
      setEntries(rows)
      setRecipes(recipeRows)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load intake log')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setLoading(true)
    load()
  }, [load, refreshKey])

  async function handleDelete(id: number) {
    try {
      await api.deleteJournalEntry(id)
      setEntries((prev) => prev.filter((e) => e.id !== id))
      onToast?.('ENTRY PURGED')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to purge entry')
    }
  }

  async function handleCreate(body: Parameters<typeof api.createJournalEntry>[0]) {
    await api.createJournalEntry(body)
    await load()
    if (body.decrement_inventory) onInventoryChanged()
    onToast?.('INTAKE RECORDED')
  }

  async function handleUpdate(id: number, body: Parameters<typeof api.updateJournalEntry>[1]) {
    await api.updateJournalEntry(id, body)
    await load()
    onToast?.('ENTRY PATCHED')
  }

  function handleOpenRecipe(recipeId: number) {
    const recipe = recipes.find((r) => r.id === recipeId)
    if (recipe) setDetailRecipe(recipe)
  }

  const grouped = entries.reduce<Record<string, MealLogEntry[]>>((acc, e) => {
    if (!acc[e.date]) acc[e.date] = []
    acc[e.date].push(e)
    return acc
  }, {})
  const dates = Object.keys(grouped).sort().reverse()

  return (
    <main className="flex-1 overflow-y-auto px-6 py-5">
      <div className="flex items-center justify-between mb-5">
        <p className="data-readout text-xs">
          {loading
            ? 'LOADING LOG…'
            : `${entries.length} ENTR${entries.length !== 1 ? 'IES' : 'Y'} RECORDED`}
        </p>
        <button onClick={() => setShowAdd(true)} className="btn-primary px-4 py-1.5 text-xs">
          + RECORD INTAKE
        </button>
      </div>

      {error && <p className="text-cp-magenta font-mono mb-4" style={{ fontSize: '10px' }}>[ERR] {error}</p>}

      {!loading && entries.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
          <p className="text-cp-muted font-mono uppercase tracking-widest" style={{ fontSize: '11px' }}>INTAKE LOG: EMPTY</p>
          <p className="text-cp-muted/40 font-mono" style={{ fontSize: '10px' }}>No consumption records found</p>
        </div>
      )}

      <div className="space-y-6 max-w-2xl">
        {dates.map((date) => (
          <div key={date}>
            <p
              className="font-chakra uppercase mb-2"
              style={{ fontSize: '9px', letterSpacing: '0.2em', color: '#6A6055' }}
            >
              {formatDate(date)}
            </p>
            <div className="space-y-2">
              {grouped[date].map((entry) => (
                <JournalRow
                  key={entry.id}
                  entry={entry}
                  ingredients={ingredients}
                  onEdit={() => setEditEntry(entry)}
                  onDelete={handleDelete}
                  onOpenRecipe={handleOpenRecipe}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {showAdd && (
        <AddMealModal
          recipes={recipes}
          onClose={() => setShowAdd(false)}
          onAdd={handleCreate}
        />
      )}

      {editEntry && (
        <EditMealModal
          entry={editEntry}
          recipes={recipes}
          onClose={() => setEditEntry(null)}
          onSave={(body) => handleUpdate(editEntry.id, body)}
        />
      )}

      {detailRecipe && (
        <RecipeDetailModal recipe={detailRecipe} onClose={() => setDetailRecipe(null)} />
      )}
    </main>
  )
}

// ── Journal row ───────────────────────────────────────────────────────────────

function JournalRow({
  entry,
  ingredients,
  onEdit,
  onDelete,
  onOpenRecipe,
}: {
  entry: MealLogEntry
  ingredients: Ingredient[]
  onEdit: () => void
  onDelete: (id: number) => void
  onOpenRecipe: (recipeId: number) => void
}): JSX.Element {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const displayName = entry.recipe_name ?? entry.description

  const ingredientsUsed: Array<{ ingredient_id: number; quantity_consumed: number }> = (() => {
    try {
      return JSON.parse(entry.ingredients_used_json ?? 'null') ?? []
    } catch {
      return []
    }
  })()

  return (
    <div className="bg-panel border border-cp-cyan/20 cp-panel hud-panel px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          {entry.recipe_id !== null ? (
            <button
              onClick={() => onOpenRecipe(entry.recipe_id!)}
              className="text-sm text-cp-primary text-left truncate max-w-full hover:text-cp-cyan transition-colors block font-rajdhani"
            >
              {displayName}
            </button>
          ) : (
            <span className="text-sm text-cp-primary truncate block font-rajdhani">{displayName}</span>
          )}
          <div className="flex items-center gap-3 mt-0.5">
            {entry.estimated_calories > 0 && (
              <span className="data-readout" style={{ fontSize: '10px' }}>
                {entry.estimated_calories} kCAL
              </span>
            )}
            {ingredientsUsed.length > 0 && (
              <button
                onClick={() => setExpanded((v) => !v)}
                className="font-mono text-cp-muted hover:text-cp-cyan transition-colors"
                style={{ fontSize: '9px', letterSpacing: '0.08em' }}
              >
                {ingredientsUsed.length} ASSET{ingredientsUsed.length !== 1 ? 'S' : ''} CONSUMED {expanded ? '▲' : '▼'}
              </button>
            )}
          </div>
        </div>

        {confirmDelete ? (
          <div className="flex items-center gap-1.5 flex-shrink-0"
            style={{ background: 'rgba(196,28,28,0.07)', border: '1px solid rgba(196,28,28,0.28)', padding: '3px 8px' }}>
            <span className="font-mono text-cp-muted/60" style={{ fontSize: '9px' }}>PURGE?</span>
            <button
              onClick={() => onDelete(entry.id)}
              className="font-chakra uppercase text-cp-magenta hover:opacity-70 transition-opacity"
              style={{ fontSize: '9px', letterSpacing: '0.1em' }}
            >
              YES
            </button>
            <span className="text-cp-muted/25" style={{ fontSize: '10px' }}>·</span>
            <button
              onClick={() => setConfirmDelete(false)}
              className="font-chakra uppercase text-cp-muted hover:text-cp-primary transition-colors"
              style={{ fontSize: '9px' }}
            >
              NO
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3 flex-shrink-0">
            <button
              onClick={onEdit}
              className="font-chakra uppercase text-cp-muted hover:text-cp-cyan transition-colors"
              style={{ fontSize: '9px', letterSpacing: '0.15em' }}
            >
              PATCH
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              className="text-cp-muted/35 hover:text-cp-magenta transition-colors" title="Purge entry"
            >
              <TrashIcon />
            </button>
          </div>
        )}
      </div>

      {expanded && ingredientsUsed.length > 0 && (
        <div className="mt-2 pt-2 flex flex-wrap gap-1" style={{ borderTop: '1px solid rgba(200,138,12,0.1)' }}>
          {ingredientsUsed.map((u, i) => {
            const ing = ingredients.find((inv) => inv.id === u.ingredient_id)
            return (
              <span
                key={i}
                className="font-rajdhani px-1.5 py-0.5 bg-cp-cyan/8 text-cp-cyan border border-cp-cyan/20"
                style={{ fontSize: '11px', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}
              >
                {ing
                  ? `${ing.name}: ${u.quantity_consumed} ${ing.unit}`
                  : `#${u.ingredient_id}: ${u.quantity_consumed}`}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Add meal modal ────────────────────────────────────────────────────────────

function AddMealModal({
  recipes,
  onClose,
  onAdd,
}: {
  recipes: Recipe[]
  onClose: () => void
  onAdd: (body: Parameters<typeof api.createJournalEntry>[0]) => Promise<void>
}): JSX.Element {
  const todayStr = new Date().toISOString().split('T')[0]
  const [date, setDate] = useState(todayStr)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [suggestion, setSuggestion] = useState<Recipe | null>(null)
  const [calories, setCalories] = useState('')
  const [decrement, setDecrement] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const lower = query.toLowerCase()
  const matches =
    lower.length >= 1 ? recipes.filter((r) => r.name.toLowerCase().includes(lower)).slice(0, 6) : []

  useEffect(() => {
    if (lower.length < 3 || matches.length > 0) { setSuggestion(null); return }
    let best: Recipe | null = null
    let bestDist = 3
    for (const r of recipes) {
      const d = levenshtein(lower, r.name.toLowerCase())
      if (d < bestDist) { bestDist = d; best = r }
    }
    setSuggestion(best)
  }, [lower, matches.length, recipes])

  function handleSelect(r: Recipe) {
    setQuery(r.name)
    setSelectedId(r.id)
    setDropdownOpen(false)
  }

  function handleDateChange(e: React.ChangeEvent<HTMLInputElement>) {
    setDate(e.target.value)
    setDecrement(e.target.value === todayStr)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!query.trim()) { setError('Enter a protocol name'); return }
    setSaving(true)
    setError('')
    try {
      await onAdd({
        date,
        ...(selectedId !== null ? { recipe_id: selectedId } : { description: query.trim() }),
        estimated_calories: calories ? Number(calories) : 0,
        decrement_inventory: decrement && selectedId !== null,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record intake')
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel p-6 w-full max-w-sm">
        <h2
          className="glitch-title font-chakra uppercase text-cp-yellow mb-5"
          data-text="RECORD INTAKE"
          style={{ fontSize: '11px', letterSpacing: '0.22em' }}
        >
          RECORD INTAKE
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>PROTOCOL / DESCRIPTION *</label>
            <div className="relative">
              <input
                required autoFocus value={query}
                onChange={(e) => { setQuery(e.target.value); setSelectedId(null); setDropdownOpen(true) }}
                onFocus={() => { if (closeTimer.current) clearTimeout(closeTimer.current); if (query.length > 0) setDropdownOpen(true) }}
                onBlur={() => { closeTimer.current = setTimeout(() => setDropdownOpen(false), 150) }}
                placeholder="Pasta carbonara, omelette…"
                autoComplete="off"
                className={inputCls}
              />
              {dropdownOpen && matches.length > 0 && (
                <ul
                  onMouseDown={() => { if (closeTimer.current) clearTimeout(closeTimer.current) }}
                  className="absolute z-50 top-full left-0 right-0 mt-1 bg-panel border border-cp-yellow/30 shadow-xl overflow-hidden"
                  style={{ clipPath: 'polygon(6px 0%,100% 0%,100% calc(100% - 6px),calc(100% - 6px) 100%,0% 100%,0% 6px)' }}
                >
                  {matches.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(r)}
                        className="w-full text-left px-3 py-2 text-sm text-cp-primary hover:bg-cp-yellow/10 transition-colors font-rajdhani"
                      >
                        {r.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!dropdownOpen && suggestion && matches.length === 0 && (
                <p className="mt-1 font-mono text-cp-yellow" style={{ fontSize: '10px' }}>
                  Match found:{' '}
                  <button
                    type="button"
                    onClick={() => { handleSelect(suggestion); setSuggestion(null) }}
                    className="underline hover:text-cp-yellow/70 transition-colors"
                  >
                    {suggestion.name}
                  </button>
                </p>
              )}
            </div>
            {selectedId !== null && (
              <p className="font-mono text-cp-cyan mt-1" style={{ fontSize: '10px' }}>
                [LINKED] Catalog protocol selected
              </p>
            )}
          </div>

          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>DATE *</label>
            <input required type="date" value={date} onChange={handleDateChange} className={inputCls} />
          </div>

          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>ENERGY UNITS</label>
            <input type="number" min={0} value={calories} onChange={(e) => setCalories(e.target.value)} placeholder="kCAL" className={inputCls} />
          </div>

          <div className="flex items-center gap-2.5">
            <input
              type="checkbox" id="decrement-inv"
              checked={decrement && selectedId !== null}
              disabled={selectedId === null}
              onChange={(e) => setDecrement(e.target.checked)}
              className="accent-cp-yellow"
            />
            <label
              htmlFor="decrement-inv"
              className={`font-mono ${selectedId === null ? 'text-cp-muted/40' : 'text-cp-muted'}`}
              style={{ fontSize: '10px', letterSpacing: '0.05em' }}
            >
              Decrement asset cache
              {selectedId === null && (
                <span className="ml-1.5 opacity-50">(requires catalog link)</span>
              )}
            </label>
          </div>

          {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '10px' }}>[ERR] {error}</p>}

          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={saving} className="btn-primary flex-1 px-4 py-2">
              <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
                {saving ? 'WRITING…' : 'RECORD'}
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

// ── Edit meal modal ───────────────────────────────────────────────────────────

function EditMealModal({
  entry,
  recipes,
  onClose,
  onSave,
}: {
  entry: MealLogEntry
  recipes: Recipe[]
  onClose: () => void
  onSave: (body: Parameters<typeof api.updateJournalEntry>[1]) => Promise<void>
}): JSX.Element {
  const [date, setDate] = useState(entry.date)
  const [query, setQuery] = useState(entry.recipe_name ?? entry.description)
  const [selectedId, setSelectedId] = useState<number | null>(entry.recipe_id)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [suggestion, setSuggestion] = useState<Recipe | null>(null)
  const [calories, setCalories] = useState(String(entry.estimated_calories || ''))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const lower = query.toLowerCase()
  const matches =
    lower.length >= 1 ? recipes.filter((r) => r.name.toLowerCase().includes(lower)).slice(0, 6) : []

  useEffect(() => {
    if (lower.length < 3 || matches.length > 0) { setSuggestion(null); return }
    let best: Recipe | null = null
    let bestDist = 3
    for (const r of recipes) {
      const d = levenshtein(lower, r.name.toLowerCase())
      if (d < bestDist) { bestDist = d; best = r }
    }
    setSuggestion(best)
  }, [lower, matches.length, recipes])

  function handleSelect(r: Recipe) {
    setQuery(r.name)
    setSelectedId(r.id)
    setDropdownOpen(false)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!query.trim()) { setError('Enter a protocol name'); return }
    setSaving(true)
    setError('')
    try {
      await onSave({
        date,
        description: query.trim(),
        recipe_id: selectedId,
        estimated_calories: calories ? Number(calories) : 0,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to patch entry')
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel p-6 w-full max-w-sm">
        <h2
          className="glitch-title font-chakra uppercase text-cp-yellow mb-5"
          data-text="PATCH ENTRY"
          style={{ fontSize: '11px', letterSpacing: '0.22em' }}
        >
          PATCH ENTRY
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>PROTOCOL *</label>
            <div className="relative">
              <input
                required autoFocus value={query}
                onChange={(e) => { setQuery(e.target.value); setSelectedId(null); setDropdownOpen(true) }}
                onFocus={() => { if (closeTimer.current) clearTimeout(closeTimer.current); if (query.length > 0) setDropdownOpen(true) }}
                onBlur={() => { closeTimer.current = setTimeout(() => setDropdownOpen(false), 150) }}
                autoComplete="off"
                className={inputCls}
              />
              {dropdownOpen && matches.length > 0 && (
                <ul
                  onMouseDown={() => { if (closeTimer.current) clearTimeout(closeTimer.current) }}
                  className="absolute z-50 top-full left-0 right-0 mt-1 bg-panel border border-cp-yellow/30 shadow-xl overflow-hidden"
                  style={{ clipPath: 'polygon(6px 0%,100% 0%,100% calc(100% - 6px),calc(100% - 6px) 100%,0% 100%,0% 6px)' }}
                >
                  {matches.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(r)}
                        className="w-full text-left px-3 py-2 text-sm text-cp-primary hover:bg-cp-yellow/10 transition-colors font-rajdhani"
                      >
                        {r.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!dropdownOpen && suggestion && matches.length === 0 && (
                <p className="mt-1 font-mono text-cp-yellow" style={{ fontSize: '10px' }}>
                  Match:{' '}
                  <button
                    type="button"
                    onClick={() => { handleSelect(suggestion); setSuggestion(null) }}
                    className="underline hover:text-cp-yellow/70 transition-colors"
                  >
                    {suggestion.name}
                  </button>
                </p>
              )}
            </div>
            {selectedId !== null && (
              <p className="font-mono text-cp-cyan mt-1" style={{ fontSize: '10px' }}>[LINKED] Catalog protocol</p>
            )}
          </div>

          <p className="font-mono text-cp-muted/40" style={{ fontSize: '9px' }}>
            NOTE: patching does not modify asset quantities
          </p>

          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>DATE *</label>
            <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>

          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>ENERGY UNITS</label>
            <input type="number" min={0} value={calories} onChange={(e) => setCalories(e.target.value)} placeholder="kCAL" className={inputCls} />
          </div>

          {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '10px' }}>[ERR] {error}</p>}

          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={saving} className="btn-primary flex-1 px-4 py-2">
              <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
                {saving ? 'PATCHING…' : 'COMMIT PATCH'}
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

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).toUpperCase()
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
