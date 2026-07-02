import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import type { Ingredient, MealPlan, ProposedAction } from '../../shared/types'
import { api, type UpdateIngredientBody, type CreateIngredientBody } from './api'
import IngredientCard from './components/IngredientCard'
import AddIngredientModal from './components/AddIngredientModal'
import CommandBar from './components/CommandBar'
import ReviewScreen from './components/ReviewScreen'
import RecipesView from './views/RecipesView'
import MealPlanView from './views/MealPlanView'
import ShoppingListView from './views/ShoppingListView'
import JournalView from './views/JournalView'
import BootScreen from './components/BootScreen'

type CommandPhase = 'idle' | 'submitting' | 'reviewing' | 'confirming'
type View = 'fridge' | 'recipes' | 'mealplan' | 'shopping' | 'journal'

const NAV_ITEMS: { view: View; code: string; label: string[]; key: string }[] = [
  { view: 'fridge',   code: '[01]', label: ['ASSET', 'MANIFEST'],     key: '1' },
  { view: 'recipes',  code: '[02]', label: ['SYNTHESIS', 'PROTOCOLS'], key: '2' },
  { view: 'mealplan', code: '[03]', label: ['SUSTENANCE', 'SCHEDULE'], key: '3' },
  { view: 'shopping', code: '[04]', label: ['PROCUREMENT', 'QUEUE'],   key: '4' },
  { view: 'journal',  code: '[05]', label: ['INTAKE', 'LOG'],          key: '5' },
]

// ── Toast ─────────────────────────────────────────────────────────────────────
interface ToastItem { id: number; msg: string; ok: boolean }

function Toasts({ items }: { items: ToastItem[] }): JSX.Element {
  return (
    <div
      className="fixed bottom-20 right-5 z-[9998] flex flex-col-reverse gap-2 pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {items.map((t) => (
        <div
          key={t.id}
          className="toast-item"
          style={{
            borderColor: t.ok ? 'rgba(200,138,12,0.55)' : 'rgba(196,28,28,0.55)',
            color:        t.ok ? '#C88A0C'               : '#C41C1C',
          }}
        >
          {t.ok ? '◆ ' : '● '}{t.msg}
        </div>
      ))}
    </div>
  )
}

// ── Pre-generated data stream columns ─────────────────────────────────────────
function genStreamCol(seed: number): string {
  const chars = '0123456789ABCDEF'
  const rows: string[] = []
  let n = seed * 7919
  for (let i = 0; i < 64; i++) {
    n = (n * 1664525 + 1013904223) & 0xffffffff
    const a = ((n >>> 0) % 16)
    n = (n * 1664525 + 1013904223) & 0xffffffff
    const b = ((n >>> 0) % 16)
    n = (n * 1664525 + 1013904223) & 0xffffffff
    const c = ((n >>> 0) % 16)
    n = (n * 1664525 + 1013904223) & 0xffffffff
    const d = ((n >>> 0) % 16)
    rows.push(chars[a] + chars[b] + chars[c] + chars[d])
  }
  return rows.join('\n')
}

