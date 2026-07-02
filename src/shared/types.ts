// ── DB row types (mirror SQLite schema) ──────────────────────────────────────

export interface Ingredient {
  id: number
  name: string
  catalog_id: number | null
  quantity: number
  unit: string
  category: string | null
  expiration_date: string | null
  calories_per_unit: number | null
  added_at: string
}

export interface IngredientCatalog {
  id: number
  canonical_name: string
  default_unit: string
  category: string | null
}

export interface MealLog {
  id: number
  date: string
  description: string
  estimated_calories: number
  ingredients_used_json: string | null
  recipe_id: number | null
  created_at: string
}

/** MealLog row joined with recipe name — returned by GET/POST/PATCH /api/journal */
export interface MealLogEntry extends MealLog {
  recipe_name: string | null
}

export interface Recipe {
  id: number
  name: string
  ingredients_json: string
  instructions: string
  tags: string | null
  times_cooked: number
  last_cooked_at: string | null
  created_at: string
}

export interface MealPlan {
  id: number
  date: string
  meal_slot: 'breakfast' | 'lunch' | 'dinner'
  recipe_id: number | null
  free_text: string | null
  created_at: string
}

export interface ShoppingListItem {
  id: number
  item_name: string
  quantity: string
  reason: 'manual' | 'auto'
  checked: boolean
  created_at: string
}

// ── Tool input schemas (single source of truth for tool definitions + UI) ────

export interface AddIngredientsInput {
  items: Array<{
    name: string
    quantity: number
    unit: string
    category?: string
    expiration_date?: string
  }>
}

export interface LogMealInput {
  description: string
  estimated_calories: number
  ingredients_used?: Array<{
    ingredient_id: number
    quantity_consumed: number
  }>
}

export interface SuggestRecipesInput {
  recipes: Array<{
    /** Set only when referencing an existing cookbook recipe — omit for new recipes */
    recipe_id?: number
    name: string
    /** Required for new recipes; omit when recipe_id is set */
    ingredients?: Array<{ name: string; quantity: number; unit: string; have: boolean }>
    /** Required for new recipes; omit when recipe_id is set */
    missing?: string[]
    /** Required for new recipes; omit when recipe_id is set */
    instructions_summary?: string
  }>
}

export interface GenerateMealPlanInput {
  plan: Array<{
    date: string
    meal_slot: 'breakfast' | 'lunch' | 'dinner'
    /** Id of an existing cookbook recipe — preferred over recipe_name when available */
    recipe_id?: number
    recipe_name?: string
    free_text?: string
  }>
}

export interface GenerateShoppingListInput {
  items: Array<{
    item_name: string
    quantity: string
    reason: 'low_stock' | 'meal_plan'
  }>
}

export interface CheckShoppingUrgencyInput {
  verdict: 'urgent' | 'soon' | 'fine'
  justification: string
}

export type ToolName =
  | 'add_ingredients'
  | 'log_meal'
  | 'suggest_recipes'
  | 'generate_meal_plan'
  | 'generate_shopping_list'
  | 'check_shopping_urgency'

export interface ProposedAction {
  tool: ToolName
  input: Record<string, unknown>
}

// ── API request / response shapes ────────────────────────────────────────────

export interface CommandRequest { text: string }

export interface CommandResponse {
  actions: ProposedAction[]
  noOp?: boolean
  message?: string
  shopUrgency?: { verdict: 'urgent' | 'soon' | 'fine'; justification: string }
}

export interface ConfirmRequest { actions: ProposedAction[] }

export interface ConfirmResponse {
  ok: boolean
  updatedIngredients: Ingredient[]
}
