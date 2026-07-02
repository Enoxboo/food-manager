import express, { Request, Response } from 'express'
import cors from 'cors'
import type { DB } from './db'
import { runCommand } from './ai'
import type {
  AddIngredientsInput,
  LogMealInput,
  SuggestRecipesInput,
  GenerateMealPlanInput,
  GenerateShoppingListInput,
  ProposedAction,
  Ingredient,
  IngredientCatalog,
  MealLogEntry,
  Recipe,
  MealPlan,
  ShoppingListItem,
} from '../../shared/types'

const PORT = 5417

// ── Validation helpers ────────────────────────────────────────────────────────

function validateCreate(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return 'Request body is required'
  const b = body as Record<string, unknown>
  if (!b.name || typeof b.name !== 'string' || b.name.trim() === '') return 'name is required'
  if (b.quantity === undefined || b.quantity === null) return 'quantity is required'
  const qty = Number(b.quantity)
  if (isNaN(qty) || qty < 0) return 'quantity must be a number >= 0'
  if (!b.unit || typeof b.unit !== 'string' || b.unit.trim() === '') return 'unit is required'
  return null
}

function validatePatch(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return 'Request body is required'
  const b = body as Record<string, unknown>
  if ('name' in b && (typeof b.name !== 'string' || b.name.trim() === ''))
    return 'name must be non-empty'
  if ('quantity' in b) {
    const qty = Number(b.quantity)
    if (isNaN(qty) || qty < 0) return 'quantity must be a number >= 0'
  }
  if ('unit' in b && (typeof b.unit !== 'string' || (b.unit as string).trim() === ''))
    return 'unit must be non-empty'
  return null
}

// ── Catalog helpers ───────────────────────────────────────────────────────────

function ensureCatalogEntry(
  db: DB,
  name: string,
  unit: string,
  category: string | null
): number {
  const trimmed = name.trim()
  const existing = db
    .prepare('SELECT id FROM ingredient_catalog WHERE LOWER(canonical_name) = LOWER(?)')
    .get(trimmed) as { id: number } | undefined
  if (existing) return existing.id

  const result = db
    .prepare(
      'INSERT INTO ingredient_catalog (canonical_name, default_unit, category) VALUES (?, ?, ?)'
    )
    .run(trimmed, unit.trim(), category?.trim() ?? null)
  return result.lastInsertRowid as number
}

// Returns the existing ingredient row to merge into, or undefined if none.
// Prefers catalog_id match (more reliable) over name+unit text match.
function findMergeTarget(
  db: DB,
  name: string,
  unit: string,
  catalogId: number | null
): { id: number } | undefined {
  if (catalogId !== null) {
    const row = db
      .prepare('SELECT id FROM ingredients WHERE catalog_id = ? AND LOWER(unit) = LOWER(?)')
      .get(catalogId, unit) as { id: number } | undefined
    if (row) return row
  }
  return db
    .prepare(
      'SELECT id FROM ingredients WHERE LOWER(name) = LOWER(?) AND LOWER(unit) = LOWER(?)'
    )
    .get(name, unit) as { id: number } | undefined
}

// ── Recipe deduplication helpers ──────────────────────────────────────────────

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

// Finds an existing recipe by exact case-insensitive name, then fuzzy (Levenshtein ≤ 2).
function findExistingRecipe(db: DB, name: string): Recipe | undefined {
  const lower = name.trim().toLowerCase()
  const rows = db.prepare('SELECT * FROM recipes').all() as Recipe[]
  const exact = rows.find((r) => r.name.toLowerCase() === lower)
  if (exact) return exact
  for (const r of rows) {
    if (levenshtein(lower, r.name.toLowerCase()) <= 2) return r
  }
  return undefined
}

// ── Sorted ingredient fetch ───────────────────────────────────────────────────

function fetchIngredientsSorted(db: DB): Ingredient[] {
  return db
    .prepare(
      `SELECT * FROM ingredients
       ORDER BY
         CASE WHEN expiration_date IS NULL THEN 1 ELSE 0 END ASC,
         expiration_date ASC`
    )
    .all() as Ingredient[]
}

// ── Confirm execution (wrapped in a transaction) ──────────────────────────────