// ── Background layer ──────────────────────────────────────────────────────────
function BackgroundLayer(): JSX.Element {
  const cols = useMemo(() => [
    { left: '18%', dur: 14, delay: -2  },
    { left: '36%', dur: 20, delay: -8  },
    { left: '54%', dur: 11, delay: -5  },
    { left: '72%', dur: 17, delay: -14 },
    { left: '88%', dur: 23, delay: -1  },
  ], [])
  const texts = useMemo(() => cols.map((_, i) => genStreamCol(i + 1)), [cols])

  return (
    <>
      <div className="bg-paper-grain" aria-hidden="true" />
      <div className="bg-ink-layer" aria-hidden="true">
        <div className="ink-blot" /><div className="ink-blot" /><div className="ink-blot" />
        <div className="ink-blot" /><div className="ink-blot" /><div className="ink-blot" />
      </div>
      <div className="data-stream-layer" aria-hidden="true">
        {cols.map((col, i) => (
          <div key={i} className="data-stream-col"
            style={{ left: col.left, animationDuration: `${col.dur}s`, animationDelay: `${col.delay}s` }}>
            {texts[i]}
          </div>
        ))}
      </div>
      <div className="bg-vignette" aria-hidden="true" />
      <svg aria-hidden="true" viewBox="0 0 260 180" fill="none"
        style={{ position: 'fixed', top: '8vh', right: '3vw', width: '180px', opacity: 0.07, pointerEvents: 'none', zIndex: 0 }}>
        <ellipse cx="130" cy="90" rx="120" ry="72" fill="#C41C1C" />
        <ellipse cx="60"  cy="150" rx="45"  ry="30" fill="#C41C1C" />
        <ellipse cx="210" cy="40"  rx="38"  ry="26" fill="#C41C1C" />
        <circle cx="18"  cy="60"  r="14" fill="#C41C1C" />
        <circle cx="240" cy="160" r="10" fill="#C41C1C" />
        <circle cx="170" cy="168" r="16" fill="#C41C1C" />
        <circle cx="12"  cy="140" r="8"  fill="#C41C1C" />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 180 130" fill="none"
        style={{ position: 'fixed', bottom: '12vh', left: '200px', width: '120px', opacity: 0.055, pointerEvents: 'none', zIndex: 0 }}>
        <ellipse cx="90"  cy="65"  rx="82" ry="54" fill="#C41C1C" />
        <circle cx="20"  cy="110" r="18" fill="#C41C1C" />
        <circle cx="160" cy="18"  r="12" fill="#C41C1C" />
        <ellipse cx="150" cy="100" rx="28" ry="18" fill="#C41C1C" />
      </svg>
    </>
  )
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
function Sidebar({
  view, onNav, apiOk, inReview, glitchTab, onGlitchEnd, expiringCount, shoppingCount,
}: {
  view: View; onNav: (v: View) => void; apiOk: boolean | null
  inReview: boolean; glitchTab: View | null; onGlitchEnd: (v: View) => void
  expiringCount: number; shoppingCount: number
}): JSX.Element {
  const netColor = apiOk === null ? '#6A6055' : apiOk ? '#C88A0C' : '#C41C1C'
  const netLabel = apiOk === null ? 'LINKING…'  : apiOk ? 'ACTIVE'   : 'SEVERED'
  const netBlink = apiOk === true ? 'data-readout' : ''

  const badgeFor: Partial<Record<View, number>> = {
    fridge:   expiringCount,
    shopping: shoppingCount,
  }

  return (
    <aside className="sidebar flex-none flex flex-col relative z-10" style={{ width: '168px', minHeight: 0 }}>
      {/* Logo */}
      <div className="sidebar-logo">
        <div className="glitch-title font-chakra font-bold uppercase text-blood-red"
          data-text="NUTRIENT CACHE"
          style={{ fontSize: '11px', letterSpacing: '0.18em', lineHeight: 1.3 }}>
          NUTRIENT CACHE
        </div>
        <div className="font-mono text-cp-muted mt-0.5" style={{ fontSize: '8px', letterSpacing: '0.15em' }}>// SYS v2.7.1</div>
        <div className="mt-1.5" style={{ height: '1px', background: 'rgba(196,28,28,0.3)' }} />
      </div>

      {/* Keyboard hint */}
      <div className="px-4 py-1.5" style={{ borderBottom: '1px solid rgba(238,232,223,0.03)' }}>
        <p className="font-mono text-cp-muted/35" style={{ fontSize: '7px', letterSpacing: '0.08em' }}>KEYS 1–5 TO NAVIGATE · ESC TO ABORT</p>
      </div>

      {/* Nav */}
      <nav className="flex-1 flex flex-col overflow-y-auto" aria-label="Module navigation">
        {!inReview && NAV_ITEMS.map((item) => {
          const badge = badgeFor[item.view] ?? 0
          return (
            <button
              key={item.view}
              onClick={() => onNav(item.view)}
              onAnimationEnd={() => onGlitchEnd(item.view)}
              className={['sidebar-nav-btn', view === item.view ? 'active' : '', glitchTab === item.view ? 'nav-glitch' : ''].join(' ')}
              aria-current={view === item.view ? 'page' : undefined}
            >
              <div className="font-mono mb-0.5"
                style={{ fontSize: '8px', color: view === item.view ? 'rgba(196,28,28,0.9)' : 'rgba(106,96,85,0.6)', letterSpacing: '0.12em' }}>
                {item.code}
              </div>
              {item.label.map((line, j) => (
                <div key={j} className="font-chakra font-semibold uppercase"
                  style={{ fontSize: '10px', letterSpacing: '0.15em', lineHeight: 1.25, color: view === item.view ? '#EEE8DF' : '#6A6055' }}>
                  {line}
                </div>
              ))}
              {badge > 0 && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-blood-red"
                  style={{ fontSize: '8px', background: 'rgba(196,28,28,0.15)', border: '1px solid rgba(196,28,28,0.3)', padding: '0 4px', lineHeight: '14px' }}>
                  {badge > 9 ? '9+' : badge}
                </div>
              )}
            </button>
          )
        })}

        {inReview && (
          <div className="px-4 py-4">
            <div className="font-mono text-blood-red" style={{ fontSize: '8px', letterSpacing: '0.12em' }}>[!!]</div>
            <div className="font-chakra font-semibold uppercase text-cp-primary mt-0.5" style={{ fontSize: '10px', letterSpacing: '0.15em', lineHeight: 1.25 }}>PENDING</div>
            <div className="font-chakra font-semibold uppercase text-cp-primary" style={{ fontSize: '10px', letterSpacing: '0.15em', lineHeight: 1.25 }}>COMMIT</div>
          </div>
        )}
      </nav>

      {/* Footer */}
      <div className="flex-none px-4 py-3 flex flex-col gap-1" style={{ borderTop: '1px solid rgba(238,232,223,0.05)' }}>
        <div className="font-mono" style={{ fontSize: '7px', color: 'rgba(106,96,85,0.5)', letterSpacing: '0.1em' }}>JARVIS MODULE 01</div>
        <div className="flex items-center gap-1.5">
          <span style={{ display: 'inline-block', width: '5px', height: '5px', background: netColor, clipPath: 'polygon(50% 0%,100% 50%,50% 100%,0% 50%)', flexShrink: 0 }} />
          <span className={`font-mono ${netBlink}`} style={{ fontSize: '8px', color: netColor, letterSpacing: '0.08em' }}>NETLINK: {netLabel}</span>
        </div>
      </div>
    </aside>
  )
}

