import type {
  Ingredient,
  IngredientCatalog,
  MealLogEntry,
  ProposedAction,
  ConfirmResponse,
  CommandResponse,
  Recipe,
  MealPlan,
  ShoppingListItem,
} from '../../../shared/types'

const BASE = 'http://127.0.0.1:5417'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`)
  }
  return res.json() as Promise<T>
}

export type CreateIngredientBody = Omit<Ingredient, 'id' | 'added_at'>
export type UpdateIngredientBody = Partial<CreateIngredientBody>

export const api = {
  health: () => request<{ ok: boolean }>('/api/health'),

  // ── Catalog ───────────────────────────────────────────────────────────────────
  getCatalog: () => request<{ catalog: IngredientCatalog[] }>('/api/catalog'),

  // ── Ingredients ──────────────────────────────────────────────────────────────
  getIngredients: () => request<{ ingredients: Ingredient[] }>('/api/ingredients'),

  createIngredient: (body: CreateIngredientBody) =>
    request<{ ingredient: Ingredient }>('/api/ingredients', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateIngredient: (id: number, body: UpdateIngredientBody) =>
    request<{ ingredient: Ingredient }>(`/api/ingredients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteIngredient: (id: number) =>
    request<{ ok: true }>(`/api/ingredients/${id}`, { method: 'DELETE' }),

  // ── Command pipeline ──────────────────────────────────────────────────────────
  submitCommand: (text: string) =>
    request<CommandResponse>('/api/command', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  confirmActions: (actions: ProposedAction[]) =>
    request<ConfirmResponse>('/api/command/confirm', {
      method: 'POST',
      body: JSON.stringify({ actions }),
    }),

  // ── Recipes ───────────────────────────────────────────────────────────────────
  getRecipes: () => request<{ recipes: Recipe[] }>('/api/recipes'),

  createRecipe: (body: { name: string; instructions: string; tags?: string }) =>
    request<{ recipe: Recipe }>('/api/recipes', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteRecipe: (id: number) =>
    request<{ ok: true }>(`/api/recipes/${id}`, { method: 'DELETE' }),

  // ── Meal plan ─────────────────────────────────────────────────────────────────
  getMealPlan: () => request<{ entries: MealPlan[] }>('/api/mealplan'),

  createMealPlanEntry: (body: {
    date: string
    meal_slot: 'breakfast' | 'lunch' | 'dinner'
    free_text?: string
  }) =>
    request<{ entry: MealPlan }>('/api/mealplan', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteMealPlanEntry: (id: number) =>
    request<{ ok: true }>(`/api/mealplan/${id}`, { method: 'DELETE' }),

  cookMealPlanEntry: (id: number) =>
    request<{ ok: true; entries: MealPlan[] }>(`/api/mealplan/${id}/cook`, {
      method: 'POST',
    }),

  // ── Shopping list ─────────────────────────────────────────────────────────────
  getShoppingList: () => request<{ items: ShoppingListItem[] }>('/api/shoppinglist'),

  createShoppingItem: (body: { item_name: string; quantity: string }) =>
    request<{ item: ShoppingListItem }>('/api/shoppinglist', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateShoppingItem: (id: number, body: Partial<{ item_name: string; quantity: string; checked: boolean }>) =>
    request<{ item: ShoppingListItem }>(`/api/shoppinglist/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteShoppingItem: (id: number) =>
    request<{ ok: true }>(`/api/shoppinglist/${id}`, { method: 'DELETE' }),

  // ── Journal (meal_log) ────────────────────────────────────────────────────────
  getJournal: () => request<{ entries: MealLogEntry[] }>('/api/journal'),

  createJournalEntry: (body: {
    date: string
    description?: string
    recipe_id?: number
    estimated_calories: number
    decrement_inventory: boolean
  }) =>
    request<{ entry: MealLogEntry }>('/api/journal', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateJournalEntry: (
    id: number,
    body: { date?: string; description?: string; recipe_id?: number | null; estimated_calories?: number }
  ) =>
    request<{ entry: MealLogEntry }>(`/api/journal/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteJournalEntry: (id: number) =>
    request<{ ok: true }>(`/api/journal/${id}`, { method: 'DELETE' }),
}
