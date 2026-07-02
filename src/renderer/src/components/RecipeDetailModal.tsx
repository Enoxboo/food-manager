import { useEffect } from 'react'
import type { Recipe, Ingredient } from '../../../../shared/types'

interface RecipeIngredient {
  name: string
  quantity: number
  unit: string
  have?: boolean
}

interface Props {
  recipe: Recipe
  inventory?: Ingredient[]
  onClose: () => void
}

export default function RecipeDetailModal({ recipe, inventory, onClose }: Props): JSX.Element {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const ingredients: RecipeIngredient[] = (() => {
    try {
      return JSON.parse(recipe.ingredients_json) as RecipeIngredient[]
    } catch {
      return []
    }
  })()

  const enriched = ingredients.map((ing) => {
    if (ing.have !== undefined) return ing
    if (!inventory) return ing
    const inFridge = inventory.some(
      (inv) => inv.name.toLowerCase() === ing.name.toLowerCase() && inv.quantity > 0
    )
    return { ...ing, have: inFridge }
  })

  const haveCount = enriched.filter((i) => i.have !== false).length
  const missingCount = enriched.filter((i) => i.have === false).length

  return (
    <div
      className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel w-full max-w-lg max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 flex items-start justify-between gap-4 flex-none" style={{ borderBottom: '1px solid rgba(200,138,12,0.12)' }}>
          <div className="min-w-0">
            <div
              className="font-mono text-cp-muted mb-1"
              style={{ fontSize: '8px', letterSpacing: '0.15em' }}
            >
              SYNTHESIS PROTOCOL
            </div>
            <h2
              className="glitch-title text-cp-primary font-semibold leading-snug font-rajdhani text-lg"
              data-text={recipe.name}
            >
              {recipe.name}
            </h2>
            <div className="flex items-center gap-3 mt-1">
              {recipe.tags && (
                <span
                  className="font-chakra uppercase text-cp-muted bg-cp-muted/10 border border-cp-muted/25 px-1.5 py-0.5"
                  style={{ fontSize: '8px', letterSpacing: '0.1em' }}
                >
                  {recipe.tags}
                </span>
              )}
              {recipe.times_cooked > 0 && (
                <span className="font-mono text-cp-muted" style={{ fontSize: '9px' }}>
                  EXEC ×{recipe.times_cooked}
                </span>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex-shrink-0 text-cp-muted hover:text-cp-primary transition-colors mt-0.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cp-yellow"
          >
            <XIcon />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {enriched.length > 0 && (
            <div className="flex items-center gap-3 font-mono" style={{ fontSize: '10px' }}>
              {missingCount === 0 ? (
                <span className="text-cp-cyan">● ALL ASSETS AVAILABLE</span>
              ) : (
                <>
                  <span className="text-cp-cyan">● {haveCount} AVAILABLE</span>
                  <span className="text-cp-muted/40">·</span>
                  <span className="text-cp-yellow">◆ {missingCount} MISSING</span>
                </>
              )}
            </div>
          )}

          {enriched.length > 0 && (
            <div>
              <p
                className="font-chakra uppercase text-cp-muted mb-2"
                style={{ fontSize: '9px', letterSpacing: '0.2em' }}
              >
                ASSET MANIFEST
              </p>
              <div className="flex flex-wrap gap-1.5">
                {enriched.map((ing, i) => (
                  <span
                    key={i}
                    className={`font-rajdhani px-2 py-1 border ${
                      ing.have === false
                        ? 'bg-cp-yellow/8 text-cp-yellow border-cp-yellow/30'
                        : 'bg-cp-cyan/8 text-cp-cyan border-cp-cyan/25'
                    }`}
                    style={{ fontSize: '12px', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}
                  >
                    {ing.quantity} {ing.unit} {ing.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <p
              className="font-chakra uppercase text-cp-muted mb-2"
              style={{ fontSize: '9px', letterSpacing: '0.2em' }}
            >
              EXECUTION SEQUENCE
            </p>
            <p className="text-sm text-cp-primary leading-relaxed whitespace-pre-wrap font-rajdhani">
              {recipe.instructions}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function XIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}