// ── Main app ──────────────────────────────────────────────────────────────────
export default function App(): JSX.Element {
  const [bootDone, setBootDone] = useState(false)

  const [apiOk, setApiOk] = useState<boolean | null>(null)
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [showAdd, setShowAdd] = useState(false)

  const [view, setView] = useState<View>('fridge')
  const [glitchTab, setGlitchTab] = useState<View | null>(null)
  const [confirmCount, setConfirmCount] = useState(0)
  const [showWipeOverlay, setShowWipeOverlay] = useState(false)
  const transitionTimers = useRef<ReturnType<typeof setTimeout>[]>([])

  const [commandPhase, setCommandPhase] = useState<CommandPhase>('idle')
  const [proposedActions, setProposedActions] = useState<ProposedAction[]>([])
  const [commandError, setCommandError] = useState('')
  const [commandInfo, setCommandInfo] = useState('')

  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [shoppingPendingCount, setShoppingPendingCount] = useState(0)

  const cookingEntryRef = useRef<MealPlan | null>(null)
  const ingredientsRef  = useRef<Ingredient[]>([])
  ingredientsRef.current = ingredients

  const addToast = useCallback((msg: string, ok = true) => {
    const id = Date.now()
    setToasts((prev) => [...prev, { id, msg, ok }])
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 2800)
  }, [])

  const loadIngredients = useCallback(async () => {
    try {
      const { ingredients: rows } = await api.getIngredients()
      setIngredients(rows)
      setLoadError('')
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load asset manifest')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    api.health().then(({ ok }) => setApiOk(ok)).catch(() => setApiOk(false))
    loadIngredients()
    return () => { transitionTimers.current.forEach(clearTimeout) }
  }, [loadIngredients])

  // Shopping badge — refresh whenever a confirm happens
  useEffect(() => {
    api.getShoppingList()
      .then(({ items }) => setShoppingPendingCount(items.filter((i) => !i.checked).length))
      .catch(() => {})
  }, [confirmCount])

  const expiringCount = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    return ingredients.filter((ing) => {
      if (!ing.expiration_date || ing.quantity === 0) return false
      const [y, m, d] = ing.expiration_date.split('-').map(Number)
      const diff = Math.ceil((new Date(y, m - 1, d).getTime() - today.getTime()) / 86_400_000)
      return diff >= 0 && diff <= 3
    }).length
  }, [ingredients])

  const handleAdd = useCallback(
    async (body: CreateIngredientBody) => {
      await api.createIngredient(body)
      await loadIngredients()
      addToast(`INJECTED — ${body.name.toUpperCase()}`)
    },
    [loadIngredients, addToast]
  )
  const handleUpdate = useCallback(
    async (id: number, body: UpdateIngredientBody) => {
      await api.updateIngredient(id, body)
      await loadIngredients()
      addToast(`PATCHED — ${(body.name ?? '').toUpperCase()}`)
    },
    [loadIngredients, addToast]
  )
  const handleDelete = useCallback(
    async (id: number) => {
      const ing = ingredientsRef.current.find((i) => i.id === id)
      await api.deleteIngredient(id)
      await loadIngredients()
      addToast(ing ? `PURGED — ${ing.name.toUpperCase()}` : 'ASSET PURGED')
    },
    [loadIngredients, addToast]
  )

  const handleCommand = useCallback(async (text: string) => {
    setCommandError(''); setCommandInfo(''); setCommandPhase('submitting')
    try {
      const { actions, noOp, message, shopUrgency } = await api.submitCommand(text)
      if (noOp) { setCommandInfo(message ?? noOp ?? 'No fridge command detected.'); setCommandPhase('idle'); return }
      if (shopUrgency) {
        const label = shopUrgency.verdict === 'urgent' ? 'URGENT' : shopUrgency.verdict === 'soon' ? 'SOON' : 'NOMINAL'
        setCommandInfo(`[${label}] ${shopUrgency.justification}`)
        setCommandPhase('idle'); return
      }
      if (actions.length === 0) { setCommandError(message ?? 'No action resolved — rephrase query.'); setCommandPhase('idle'); return }
      setProposedActions(actions); setCommandPhase('reviewing')
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Query failed — link error')
      setCommandPhase('idle')
    }
  }, [])

  const handleCookRequest = useCallback((entry: MealPlan) => {
    cookingEntryRef.current = entry
    const description = entry.free_text ?? `${entry.meal_slot.charAt(0).toUpperCase()}${entry.meal_slot.slice(1)}`
    const action: ProposedAction = { tool: 'log_meal', input: { description, estimated_calories: 0, ingredients_used: [] } }
    setCommandError(''); setCommandInfo(''); setProposedActions([action]); setCommandPhase('reviewing')
  }, [])

  const handleConfirm = useCallback(async (editedActions: ProposedAction[]) => {
    setCommandPhase('confirming'); setCommandError('')
    try {
      const { updatedIngredients } = await api.confirmActions(editedActions)
      setIngredients(updatedIngredients); setProposedActions([])
      const cookingEntry = cookingEntryRef.current
      if (cookingEntry !== null) {
        cookingEntryRef.current = null
        try { await api.cookMealPlanEntry(cookingEntry.id) } catch { /* non-fatal */ }
      }
      setCommandPhase('idle'); setConfirmCount((n) => n + 1)
      addToast('COMMIT SUCCESSFUL')
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Commit failed — write error')
      setCommandPhase('reviewing')
    }
  }, [addToast])

  const handleCancelReview = useCallback(() => {
    cookingEntryRef.current = null
    setProposedActions([]); setCommandError(''); setCommandInfo(''); setCommandPhase('idle')
  }, [])

  const handleNavClick = useCallback((v: View) => {
    if (v === view) return
    setGlitchTab(v); setShowWipeOverlay(true)
    const t1 = setTimeout(() => setView(v), 200)
    const t2 = setTimeout(() => setShowWipeOverlay(false), 440)
    transitionTimers.current = [t1, t2]
  }, [view])

  const inReview = commandPhase === 'reviewing' || commandPhase === 'confirming'

  // Global keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' && inReview) { handleCancelReview(); return }
      if (inReview) return
      const navMap: Record<string, View> = { '1': 'fridge', '2': 'recipes', '3': 'mealplan', '4': 'shopping', '5': 'journal' }
      if (navMap[e.key]) handleNavClick(navMap[e.key])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inReview, handleCancelReview, handleNavClick])

  if (!bootDone) return <BootScreen onDone={() => setBootDone(true)} />

  return (
    <div className="flex h-screen bg-void text-cp-primary overflow-hidden">
      <BackgroundLayer />
      {showWipeOverlay && <div className="paper-wipe-overlay" aria-hidden="true" />}
      <Toasts items={toasts} />

      <Sidebar
        view={view} onNav={handleNavClick} apiOk={apiOk} inReview={inReview}
        glitchTab={glitchTab} onGlitchEnd={(v) => setGlitchTab((g) => (g === v ? null : g))}
        expiringCount={expiringCount} shoppingCount={shoppingPendingCount}
      />

      <div className="flex-1 flex flex-col overflow-hidden min-w-0 relative z-10">
        {inReview ? (
          <ReviewScreen
            actions={proposedActions} ingredients={ingredients}
            onConfirm={handleConfirm} onCancel={handleCancelReview}
            confirming={commandPhase === 'confirming'}
          />
        ) : (
          <div key={view} className="flex-1 flex flex-col overflow-hidden view-enter">
            {view === 'fridge' ? (
              <FridgeView
                loading={loading} loadError={loadError} ingredients={ingredients}
                onAdd={handleAdd} onUpdate={handleUpdate} onDelete={handleDelete}
                showAdd={showAdd} setShowAdd={setShowAdd}
              />
            ) : view === 'recipes' ? (
              <RecipesView refreshKey={confirmCount} ingredients={ingredients} onToast={addToast} />
            ) : view === 'mealplan' ? (
              <MealPlanView refreshKey={confirmCount} onCookRequest={handleCookRequest} onToast={addToast} />
            ) : view === 'shopping' ? (
              <ShoppingListView
                refreshKey={confirmCount} onIngredientsChange={setIngredients}
                onAddIngredient={handleAdd} onToast={addToast}
                onShoppingCountChange={setShoppingPendingCount}
              />
            ) : (
              <JournalView refreshKey={confirmCount} ingredients={ingredients} onInventoryChanged={loadIngredients} onToast={addToast} />
            )}
          </div>
        )}

        {!inReview && (
          <CommandBar onSubmit={handleCommand} loading={commandPhase === 'submitting'} error={commandError} info={commandInfo} />
        )}
      </div>
    </div>
  )
}