function executeActions(db: DB, actions: ProposedAction[]): void {
  const commit = db.transaction(() => {
    for (const action of actions) {
      if (action.tool === 'add_ingredients') {
        const input = action.input as unknown as AddIngredientsInput
        for (const item of input.items) {
          const catalogId = ensureCatalogEntry(db, item.name, item.unit, item.category ?? null)
          const existing = findMergeTarget(db, item.name, item.unit, catalogId)

          if (existing) {
            db.prepare('UPDATE ingredients SET quantity = quantity + ? WHERE id = ?').run(
              item.quantity,
              existing.id
            )
          } else {
            db.prepare(
              `INSERT INTO ingredients (name, catalog_id, quantity, unit, category, expiration_date)
               VALUES (?, ?, ?, ?, ?, ?)`
            ).run(
              item.name.trim(),
              catalogId,
              item.quantity,
              item.unit.trim(),
              item.category?.trim() ?? null,
              item.expiration_date ?? null
            )
          }
        }
      } else if (action.tool === 'log_meal') {
        const input = action.input as unknown as LogMealInput
        const today = new Date().toISOString().split('T')[0]

        db.prepare(
          `INSERT INTO meal_log (date, description, estimated_calories, ingredients_used_json)
           VALUES (?, ?, ?, ?)`
        ).run(
          today,
          input.description,
          input.estimated_calories,
          input.ingredients_used ? JSON.stringify(input.ingredients_used) : null
        )

        if (input.ingredients_used) {
          for (const used of input.ingredients_used) {
            db.prepare(
              'UPDATE ingredients SET quantity = MAX(0, quantity - ?) WHERE id = ?'
            ).run(used.quantity_consumed, used.ingredient_id)
          }
        }
      } else if (action.tool === 'suggest_recipes') {
        const input = action.input as unknown as SuggestRecipesInput
        for (const recipe of input.recipes) {
          // If recipe_id provided, verify it exists and skip insert
          if (recipe.recipe_id) {
            const exists = db.prepare('SELECT id FROM recipes WHERE id = ?').get(recipe.recipe_id)
            if (exists) continue
          }
          // Safety net: fuzzy-match by name before inserting (catches LLM variant-name slippage)
          if (findExistingRecipe(db, recipe.name)) continue

          db.prepare(
            `INSERT INTO recipes (name, ingredients_json, instructions) VALUES (?, ?, ?)`
          ).run(
            recipe.name.trim(),
            JSON.stringify(recipe.ingredients ?? []),
            recipe.instructions_summary ?? ''
          )
        }
      } else if (action.tool === 'generate_meal_plan') {
        const input = action.input as unknown as GenerateMealPlanInput
        for (const entry of input.plan) {
          let recipeId: number | null = null

          // Prefer explicit recipe_id from LLM
          if (entry.recipe_id) {
            const exists = db
              .prepare('SELECT id FROM recipes WHERE id = ?')
              .get(entry.recipe_id) as { id: number } | undefined
            if (exists) recipeId = entry.recipe_id
          }

          // Fallback: resolve recipe_name via fuzzy match
          if (recipeId === null && entry.recipe_name) {
            const found = findExistingRecipe(db, entry.recipe_name)
            if (found) recipeId = found.id
          }

          db.prepare(
            `INSERT INTO meal_plan (date, meal_slot, recipe_id, free_text) VALUES (?, ?, ?, ?)`
          ).run(
            entry.date,
            entry.meal_slot,
            recipeId,
            recipeId === null ? (entry.recipe_name ?? entry.free_text ?? null) : null
          )
        }
      } else if (action.tool === 'generate_shopping_list') {
        const input = action.input as unknown as GenerateShoppingListInput
        for (const item of input.items) {
          db.prepare(
            `INSERT INTO shopping_list (item_name, quantity, reason, checked) VALUES (?, ?, 'auto', 0)`
          ).run(item.item_name.trim(), item.quantity.trim())
        }
      }
    }
  })

  commit()
}

// ── Express app ───────────────────────────────────────────────────────────────

