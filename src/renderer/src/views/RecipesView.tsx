import { useState, useEffect, useCallback, type FormEvent } from 'react'
import type { Recipe, Ingredient } from '../../../../shared/types'
import { api } from '../api'
import RecipeDetailModal from '../components/RecipeDetailModal'

interface Props {
  refreshKey: number
  ingredients: Ingredient[]
  onToast?: (msg: string, ok?: boolean) => void
}

interface RecipeWithScore extends Recipe {
  missing: number
  inMealPlan: boolean
}

function computeScore(recipe: Recipe, inventory: Ingredient[], mealPlanIds: Set<number>): RecipeWithScore {
  let ingredients: Array<{ name: string; quantity: number; unit: string; have?: boolean }> = []
  try { ingredients = JSON.parse(recipe.ingredients_json) } catch { /* empty */ }
  const missing = ingredients.filter((ing) => {
    if (ing.have !== undefined) return ing.have === false
    return !inventory.some((inv) => inv.name.toLowerCase() === ing.name.toLowerCase() && inv.quantity > 0)
  }).length
  return { ...recipe, missing, inMealPlan: mealPlanIds.has(recipe.id) }
}

export default function RecipesView({ refreshKey, ingredients, onToast }: Props): JSX.Element {
  const [recipes, setRecipes]         = useState<Recipe[]>([])
  const [mealPlanIds, setMealPlanIds] = useState<Set<number>>(new Set())
  const [loading, setLoading]         = useState(true)
  const [error, setError]             = useState('')
  const [showAdd, setShowAdd]         = useState(false)
  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null)

  const load = useCallback(async () => {
    try {
      const [{ recipes: rows }, { entries }] = await Promise.all([api.getRecipes(), api.getMealPlan()])
      setRecipes(rows)
      const today = new Date().toISOString().split('T')[0]
      setMealPlanIds(new Set(
        entries.filter((e) => e.recipe_id !== null && e.date >= today).map((e) => e.recipe_id as number)
      ))
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load protocols')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { setLoading(true); load() }, [load, refreshKey])

  async function handleDelete(id: number) {
    try {
      await api.deleteRecipe(id)
      setRecipes((prev) => prev.filter((r) => r.id !== id))
      setMealPlanIds((prev) => { const next = new Set(prev); next.delete(id); return next })
      onToast?.('PROTOCOL PURGED')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to purge protocol')
    }
  }

  const scored  = recipes.map((r) => computeScore(r, ingredients, mealPlanIds))
  const ready   = scored.filter((r) => r.missing === 0).sort((a, b) => b.times_cooked - a.times_cooked)
  const almost  = scored.filter((r) => r.missing >= 1 && r.missing <= 2).sort((a, b) => a.missing - b.missing || b.times_cooked - a.times_cooked)
  const lacking = scored.filter((r) => r.missing >= 3).sort((a, b) => a.missing - b.missing || b.times_cooked - a.times_cooked)

  return (
    <main className="flex-1 overflow-y-auto px-6 py-5">
      <div className="flex items-center justify-between mb-5">
        <p className="data-readout text-xs">
          {loading ? 'SCANNING PROTOCOLS…' : `${recipes.length} PROTOCOL${recipes.length !== 1 ? 'S' : ''} IN CATALOG`}
        </p>
        <button onClick={() => setShowAdd(true)} className="btn-primary px-4 py-1.5 text-xs">
          + REGISTER PROTOCOL
        </button>
      </div>

      {error && <p className="text-cp-magenta text-sm mb-4 font-mono" style={{ fontSize: '11px' }}>[ERR] {error}</p>}

      {!loading && recipes.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
          <p className="text-cp-muted font-mono uppercase tracking-widest" style={{ fontSize: '11px' }}>SYNTHESIS PROTOCOLS: NONE</p>
          <p className="text-cp-muted/40 font-mono" style={{ fontSize: '10px' }}>Query system to generate protocol suggestions</p>
        </div>
      )}

      {!loading && recipes.length > 0 && (
        <div className="space-y-8">
          <RecipeSection title="STATUS: READY"          subtitle="ALL ASSETS AVAILABLE" icon="●" colorClass="text-cp-cyan"    recipes={ready}   onOpen={setDetailRecipe} onDelete={handleDelete} />
          <RecipeSection title="STATUS: NEAR-COMPLETE"  subtitle="1–2 ASSETS MISSING"   icon="◆" colorClass="text-cp-yellow"  recipes={almost}  onOpen={setDetailRecipe} onDelete={handleDelete} />
          <RecipeSection title="STATUS: ASSETS REQUIRED" subtitle="MULTIPLE MISSING"    icon="◇" colorClass="text-cp-magenta" recipes={lacking} onOpen={setDetailRecipe} onDelete={handleDelete} />
        </div>
      )}

      {showAdd && (
        <AddRecipeModal
          onClose={() => setShowAdd(false)}
          onAdd={async (body) => { await api.createRecipe(body); await load() }}
          onToast={onToast}
        />
      )}

      {detailRecipe && <RecipeDetailModal recipe={detailRecipe} inventory={ingredients} onClose={() => setDetailRecipe(null)} />}
    </main>
  )
}

function RecipeSection({ title, subtitle, icon, colorClass, recipes, onOpen, onDelete }: {
  title: string; subtitle: string; icon: string; colorClass: string
  recipes: RecipeWithScore[]; onOpen: (r: Recipe) => void; onDelete: (id: number) => void
}): JSX.Element | null {
  if (recipes.length === 0) return null
  return (
    <div>
      <div className="flex items-baseline gap-3 mb-3">
        <h3 className={`glitch-title font-chakra uppercase ${colorClass}`} data-text={title}
          style={{ fontSize: '10px', letterSpacing: '0.2em' }}>
          <span aria-hidden="true" className="mr-2">{icon}</span>{title}
        </h3>
        <span className="font-mono text-cp-muted" style={{ fontSize: '8px', letterSpacing: '0.1em' }}>{subtitle}</span>
        <span className="font-mono text-cp-muted opacity-50 ml-auto" style={{ fontSize: '9px' }}>{recipes.length}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {recipes.map((recipe) => (
          <RecipeCard key={recipe.id} recipe={recipe} onOpen={onOpen} onDelete={onDelete} />
        ))}
      </div>
    </div>
  )
}

function RecipeCard({ recipe, onOpen, onDelete }: {
  recipe: RecipeWithScore; onOpen: (r: Recipe) => void; onDelete: (id: number) => void
}): JSX.Element {
  const [confirmDelete, setConfirmDelete] = useState(false)

  let ingredients: Array<{ name: string; quantity: number; unit: string }> = []
  try { ingredients = JSON.parse(recipe.ingredients_json) } catch { /* empty */ }

  return (
    <div className="bg-panel border border-cp-cyan/20 cp-panel hud-panel p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <button onClick={() => onOpen(recipe)}
          className="text-cp-primary font-medium leading-snug text-left hover:text-cp-cyan transition-colors font-rajdhani">
          {recipe.name}
        </button>
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          {recipe.inMealPlan && (
            <span className="font-chakra uppercase bg-cp-yellow/10 text-cp-yellow border border-cp-yellow/30 px-1.5 py-0.5"
              style={{ fontSize: '8px', letterSpacing: '0.1em', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}>
              SCHEDULED
            </span>
          )}
          {recipe.tags && (
            <span className="font-chakra uppercase text-cp-muted bg-cp-muted/10 border border-cp-muted/20 px-1.5 py-0.5"
              style={{ fontSize: '8px', letterSpacing: '0.1em', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}>
              {recipe.tags}
            </span>
          )}
        </div>
      </div>

      <p className="font-mono text-cp-muted" style={{ fontSize: '10px' }}>
        {ingredients.length} ASSET{ingredients.length !== 1 ? 'S' : ''}
        {recipe.missing > 0 && <span className="text-cp-yellow ml-1">({recipe.missing} MISSING)</span>}
        {recipe.times_cooked > 0 && <span className="ml-1 opacity-60">· EXEC ×{recipe.times_cooked}</span>}
      </p>

      <div className="flex items-center gap-3 mt-auto pt-1">
        <button onClick={() => onOpen(recipe)}
          className="font-chakra uppercase text-cp-muted hover:text-cp-cyan transition-colors"
          style={{ fontSize: '9px', letterSpacing: '0.15em' }}>
          EXPAND
        </button>

        <div className="ml-auto">
          {confirmDelete ? (
            <div className="flex items-center gap-1.5"
              style={{ background: 'rgba(196,28,28,0.07)', border: '1px solid rgba(196,28,28,0.28)', padding: '3px 8px' }}>
              <span className="font-mono text-cp-muted/60" style={{ fontSize: '9px' }}>PURGE?</span>
              <button onClick={() => onDelete(recipe.id)}
                className="font-chakra uppercase text-cp-magenta hover:opacity-70 transition-opacity"
                style={{ fontSize: '9px', letterSpacing: '0.1em' }}>YES</button>
              <span className="text-cp-muted/25" style={{ fontSize: '10px' }}>·</span>
              <button onClick={() => setConfirmDelete(false)}
                className="font-chakra uppercase text-cp-muted hover:text-cp-primary transition-colors"
                style={{ fontSize: '9px' }}>NO</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)}
              className="text-cp-muted/35 hover:text-cp-magenta transition-colors" title="Purge protocol">
              <TrashIcon />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function AddRecipeModal({ onClose, onAdd, onToast }: {
  onClose: () => void
  onAdd: (body: { name: string; instructions: string; tags?: string }) => Promise<void>
  onToast?: (msg: string, ok?: boolean) => void
}): JSX.Element {
  const [name, setName]               = useState('')
  const [instructions, setInstructions] = useState('')
  const [tags, setTags]               = useState('')
  const [saving, setSaving]           = useState(false)
  const [error, setError]             = useState('')

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || !instructions.trim()) return
    setSaving(true); setError('')
    try {
      await onAdd({ name: name.trim(), instructions: instructions.trim(), ...(tags.trim() ? { tags: tags.trim() } : {}) })
      onToast?.(`PROTOCOL REGISTERED — ${name.trim().toUpperCase()}`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register protocol')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel p-6 w-full max-w-md">
        <h2 className="glitch-title font-chakra uppercase text-cp-yellow mb-5"
          data-text="REGISTER PROTOCOL" style={{ fontSize: '11px', letterSpacing: '0.22em' }}>
          REGISTER PROTOCOL
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>PROTOCOL NAME *</label>
            <input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pasta carbonara" className={inputCls} />
          </div>
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>EXECUTION SEQUENCE *</label>
            <textarea required rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)}
              placeholder="Step-by-step instructions…"
              className="w-full bg-void border border-cp-cyan/25 px-3 py-2 text-sm text-cp-primary placeholder-cp-muted/50 focus:outline-none focus:border-cp-yellow focus:ring-1 focus:ring-cp-yellow resize-none font-rajdhani"
              style={{ borderRadius: 0 }} />
          </div>
          <div>
            <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>TAGS (OPTIONAL)</label>
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Italian, quick…" className={inputCls} />
          </div>
          {error && <p className="text-cp-magenta font-mono" style={{ fontSize: '10px' }}>[ERR] {error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={saving} className="btn-primary flex-1 px-4 py-2">
              <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
                {saving ? 'REGISTERING…' : 'REGISTER'}
              </span>
            </button>
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>ABORT</button>
          </div>
        </form>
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
  'w-full bg-void border border-cp-cyan/25 px-3 py-2 text-sm text-cp-primary placeholder-cp-muted/50 focus:outline-none focus:border-cp-yellow focus:ring-1 focus:ring-cp-yellow font-mono'