// ── Fridge view ───────────────────────────────────────────────────────────────
function FridgeView({
  loading, loadError, ingredients, onAdd, onUpdate, onDelete, showAdd, setShowAdd,
}: {
  loading: boolean; loadError: string; ingredients: Ingredient[]
  onAdd: (body: CreateIngredientBody) => Promise<void>
  onUpdate: (id: number, body: UpdateIngredientBody) => Promise<void>
  onDelete: (id: number) => Promise<void>
  showAdd: boolean; setShowAdd: (v: boolean) => void
}): JSX.Element {
  const [search, setSearch] = useState('')

  const lower = search.toLowerCase().trim()
  const filtered = lower
    ? ingredients.filter((i) =>
        i.name.toLowerCase().includes(lower) || i.category?.toLowerCase().includes(lower)
      )
    : ingredients

  const grouped: Record<string, Ingredient[]> | null = lower
    ? null
    : ingredients.reduce<Record<string, Ingredient[]>>((acc, ing) => {
        const cat = (ing.category ?? 'MISC').toUpperCase()
        if (!acc[cat]) acc[cat] = []
        acc[cat].push(ing)
        return acc
      }, {})

  return (
    <main className="flex-1 overflow-y-auto px-6 py-5">
      <div className="flex items-center gap-4 mb-5 flex-wrap">
        <p className="data-readout text-xs flex-shrink-0">
          {loading ? 'SCANNING CACHE…' : loadError ? '' : lower
            ? `${filtered.length} / ${ingredients.length} ASSETS`
            : `${ingredients.length} ASSET${ingredients.length !== 1 ? 'S' : ''} IN CACHE`}
        </p>

        {!loading && !loadError && ingredients.length > 0 && (
          <div className="flex items-center gap-2 flex-1 max-w-xs">
            <span className="font-mono text-cp-muted/60 flex-shrink-0" style={{ fontSize: '9px', letterSpacing: '0.08em' }}>FILTER:</span>
            <div className="relative flex-1">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search assets…"
                className="w-full bg-transparent border-b border-cp-muted/25 focus:border-cp-yellow focus:outline-none text-cp-primary font-mono py-0.5 pr-5"
                style={{ fontSize: '11px' }}
              />
              {search && (
                <button onClick={() => setSearch('')} aria-label="Clear search"
                  className="absolute right-0 top-0 bottom-0 text-cp-muted/50 hover:text-cp-primary transition-colors">
                  <XSmallIcon />
                </button>
              )}
            </div>
          </div>
        )}

        <button onClick={() => setShowAdd(true)} className="btn-primary px-4 py-1.5 text-xs ml-auto flex-shrink-0">
          + INJECT ASSET
        </button>
      </div>

      {loadError && <p className="text-cp-magenta text-sm mb-4 font-mono">[ERR] {loadError}</p>}

      {!loading && !loadError && ingredients.length === 0 && <EmptyState onAdd={() => setShowAdd(true)} />}

      {!loading && !loadError && lower && filtered.length === 0 && (
        <p className="font-mono text-cp-muted text-center py-16 uppercase tracking-widest" style={{ fontSize: '11px' }}>
          NO ASSETS MATCH — REFINE QUERY
        </p>
      )}

      {/* Grouped view */}
      {!loading && !loadError && grouped && !lower && (
        <div className="space-y-8">
          {Object.entries(grouped)
            .sort(([a], [b]) => a === 'MISC' ? 1 : b === 'MISC' ? -1 : a.localeCompare(b))
            .map(([cat, items]) => (
              <div key={cat}>
                <div className="flex items-center gap-3 mb-3">
                  <span className="font-chakra uppercase text-cp-muted" style={{ fontSize: '9px', letterSpacing: '0.22em' }}>{cat}</span>
                  <span className="font-mono text-cp-muted/40" style={{ fontSize: '8px' }}>{items.length}</span>
                  <div className="flex-1" style={{ height: '1px', background: 'rgba(106,96,85,0.12)' }} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {items.map((ing, idx) => (
                    <div key={ing.id} style={{ transform: idx % 3 === 1 ? 'rotate(-0.4deg)' : idx % 3 === 2 ? 'rotate(0.3deg)' : 'none' }}>
                      <IngredientCard ingredient={ing} onUpdate={onUpdate} onDelete={onDelete} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Flat search results */}
      {!loading && !loadError && lower && filtered.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((ing, idx) => (
            <div key={ing.id} style={{ transform: idx % 3 === 1 ? 'rotate(-0.4deg)' : idx % 3 === 2 ? 'rotate(0.3deg)' : 'none' }}>
              <IngredientCard ingredient={ing} onUpdate={onUpdate} onDelete={onDelete} />
            </div>
          ))}
        </div>
      )}

      {showAdd && <AddIngredientModal onClose={() => setShowAdd(false)} onAdd={onAdd} />}
    </main>
  )
}

function EmptyState({ onAdd }: { onAdd: () => void }): JSX.Element {
  return (
    <div className="halftone-bg flex flex-col items-center justify-center py-24 gap-4 text-center">
      <div className="text-4xl select-none opacity-20 text-blood-red" style={{ fontFamily: 'monospace' }}>◈</div>
      <p className="text-cp-muted text-sm font-mono tracking-widest uppercase">ASSET MANIFEST: EMPTY</p>
      <p className="text-cp-muted/40 text-xs font-mono">No consumables in cache</p>
      <button onClick={onAdd} className="text-cp-cyan hover:text-cp-primary text-xs font-chakra uppercase tracking-widest transition-colors mt-1" style={{ letterSpacing: '0.2em' }}>
        → Inject first asset
      </button>
    </div>
  )
}

function XSmallIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}