export function startServer(db: DB): void {
  const app = express()

  app.use(cors())
  app.use(express.json())

  // ── Health ──────────────────────────────────────────────────────────────────

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })

  // ── Ingredient catalog ───────────────────────────────────────────────────────

  app.get('/api/catalog', (_req: Request, res: Response) => {
    try {
      const catalog = db
        .prepare('SELECT * FROM ingredient_catalog ORDER BY canonical_name ASC')
        .all() as IngredientCatalog[]
      res.json({ catalog })
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to fetch catalog' })
    }
  })

  // ── Ingredients ─────────────────────────────────────────────────────────────

  app.get('/api/ingredients', (_req: Request, res: Response) => {
    try {
      res.json({ ingredients: fetchIngredientsSorted(db) })
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to fetch ingredients' })
    }
  })

  app.post('/api/ingredients', (req: Request, res: Response) => {
    const err = validateCreate(req.body)
    if (err) return res.status(400).json({ error: err })

    try {
      const { name, quantity, unit, category, expiration_date, calories_per_unit, catalog_id } =
        req.body as Record<string, unknown>

      const trimmedName = (name as string).trim()
      const trimmedUnit = (unit as string).trim()
      const trimmedCategory = (category as string | undefined)?.trim() || null

      // Resolve / create catalog entry
      const resolvedCatalogId =
        typeof catalog_id === 'number'
          ? catalog_id
          : ensureCatalogEntry(db, trimmedName, trimmedUnit, trimmedCategory)

      // Merge if an ingredient with the same catalog entry + unit already exists
      const mergeTarget = findMergeTarget(db, trimmedName, trimmedUnit, resolvedCatalogId)
      if (mergeTarget) {
        db.prepare('UPDATE ingredients SET quantity = quantity + ? WHERE id = ?').run(
          Number(quantity),
          mergeTarget.id
        )
        const updated = db.prepare('SELECT * FROM ingredients WHERE id = ?').get(mergeTarget.id)
        return res.json({ ingredient: updated })
      }

      const result = db
        .prepare(
          `INSERT INTO ingredients
             (name, catalog_id, quantity, unit, category, expiration_date, calories_per_unit)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          trimmedName,
          resolvedCatalogId,
          Number(quantity),
          trimmedUnit,
          trimmedCategory,
          (expiration_date as string | undefined) || null,
          calories_per_unit != null ? Number(calories_per_unit) : null
        )

      const row = db.prepare('SELECT * FROM ingredients WHERE id = ?').get(result.lastInsertRowid)
      return res.status(201).json({ ingredient: row })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to create ingredient' })
    }
  })

  app.patch('/api/ingredients/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    const err = validatePatch(req.body)
    if (err) return res.status(400).json({ error: err })

    try {
      const existing = db.prepare('SELECT id FROM ingredients WHERE id = ?').get(id)
      if (!existing) return res.status(404).json({ error: 'Ingredient not found' })

      const allowed = [
        'name',
        'quantity',
        'unit',
        'category',
        'expiration_date',
        'calories_per_unit',
      ] as const
      const body = req.body as Record<string, unknown>
      const setClauses: string[] = []
      const values: unknown[] = []

      for (const key of allowed) {
        if (key in body) {
          setClauses.push(`${key} = ?`)
          if (key === 'name' || key === 'unit') {
            values.push((body[key] as string).trim())
          } else if (key === 'category') {
            values.push((body[key] as string | null)?.trim() || null)
          } else if (key === 'quantity' || key === 'calories_per_unit') {
            values.push(body[key] != null ? Number(body[key]) : null)
          } else {
            values.push(body[key] ?? null)
          }
        }
      }

      if (setClauses.length === 0)
        return res.status(400).json({ error: 'No valid fields to update' })

      db.prepare(`UPDATE ingredients SET ${setClauses.join(', ')} WHERE id = ?`).run([
        ...values,
        id,
      ])

      const updated = db.prepare('SELECT * FROM ingredients WHERE id = ?').get(id)
      return res.json({ ingredient: updated })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to update ingredient' })
    }
  })

  app.delete('/api/ingredients/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const result = db.prepare('DELETE FROM ingredients WHERE id = ?').run(id)
      if (result.changes === 0) return res.status(404).json({ error: 'Ingredient not found' })
      return res.json({ ok: true })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to delete ingredient' })
    }
  })

  // ── Command pipeline ─────────────────────────────────────────────────────────

  app.post('/api/command', async (req: Request, res: Response) => {
    const { text } = req.body as { text?: string }
    if (!text?.trim()) return res.status(400).json({ error: 'text is required' })

    const result = await runCommand(text.trim(), db)

    if (result.error) {
      const status = result.error.includes('ANTHROPIC_API_KEY') ? 503 : 502
      return res.status(status).json({ error: result.error })
    }

    return res.json({
      actions: result.actions,
      noOp: result.noOp != null ? true : undefined,
      message: result.noOp ?? result.message,
      shopUrgency: result.shopUrgency,
    })
  })

  app.post('/api/command/confirm', (req: Request, res: Response) => {
    const { actions } = req.body as { actions?: ProposedAction[] }
    if (!Array.isArray(actions)) return res.status(400).json({ error: 'actions array is required' })
    if (actions.length === 0) return res.status(400).json({ error: 'actions array is empty' })

    try {
      executeActions(db, actions)
      return res.json({ ok: true, updatedIngredients: fetchIngredientsSorted(db) })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to commit actions' })
    }
  })

  // ── Recipes ──────────────────────────────────────────────────────────────────

  app.get('/api/recipes', (_req: Request, res: Response) => {
    try {
      const recipes = db
        .prepare('SELECT * FROM recipes ORDER BY times_cooked DESC, created_at DESC')
        .all() as Recipe[]
      res.json({ recipes })
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to fetch recipes' })
    }
  })

  app.post('/api/recipes', (req: Request, res: Response) => {
    const { name, instructions, tags } = req.body as Record<string, unknown>
    if (!name || typeof name !== 'string' || name.trim() === '')
      return res.status(400).json({ error: 'name is required' })
    if (!instructions || typeof instructions !== 'string' || instructions.trim() === '')
      return res.status(400).json({ error: 'instructions is required' })

    try {
      const result = db
        .prepare(
          `INSERT INTO recipes (name, ingredients_json, instructions, tags) VALUES (?, '[]', ?, ?)`
        )
        .run(
          (name as string).trim(),
          (instructions as string).trim(),
          tags ? String(tags).trim() : null
        )
      const row = db.prepare('SELECT * FROM recipes WHERE id = ?').get(result.lastInsertRowid)
      return res.status(201).json({ recipe: row })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to create recipe' })
    }
  })

  app.delete('/api/recipes/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const result = db.prepare('DELETE FROM recipes WHERE id = ?').run(id)
      if (result.changes === 0) return res.status(404).json({ error: 'Recipe not found' })
      return res.json({ ok: true })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to delete recipe' })
    }
  })

  // ── Meal plan ────────────────────────────────────────────────────────────────

  app.get('/api/mealplan', (_req: Request, res: Response) => {
    try {
      const entries = db
        .prepare('SELECT * FROM meal_plan ORDER BY date ASC, meal_slot ASC')
        .all() as MealPlan[]
      res.json({ entries })
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to fetch meal plan' })
    }
  })

  app.post('/api/mealplan', (req: Request, res: Response) => {
    const { date, meal_slot, free_text } = req.body as Record<string, unknown>
    if (!date || typeof date !== 'string') return res.status(400).json({ error: 'date is required' })
    if (!meal_slot || !['breakfast', 'lunch', 'dinner'].includes(meal_slot as string))
      return res.status(400).json({ error: 'meal_slot must be breakfast, lunch, or dinner' })

    try {
      const result = db
        .prepare(
          `INSERT INTO meal_plan (date, meal_slot, recipe_id, free_text) VALUES (?, ?, null, ?)`
        )
        .run(date, meal_slot, free_text ? String(free_text).trim() : null)
      const row = db.prepare('SELECT * FROM meal_plan WHERE id = ?').get(result.lastInsertRowid)
      return res.status(201).json({ entry: row })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to create meal plan entry' })
    }
  })

  app.patch('/api/mealplan/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const existing = db.prepare('SELECT id FROM meal_plan WHERE id = ?').get(id)
      if (!existing) return res.status(404).json({ error: 'Entry not found' })

      const body = req.body as Record<string, unknown>
      const setClauses: string[] = []
      const values: unknown[] = []

      if ('date' in body) { setClauses.push('date = ?'); values.push(body.date) }
      if ('meal_slot' in body) { setClauses.push('meal_slot = ?'); values.push(body.meal_slot) }
      if ('free_text' in body) { setClauses.push('free_text = ?'); values.push(body.free_text ?? null) }

      if (setClauses.length === 0)
        return res.status(400).json({ error: 'No valid fields to update' })

      db.prepare(`UPDATE meal_plan SET ${setClauses.join(', ')} WHERE id = ?`).run([...values, id])
      const updated = db.prepare('SELECT * FROM meal_plan WHERE id = ?').get(id)
      return res.json({ entry: updated })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to update meal plan entry' })
    }
  })

  app.delete('/api/mealplan/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const result = db.prepare('DELETE FROM meal_plan WHERE id = ?').run(id)
      if (result.changes === 0) return res.status(404).json({ error: 'Entry not found' })
      return res.json({ ok: true })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to delete meal plan entry' })
    }
  })

  // Cook: updates recipe.times_cooked and deletes the meal_plan entry.
  // The meal_log creation + inventory decrement are handled by /api/command/confirm
  // (called before this endpoint in the cook review-screen flow).
  app.post('/api/mealplan/:id/cook', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const entry = db
        .prepare('SELECT * FROM meal_plan WHERE id = ?')
        .get(id) as MealPlan | undefined
      if (!entry) return res.status(404).json({ error: 'Meal plan entry not found' })

      const commit = db.transaction(() => {
        if (entry.recipe_id) {
          db.prepare(
            'UPDATE recipes SET times_cooked = times_cooked + 1, last_cooked_at = ? WHERE id = ?'
          ).run(new Date().toISOString(), entry.recipe_id)
        }
        db.prepare('DELETE FROM meal_plan WHERE id = ?').run(id)
      })
      commit()

      const entries = db
        .prepare('SELECT * FROM meal_plan ORDER BY date ASC, meal_slot ASC')
        .all() as MealPlan[]
      return res.json({ ok: true, entries })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to finalize cooked meal' })
    }
  })

  // ── Journal (meal_log) ───────────────────────────────────────────────────────

  const JOURNAL_SELECT = `
    SELECT ml.*, r.name AS recipe_name
    FROM meal_log ml
    LEFT JOIN recipes r ON ml.recipe_id = r.id
  `

  app.get('/api/journal', (_req: Request, res: Response) => {
    try {
      const entries = db
        .prepare(`${JOURNAL_SELECT} ORDER BY ml.date DESC, ml.created_at DESC`)
        .all() as MealLogEntry[]
      res.json({ entries })
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to fetch journal' })
    }
  })

  app.post('/api/journal', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>
    const { date, description, recipe_id, estimated_calories, decrement_inventory } = body

    if (!date || typeof date !== 'string') return res.status(400).json({ error: 'date is required' })

    let resolvedRecipeId: number | null =
      typeof recipe_id === 'number' ? recipe_id : null

    let desc: string | undefined = typeof description === 'string' ? description.trim() : undefined

    // Validate recipe_id exists; derive description from recipe name when not provided
    if (resolvedRecipeId !== null) {
      const recipe = db
        .prepare('SELECT id, name FROM recipes WHERE id = ?')
        .get(resolvedRecipeId) as { id: number; name: string } | undefined
      if (!recipe) {
        resolvedRecipeId = null  // invalid id — treat as free text
      } else if (!desc) {
        desc = recipe.name
      }
    }

    if (!desc) return res.status(400).json({ error: 'description is required' })

    try {
      let ingredientsUsedJson: string | null = null

      const run = db.transaction(() => {
        // Optionally decrement inventory based on recipe ingredients
        if (decrement_inventory && resolvedRecipeId !== null) {
          const recipe = db
            .prepare('SELECT ingredients_json FROM recipes WHERE id = ?')
            .get(resolvedRecipeId) as { ingredients_json: string } | undefined

          if (recipe) {
            let recipeIngredients: Array<{ name: string; quantity: number; unit: string }> = []
            try { recipeIngredients = JSON.parse(recipe.ingredients_json) } catch { /* empty */ }

            const used: Array<{ ingredient_id: number; quantity_consumed: number }> = []

            for (const ing of recipeIngredients) {
              const catalogRow = db
                .prepare('SELECT id FROM ingredient_catalog WHERE LOWER(canonical_name) = LOWER(?)')
                .get(ing.name) as { id: number } | undefined
              const inventoryRow = findMergeTarget(db, ing.name, ing.unit, catalogRow?.id ?? null)

              if (inventoryRow) {
                db.prepare('UPDATE ingredients SET quantity = MAX(0, quantity - ?) WHERE id = ?').run(
                  ing.quantity,
                  inventoryRow.id
                )
                used.push({ ingredient_id: inventoryRow.id, quantity_consumed: ing.quantity })
              }
            }

            if (used.length > 0) ingredientsUsedJson = JSON.stringify(used)
          }
        }

        return db
          .prepare(
            `INSERT INTO meal_log (date, description, estimated_calories, recipe_id, ingredients_used_json)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(
            date as string,
            desc,
            Number(estimated_calories) || 0,
            resolvedRecipeId,
            ingredientsUsedJson
          )
      })

      const result = run()
      const entry = db
        .prepare(`${JOURNAL_SELECT} WHERE ml.id = ?`)
        .get(result.lastInsertRowid) as MealLogEntry
      return res.status(201).json({ entry })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to create journal entry' })
    }
  })

  app.patch('/api/journal/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const existing = db.prepare('SELECT id FROM meal_log WHERE id = ?').get(id)
      if (!existing) return res.status(404).json({ error: 'Journal entry not found' })

      const body = req.body as Record<string, unknown>
      const setClauses: string[] = []
      const values: unknown[] = []

      if ('date' in body) { setClauses.push('date = ?'); values.push(body.date) }
      if ('description' in body) {
        setClauses.push('description = ?')
        values.push(typeof body.description === 'string' ? body.description.trim() : body.description)
      }
      if ('recipe_id' in body) { setClauses.push('recipe_id = ?'); values.push(body.recipe_id ?? null) }
      if ('estimated_calories' in body) {
        setClauses.push('estimated_calories = ?')
        values.push(Number(body.estimated_calories))
      }

      if (setClauses.length === 0)
        return res.status(400).json({ error: 'No valid fields to update' })

      db.prepare(`UPDATE meal_log SET ${setClauses.join(', ')} WHERE id = ?`).run([...values, id])
      const entry = db
        .prepare(`${JOURNAL_SELECT} WHERE ml.id = ?`)
        .get(id) as MealLogEntry
      return res.json({ entry })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to update journal entry' })
    }
  })

  app.delete('/api/journal/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const result = db.prepare('DELETE FROM meal_log WHERE id = ?').run(id)
      if (result.changes === 0) return res.status(404).json({ error: 'Journal entry not found' })
      return res.json({ ok: true })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to delete journal entry' })
    }
  })

  // ── Shopping list ────────────────────────────────────────────────────────────

  app.get('/api/shoppinglist', (_req: Request, res: Response) => {
    try {
      const items = db
        .prepare('SELECT * FROM shopping_list ORDER BY checked ASC, created_at DESC')
        .all() as ShoppingListItem[]
      res.json({ items })
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to fetch shopping list' })
    }
  })

  app.post('/api/shoppinglist', (req: Request, res: Response) => {
    const { item_name, quantity } = req.body as Record<string, unknown>
    if (!item_name || typeof item_name !== 'string' || item_name.trim() === '')
      return res.status(400).json({ error: 'item_name is required' })
    if (!quantity || typeof quantity !== 'string' || quantity.trim() === '')
      return res.status(400).json({ error: 'quantity is required' })

    try {
      const result = db
        .prepare(
          `INSERT INTO shopping_list (item_name, quantity, reason, checked) VALUES (?, ?, 'manual', 0)`
        )
        .run(item_name.trim(), quantity.trim())
      const row = db.prepare('SELECT * FROM shopping_list WHERE id = ?').get(result.lastInsertRowid)
      return res.status(201).json({ item: row })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to create shopping list item' })
    }
  })

  app.patch('/api/shoppinglist/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const existing = db.prepare('SELECT id FROM shopping_list WHERE id = ?').get(id)
      if (!existing) return res.status(404).json({ error: 'Item not found' })

      const body = req.body as Record<string, unknown>
      const setClauses: string[] = []
      const values: unknown[] = []

      if ('item_name' in body) {
        setClauses.push('item_name = ?')
        values.push(String(body.item_name).trim())
      }
      if ('quantity' in body) {
        setClauses.push('quantity = ?')
        values.push(String(body.quantity).trim())
      }
      if ('checked' in body) {
        setClauses.push('checked = ?')
        values.push(body.checked ? 1 : 0)
      }

      if (setClauses.length === 0)
        return res.status(400).json({ error: 'No valid fields to update' })

      db.prepare(`UPDATE shopping_list SET ${setClauses.join(', ')} WHERE id = ?`).run([...values, id])
      const updated = db.prepare('SELECT * FROM shopping_list WHERE id = ?').get(id)
      return res.json({ item: updated })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to update shopping list item' })
    }
  })

  app.delete('/api/shoppinglist/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' })

    try {
      const result = db.prepare('DELETE FROM shopping_list WHERE id = ?').run(id)
      if (result.changes === 0) return res.status(404).json({ error: 'Item not found' })
      return res.json({ ok: true })
    } catch (err) {
      console.error(err)
      return res.status(500).json({ error: 'Failed to delete shopping list item' })
    }
  })

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`[server] Listening on http://127.0.0.1:${PORT}`)
  })
}
