import { useState } from 'react'
import type {
  ProposedAction,
  Ingredient,
  Recipe,
  AddIngredientsInput,
  LogMealInput,
  SuggestRecipesInput,
  GenerateMealPlanInput,
  GenerateShoppingListInput,
} from '../../../../shared/types'
import RecipeDetailModal from './RecipeDetailModal'

// ── Editable state types ──────────────────────────────────────────────────────

interface EditableAddItem {
  name: string
  quantity: string
  unit: string
  category: string
  expiration_date: string
}

interface EditableIngUsed {
  ingredient_id: number
  ingredient_name: string
  ingredient_unit: string
  quantity_consumed: string
}

interface EditableRecipeItem {
  recipe_id?: number
  name: string
  ingredients: Array<{ name: string; quantity: number; unit: string; have: boolean }>
  missing: string[]
  instructions_summary: string
  saveToBook: boolean
}

interface EditableMealPlanEntry {
  date: string
  meal_slot: 'breakfast' | 'lunch' | 'dinner'
  recipe_name: string
  free_text: string
}

interface EditableShoppingItem {
  item_name: string
  quantity: string
  reason: 'low_stock' | 'meal_plan'
}

type EditableAction =
  | { tool: 'add_ingredients'; items: EditableAddItem[] }
  | {
      tool: 'log_meal'
      description: string
      estimated_calories: string
      ingredients_used: EditableIngUsed[]
    }
  | { tool: 'suggest_recipes'; recipes: EditableRecipeItem[] }
  | { tool: 'generate_meal_plan'; plan: EditableMealPlanEntry[] }
  | { tool: 'generate_shopping_list'; items: EditableShoppingItem[] }

// ── Conversion helpers ────────────────────────────────────────────────────────

function toEditable(action: ProposedAction, ingredients: Ingredient[]): EditableAction {
  if (action.tool === 'add_ingredients') {
    const input = action.input as unknown as AddIngredientsInput
    return {
      tool: 'add_ingredients',
      items: input.items.map((item) => ({
        name: item.name,
        quantity: String(item.quantity),
        unit: item.unit,
        category: item.category ?? '',
        expiration_date: item.expiration_date ?? '',
      })),
    }
  }

  if (action.tool === 'log_meal') {
    const input = action.input as unknown as LogMealInput
    return {
      tool: 'log_meal',
      description: input.description,
      estimated_calories: String(input.estimated_calories),
      ingredients_used: (input.ingredients_used ?? []).map((u) => {
        const ing = ingredients.find((i) => i.id === u.ingredient_id)
        return {
          ingredient_id: u.ingredient_id,
          ingredient_name: ing?.name ?? `Asset #${u.ingredient_id}`,
          ingredient_unit: ing?.unit ?? '?',
          quantity_consumed: String(u.quantity_consumed),
        }
      }),
    }
  }

  if (action.tool === 'suggest_recipes') {
    const input = action.input as unknown as SuggestRecipesInput
    return {
      tool: 'suggest_recipes',
      recipes: input.recipes.map((r) => ({
        recipe_id: r.recipe_id,
        name: r.name,
        ingredients: r.ingredients ?? [],
        missing: r.missing ?? [],
        instructions_summary: r.instructions_summary ?? '',
        saveToBook: !r.recipe_id,
      })),
    }
  }

  if (action.tool === 'generate_meal_plan') {
    const input = action.input as unknown as GenerateMealPlanInput
    return {
      tool: 'generate_meal_plan',
      plan: input.plan.map((e) => ({
        date: e.date,
        meal_slot: e.meal_slot,
        recipe_name: e.recipe_name ?? '',
        free_text: e.free_text ?? '',
      })),
    }
  }

  const input = action.input as unknown as GenerateShoppingListInput
  return {
    tool: 'generate_shopping_list',
    items: input.items.map((i) => ({ ...i })),
  }
}

function fromEditable(editable: EditableAction): ProposedAction {
  if (editable.tool === 'add_ingredients') {
    return {
      tool: 'add_ingredients',
      input: {
        items: editable.items.map((item) => ({
          name: item.name.trim(),
          quantity: Number(item.quantity),
          unit: item.unit.trim(),
          ...(item.category.trim() ? { category: item.category.trim() } : {}),
          ...(item.expiration_date ? { expiration_date: item.expiration_date } : {}),
        })),
      },
    }
  }

  if (editable.tool === 'log_meal') {
    return {
      tool: 'log_meal',
      input: {
        description: editable.description.trim(),
        estimated_calories: Number(editable.estimated_calories),
        ...(editable.ingredients_used.length > 0
          ? {
              ingredients_used: editable.ingredients_used.map((u) => ({
                ingredient_id: u.ingredient_id,
                quantity_consumed: Number(u.quantity_consumed),
              })),
            }
          : {}),
      },
    }
  }

  if (editable.tool === 'suggest_recipes') {
    return {
      tool: 'suggest_recipes',
      input: {
        recipes: editable.recipes
          .filter((r) => r.saveToBook && !r.recipe_id)
          .map(({ saveToBook: _s, recipe_id: _id, ...rest }) => rest),
      },
    }
  }

  if (editable.tool === 'generate_meal_plan') {
    return {
      tool: 'generate_meal_plan',
      input: {
        plan: editable.plan.map((e) => ({
          date: e.date,
          meal_slot: e.meal_slot,
          ...(e.recipe_name.trim() ? { recipe_name: e.recipe_name.trim() } : {}),
          ...(e.free_text.trim() ? { free_text: e.free_text.trim() } : {}),
        })),
      },
    }
  }

  return {
    tool: 'generate_shopping_list',
    input: {
      items: (editable as Extract<EditableAction, { tool: 'generate_shopping_list' }>).items.map(
        (i) => ({ ...i })
      ),
    },
  }
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  actions: ProposedAction[]
  ingredients: Ingredient[]
  onConfirm: (actions: ProposedAction[]) => void
  onCancel: () => void
  confirming: boolean
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ReviewScreen({
  actions,
  ingredients,
  onConfirm,
  onCancel,
  confirming,
}: Props): JSX.Element {
  const [editables, setEditables] = useState<EditableAction[]>(() =>
    actions.map((a) => toEditable(a, ingredients))
  )

  function handleConfirm() {
    const filtered = editables.filter((e) => {
      if (e.tool === 'add_ingredients') return e.items.length > 0
      if (e.tool === 'generate_meal_plan') return e.plan.length > 0
      if (e.tool === 'generate_shopping_list') return e.items.length > 0
      return true
    })
    if (filtered.length === 0) return
    onConfirm(filtered.map(fromEditable))
  }

  function updateEditable(index: number, next: EditableAction) {
    setEditables((prev) => prev.map((e, i) => (i === index ? next : e)))
  }

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 bg-void">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2
              className="glitch-title font-chakra uppercase text-cp-yellow"
              data-text="PENDING COMMIT"
              style={{ fontSize: '11px', letterSpacing: '0.25em' }}
            >
              PENDING COMMIT
            </h2>
            <p className="font-mono text-cp-muted mt-0.5" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>
              REVIEW AND AUTHORIZE BEFORE WRITING TO DATABASE
            </p>
          </div>
          <div
            className="font-chakra uppercase text-cp-muted border border-cp-muted/20 px-2 py-1"
            style={{ fontSize: '8px', letterSpacing: '0.15em', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}
          >
            AWAITING AUTH
          </div>
        </div>

        {editables.map((editable, i) => (
          <div key={i}>
            {editable.tool === 'add_ingredients' ? (
              <AddIngredientsSection editable={editable} onChange={(next) => updateEditable(i, next)} />
            ) : editable.tool === 'log_meal' ? (
              <LogMealSection editable={editable} onChange={(next) => updateEditable(i, next)} />
            ) : editable.tool === 'suggest_recipes' ? (
              <SuggestRecipesSection editable={editable} onChange={(next) => updateEditable(i, next)} />
            ) : editable.tool === 'generate_meal_plan' ? (
              <GenerateMealPlanSection editable={editable} onChange={(next) => updateEditable(i, next)} />
            ) : (
              <GenerateShoppingListSection editable={editable} onChange={(next) => updateEditable(i, next)} />
            )}
          </div>
        ))}

        <div className="flex items-center gap-3 pt-2">
          <button
            disabled={confirming}
            onClick={handleConfirm}
            className="btn-primary px-6 py-2.5"
          >
            <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '11px' }}>
              {confirming ? 'WRITING…' : 'COMMIT TO SYSTEM'}
            </span>
          </button>
          <button
            disabled={confirming}
            onClick={onCancel}
            className="btn-ghost px-4 py-2.5 disabled:opacity-40 font-chakra uppercase tracking-widest"
            style={{ fontSize: '10px' }}
          >
            ABORT
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Section header helper ─────────────────────────────────────────────────────

function SectionHeader({ label, sub }: { label: string; sub?: string }): JSX.Element {
  return (
    <div className="px-4 py-2.5 border-b border-cp-cyan/10 flex items-center gap-3"
      style={{ background: 'rgba(196,28,28,0.04)' }}>
      <span
        className="font-chakra uppercase text-cp-yellow"
        style={{ fontSize: '9px', letterSpacing: '0.2em' }}
      >
        {label}
      </span>
      {sub && (
        <span className="font-mono text-cp-muted" style={{ fontSize: '9px' }}>
          {sub}
        </span>
      )}
    </div>
  )
}

// ── Add-ingredients section ───────────────────────────────────────────────────

function AddIngredientsSection({
  editable,
  onChange,
}: {
  editable: Extract<EditableAction, { tool: 'add_ingredients' }>
  onChange: (next: Extract<EditableAction, { tool: 'add_ingredients' }>) => void
}): JSX.Element {
  function updateItem(index: number, field: keyof EditableAddItem, value: string) {
    onChange({
      ...editable,
      items: editable.items.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    })
  }

  function removeItem(index: number) {
    onChange({ ...editable, items: editable.items.filter((_, i) => i !== index) })
  }

  return (
    <div className="bg-panel border border-cp-cyan/15 cp-panel-calm overflow-hidden">
      <SectionHeader
        label="INJECT ASSETS"
        sub={`${editable.items.length} item${editable.items.length !== 1 ? 's' : ''} pending`}
      />

      {editable.items.length === 0 ? (
        <p className="px-4 py-4 text-sm text-cp-muted font-mono" style={{ fontSize: '11px' }}>All items removed.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-cp-cyan/10">
              {['ASSET', 'QTY', 'UNIT', 'CATEGORY', 'DEGRADES', ''].map((h) => (
                <th
                  key={h}
                  className="text-left px-3 py-2 font-normal"
                  style={{ fontSize: '8px', fontFamily: '"Chakra Petch",sans-serif', letterSpacing: '0.15em', color: '#6A6055' }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {editable.items.map((item, i) => (
              <tr key={i} className="border-b last:border-0" style={{ borderColor: 'rgba(200,138,12,0.06)' }}>
                <td className="px-3 py-2"><input value={item.name} onChange={(e) => updateItem(i, 'name', e.target.value)} className={cellInput} /></td>
                <td className="px-2 py-2" style={{ width: '64px' }}><input type="number" min={0} step="any" value={item.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} className={cellInput} /></td>
                <td className="px-2 py-2" style={{ width: '72px' }}><input value={item.unit} onChange={(e) => updateItem(i, 'unit', e.target.value)} className={cellInput} /></td>
                <td className="px-2 py-2" style={{ width: '100px' }}><input value={item.category} onChange={(e) => updateItem(i, 'category', e.target.value)} placeholder="—" className={cellInput} /></td>
                <td className="px-2 py-2" style={{ width: '130px' }}><input type="date" value={item.expiration_date} onChange={(e) => updateItem(i, 'expiration_date', e.target.value)} className={cellInput} /></td>
                <td className="pr-3 py-2">
                  <button onClick={() => removeItem(i)} title="Remove" className="text-cp-muted/40 hover:text-cp-magenta transition-colors">
                    <XIcon />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ── Log-meal section ──────────────────────────────────────────────────────────

function LogMealSection({
  editable,
  onChange,
}: {
  editable: Extract<EditableAction, { tool: 'log_meal' }>
  onChange: (next: Extract<EditableAction, { tool: 'log_meal' }>) => void
}): JSX.Element {
  function updateIngUsed(index: number, qty: string) {
    onChange({
      ...editable,
      ingredients_used: editable.ingredients_used.map((u, i) =>
        i === index ? { ...u, quantity_consumed: qty } : u
      ),
    })
  }

  function removeIngUsed(index: number) {
    onChange({
      ...editable,
      ingredients_used: editable.ingredients_used.filter((_, i) => i !== index),
    })
  }

  return (
    <div className="bg-panel border border-cp-cyan/15 cp-panel-calm overflow-hidden">
      <SectionHeader label="REGISTER INTAKE" />

      <div className="px-4 py-4 space-y-4">
        <div>
          <label className="block font-mono text-cp-muted mb-1" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>
            DESCRIPTION
          </label>
          <textarea
            rows={2}
            value={editable.description}
            onChange={(e) => onChange({ ...editable, description: e.target.value })}
            className="w-full bg-void border border-cp-cyan/25 px-3 py-2 text-sm text-cp-primary placeholder-cp-muted/50 focus:outline-none focus:border-cp-yellow focus:ring-1 focus:ring-cp-yellow resize-none font-rajdhani"
            style={{ borderRadius: 0 }}
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="font-mono text-cp-muted whitespace-nowrap" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>
            ENERGY UNITS
          </label>
          <input
            type="number"
            min={0}
            value={editable.estimated_calories}
            onChange={(e) => onChange({ ...editable, estimated_calories: e.target.value })}
            className="w-28 bg-void border border-cp-cyan/25 px-3 py-1.5 text-sm text-cp-primary font-mono focus:outline-none focus:border-cp-yellow focus:ring-1 focus:ring-cp-yellow"
            style={{ borderRadius: 0 }}
          />
          <span className="font-mono text-cp-muted" style={{ fontSize: '9px' }}>kCAL</span>
        </div>

        {editable.ingredients_used.length > 0 && (
          <div>
            <p className="font-mono text-cp-muted mb-2" style={{ fontSize: '9px', letterSpacing: '0.1em' }}>
              ASSETS CONSUMED
            </p>
            <div className="space-y-1.5">
              {editable.ingredients_used.map((u, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-sm text-cp-primary flex-1 min-w-0 truncate font-rajdhani">{u.ingredient_name}</span>
                  <input
                    type="number" min={0} step="any" value={u.quantity_consumed}
                    onChange={(e) => updateIngUsed(i, e.target.value)}
                    className="w-20 bg-void border border-cp-cyan/25 px-2.5 py-1 text-sm text-cp-primary font-mono focus:outline-none focus:border-cp-yellow"
                    style={{ borderRadius: 0 }}
                  />
                  <span className="font-mono text-cp-muted w-8" style={{ fontSize: '9px' }}>{u.ingredient_unit}</span>
                  <button onClick={() => removeIngUsed(i)} title="Remove" className="text-cp-muted/40 hover:text-cp-magenta transition-colors">
                    <XIcon />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Suggest-recipes section ───────────────────────────────────────────────────

function SuggestRecipesSection({
  editable,
  onChange,
}: {
  editable: Extract<EditableAction, { tool: 'suggest_recipes' }>
  onChange: (next: Extract<EditableAction, { tool: 'suggest_recipes' }>) => void
}): JSX.Element {
  const [detailIndex, setDetailIndex] = useState<number | null>(null)

  function toggleSave(index: number) {
    onChange({
      ...editable,
      recipes: editable.recipes.map((r, i) =>
        i === index ? { ...r, saveToBook: !r.saveToBook } : r
      ),
    })
  }

  const newCount = editable.recipes.filter((r) => !r.recipe_id && r.saveToBook).length
  const totalNew = editable.recipes.filter((r) => !r.recipe_id).length

  const detailRecipe =
    detailIndex !== null
      ? ({
          id: 0,
          name: editable.recipes[detailIndex].name,
          ingredients_json: JSON.stringify(editable.recipes[detailIndex].ingredients),
          instructions: editable.recipes[detailIndex].instructions_summary,
          tags: null,
          times_cooked: 0,
          last_cooked_at: null,
          created_at: '',
        } satisfies Recipe)
      : null

  return (
    <>
      <div className="bg-panel border border-cp-cyan/15 cp-panel-calm overflow-hidden">
        <SectionHeader
          label="SYNTHESIS PROPOSALS"
          sub={totalNew > 0 ? `${newCount}/${totalNew} new protocols selected for catalog` : undefined}
        />

        <div className="divide-y" style={{ borderColor: 'rgba(200,138,12,0.06)' }}>
          {editable.recipes.map((recipe, i) => {
            const isExisting = !!recipe.recipe_id
            return (
              <div
                key={i}
                className={`px-4 py-4 ${!isExisting && !recipe.saveToBook ? 'opacity-40' : ''}`}
              >
                <div className="flex items-start gap-3">
                  {isExisting ? (
                    <span
                      className="mt-0.5 flex-shrink-0 font-chakra uppercase border border-cp-cyan/30 px-1.5 py-0.5 bg-cp-cyan/10 text-cp-cyan"
                      style={{ fontSize: '8px', letterSpacing: '0.12em', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}
                    >
                      CATALOGUED
                    </span>
                  ) : (
                    <input
                      type="checkbox"
                      checked={recipe.saveToBook}
                      onChange={() => toggleSave(i)}
                      className="mt-0.5 accent-cp-yellow cursor-pointer flex-shrink-0"
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    {!isExisting ? (
                      <button
                        onClick={() => setDetailIndex(i)}
                        className="text-cp-primary font-medium text-sm text-left hover:text-cp-cyan transition-colors font-rajdhani"
                      >
                        {recipe.name}
                      </button>
                    ) : (
                      <p className="text-cp-primary font-medium text-sm font-rajdhani">{recipe.name}</p>
                    )}

                    {!isExisting && recipe.missing.length > 0 && (
                      <p className="font-mono text-cp-yellow mt-1" style={{ fontSize: '10px' }}>
                        MISSING: {recipe.missing.join(', ')}
                      </p>
                    )}
                    {!isExisting && recipe.missing.length === 0 && (
                      <p className="font-mono text-cp-cyan mt-1" style={{ fontSize: '10px' }}>ALL ASSETS AVAILABLE</p>
                    )}

                    {!isExisting && recipe.ingredients.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {recipe.ingredients.map((ing, j) => (
                          <span
                            key={j}
                            className={`font-rajdhani px-2 py-0.5 border ${
                              ing.have
                                ? 'bg-cp-cyan/8 text-cp-cyan border-cp-cyan/25'
                                : 'bg-cp-yellow/8 text-cp-yellow border-cp-yellow/30'
                            }`}
                            style={{ fontSize: '11px', clipPath: 'polygon(4px 0%,100% 0%,100% calc(100% - 4px),calc(100% - 4px) 100%,0% 100%,0% 4px)' }}
                          >
                            {ing.quantity} {ing.unit} {ing.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {detailRecipe && (
        <RecipeDetailModal recipe={detailRecipe} onClose={() => setDetailIndex(null)} />
      )}
    </>
  )
}

// ── Generate-meal-plan section ────────────────────────────────────────────────

function GenerateMealPlanSection({
  editable,
  onChange,
}: {
  editable: Extract<EditableAction, { tool: 'generate_meal_plan' }>
  onChange: (next: Extract<EditableAction, { tool: 'generate_meal_plan' }>) => void
}): JSX.Element {
  function updateEntry(index: number, field: keyof EditableMealPlanEntry, value: string) {
    onChange({
      ...editable,
      plan: editable.plan.map((e, i) => (i === index ? { ...e, [field]: value } : e)),
    })
  }

  function removeEntry(index: number) {
    onChange({ ...editable, plan: editable.plan.filter((_, i) => i !== index) })
  }

  return (
    <div className="bg-panel border border-cp-cyan/15 cp-panel-calm overflow-hidden">
      <SectionHeader
        label="SUSTENANCE SCHEDULE"
        sub={`${editable.plan.length} meal${editable.plan.length !== 1 ? 's' : ''} queued`}
      />

      {editable.plan.length === 0 ? (
        <p className="px-4 py-4 text-sm text-cp-muted font-mono" style={{ fontSize: '11px' }}>All entries removed.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-cp-cyan/10">
              {['DATE', 'SLOT', 'PROTOCOL', ''].map((h) => (
                <th
                  key={h}
                  className="text-left px-3 py-2 font-normal"
                  style={{ fontSize: '8px', fontFamily: '"Chakra Petch",sans-serif', letterSpacing: '0.15em', color: '#6A6055' }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {editable.plan.map((entry, i) => (
              <tr key={i} className="border-b last:border-0" style={{ borderColor: 'rgba(200,138,12,0.06)' }}>
                <td className="px-3 py-2" style={{ width: '130px' }}>
                  <input type="date" value={entry.date} onChange={(e) => updateEntry(i, 'date', e.target.value)} className={cellInput} />
                </td>
                <td className="px-2 py-2" style={{ width: '110px' }}>
                  <select
                    value={entry.meal_slot}
                    onChange={(e) => updateEntry(i, 'meal_slot', e.target.value)}
                    className="w-full bg-transparent border-0 border-b border-cp-cyan/20 focus:border-cp-yellow focus:outline-none py-0.5 text-cp-primary font-mono"
                    style={{ fontSize: '11px' }}
                  >
                    <option value="breakfast">MORNING</option>
                    <option value="lunch">MIDDAY</option>
                    <option value="dinner">EVENING</option>
                  </select>
                </td>
                <td className="px-2 py-2">
                  <input
                    value={entry.recipe_name || entry.free_text}
                    onChange={(e) => {
                      updateEntry(i, 'recipe_name', e.target.value)
                      updateEntry(i, 'free_text', '')
                    }}
                    placeholder="Protocol name"
                    className={cellInput}
                  />
                </td>
                <td className="pr-3 py-2">
                  <button onClick={() => removeEntry(i)} title="Remove" className="text-cp-muted/40 hover:text-cp-magenta transition-colors">
                    <XIcon />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ── Generate-shopping-list section ────────────────────────────────────────────

function GenerateShoppingListSection({
  editable,
  onChange,
}: {
  editable: Extract<EditableAction, { tool: 'generate_shopping_list' }>
  onChange: (next: Extract<EditableAction, { tool: 'generate_shopping_list' }>) => void
}): JSX.Element {
  function updateItem(index: number, field: keyof EditableShoppingItem, value: string) {
    onChange({
      ...editable,
      items: editable.items.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      ),
    })
  }

  function removeItem(index: number) {
    onChange({ ...editable, items: editable.items.filter((_, i) => i !== index) })
  }

  return (
    <div className="bg-panel border border-cp-cyan/15 cp-panel-calm overflow-hidden">
      <SectionHeader
        label="PROCUREMENT MANIFEST"
        sub={`${editable.items.length} item${editable.items.length !== 1 ? 's' : ''} queued`}
      />

      {editable.items.length === 0 ? (
        <p className="px-4 py-4 text-sm text-cp-muted font-mono" style={{ fontSize: '11px' }}>All items removed.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-cp-cyan/10">
              {['ASSET', 'QUANTITY', 'ORIGIN', ''].map((h) => (
                <th
                  key={h}
                  className="text-left px-3 py-2 font-normal"
                  style={{ fontSize: '8px', fontFamily: '"Chakra Petch",sans-serif', letterSpacing: '0.15em', color: '#6A6055' }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {editable.items.map((item, i) => (
              <tr key={i} className="border-b last:border-0" style={{ borderColor: 'rgba(200,138,12,0.06)' }}>
                <td className="px-3 py-2"><input value={item.item_name} onChange={(e) => updateItem(i, 'item_name', e.target.value)} className={cellInput} /></td>
                <td className="px-2 py-2" style={{ width: '110px' }}><input value={item.quantity} onChange={(e) => updateItem(i, 'quantity', e.target.value)} className={cellInput} /></td>
                <td className="px-2 py-2" style={{ width: '110px' }}>
                  <select
                    value={item.reason}
                    onChange={(e) => updateItem(i, 'reason', e.target.value)}
                    className="w-full bg-transparent border-0 border-b border-cp-cyan/20 focus:border-cp-yellow focus:outline-none py-0.5 text-cp-primary font-mono"
                    style={{ fontSize: '11px' }}
                  >
                    <option value="low_stock">LOW STOCK</option>
                    <option value="meal_plan">MEAL PLAN</option>
                  </select>
                </td>
                <td className="pr-3 py-2">
                  <button onClick={() => removeItem(i)} title="Remove" className="text-cp-muted/40 hover:text-cp-magenta transition-colors">
                    <XIcon />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ── Shared ────────────────────────────────────────────────────────────────────

const cellInput =
  'w-full bg-transparent border-0 border-b border-cp-cyan/20 focus:border-cp-yellow focus:outline-none py-0.5 text-cp-primary placeholder-cp-muted/40 font-mono'

function XIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}
