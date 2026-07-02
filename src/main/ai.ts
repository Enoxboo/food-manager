import Anthropic from '@anthropic-ai/sdk'
import type {
  ProposedAction,
  AddIngredientsInput,
  LogMealInput,
  CheckShoppingUrgencyInput,
} from '../../shared/types'
import type { DB } from './db'

// ── Model strategy ────────────────────────────────────────────────────────────
// All command calls use MODEL_REASONING for consistent quality.
// MODEL_FAST and TOOL_MODEL kept as reference for a future per-tool routing pass.

const MODEL_FAST = 'claude-haiku-4-5-20251001'         // eslint-disable-line @typescript-eslint/no-unused-vars
const MODEL_REASONING = 'claude-sonnet-4-6'

// Reference table documenting intended model per tool (not used at runtime)
const TOOL_MODEL: Record<string, string> = {           // eslint-disable-line @typescript-eslint/no-unused-vars
  add_ingredients: MODEL_FAST,
  log_meal: MODEL_FAST,
  no_op: MODEL_FAST,
  suggest_recipes: MODEL_REASONING,
  generate_meal_plan: MODEL_REASONING,
  generate_shopping_list: MODEL_FAST,
  check_shopping_urgency: MODEL_REASONING,
}

// ── Static system prompt (cached — rarely changes between calls) ──────────────

const STATIC_INSTRUCTIONS = `You are the command interpreter for a personal fridge-manager desktop app.
The user describes an action in natural language. You MUST respond by calling exactly one tool — never with free text.

Tool selection rules:
- Call add_ingredients when the user is stocking up, buying groceries, or adding items to the fridge.
- Call log_meal when the user ate something, had a meal, or consumed food.
- Call suggest_recipes when the user asks for recipe ideas or what they could cook.
- Call generate_meal_plan when the user wants to plan meals for upcoming days.
- Call generate_shopping_list when the user asks what to buy or wants a shopping list generated.
- Call check_shopping_urgency when the user asks if they need to go shopping or how their stock looks overall.
- For log_meal: reference ingredients by their id only when the user clearly consumed that specific item. Do not fabricate ids.
- For add_ingredients: prefer canonical names from the ingredient catalog provided in context.
- Call no_op when the message is NOT about fridge/pantry/meal management.

Recipe deduplication rules (IMPORTANT — apply to suggest_recipes and generate_meal_plan):
- The saved cookbook is provided in context as a list of [id, name, times_cooked].
- If a recipe you want to suggest or plan matches a cookbook entry — even approximately by name — you MUST set recipe_id to that entry's id and only include name. Do NOT include ingredients, missing, or instructions_summary for existing recipes.
- Only generate full recipe details (ingredients, instructions_summary) for dishes that are genuinely not in the cookbook.
- Never recreate an existing recipe under a variant name (e.g. "Carbonara" vs "Pâtes Carbonara"). Match loosely and prefer the existing id.`

// ── Tool definitions ──────────────────────────────────────────────────────────
// cache_control added to the last tool (no_op) so all tools are covered by caching.

type CacheableToolInput = Anthropic.Tool & { cache_control?: { type: 'ephemeral' } }

const TOOLS: CacheableToolInput[] = [
  {
    name: 'add_ingredients',
    description:
      'Add one or more ingredients to the fridge/pantry inventory. ' +
      'If an ingredient with the same name (case-insensitive) and same unit already exists, ' +
      'its quantity will be incremented — do not worry about duplicates.',
    input_schema: {
      type: 'object' as const,
      properties: {
        items: {
          type: 'array',
          description: 'Ingredients to add',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Ingredient name (use catalog canonical name when available)' },
              quantity: { type: 'number', description: 'Quantity to add (must be > 0)' },
              unit: {
                type: 'string',
                description:
                  'Unit of measure — use standard abbreviations: g, kg, mL, L, pcs, tbsp, tsp, cups',
              },
              category: {
                type: 'string',
                description: 'Optional category (Dairy, Produce, Meat, Grains, Condiments, etc.)',
              },
              expiration_date: {
                type: 'string',
                description: 'Optional expiration date in YYYY-MM-DD format',
              },
            },
            required: ['name', 'quantity', 'unit'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'log_meal',
    description:
      'Log a meal that was eaten. ' +
      'If the meal consumed specific ingredients from the inventory, ' +
      'list them in ingredients_used using their exact id from the inventory — ' +
      'those quantities will be decremented automatically. ' +
      'Only reference ids that appear in the current inventory list.',
    input_schema: {
      type: 'object' as const,
      properties: {
        description: { type: 'string', description: 'Description of the meal eaten' },
        estimated_calories: {
          type: 'number',
          description: 'Estimated total calories for the meal',
        },
        ingredients_used: {
          type: 'array',
          description: 'Inventory ingredients consumed — omit if none apply',
          items: {
            type: 'object',
            properties: {
              ingredient_id: {
                type: 'integer',
                description: 'id of the ingredient row in the inventory',
              },
              quantity_consumed: {
                type: 'number',
                description: "Amount consumed, in the ingredient's existing unit",
              },
            },
            required: ['ingredient_id', 'quantity_consumed'],
          },
        },
      },
      required: ['description', 'estimated_calories'],
    },
  },
  {
    name: 'suggest_recipes',
    description:
      'Suggest 3–5 recipes the user can make (fully or mostly) from their current inventory. ' +
      'For existing cookbook recipes: set recipe_id + name only — no other fields needed. ' +
      'For new recipes: omit recipe_id and provide full details. ' +
      'The user will choose which new ones to save to their cookbook.',
    input_schema: {
      type: 'object' as const,
      properties: {
        recipes: {
          type: 'array',
          description: '3–5 recipe suggestions (mix of existing cookbook refs and new recipes)',
          items: {
            type: 'object',
            properties: {
              recipe_id: {
                type: 'integer',
                description:
                  'Id of an existing cookbook recipe. Set this (and name only) when the recipe is already saved. Omit for new recipes.',
              },
              name: { type: 'string', description: 'Recipe name (always required)' },
              ingredients: {
                type: 'array',
                description: 'All ingredients needed — NEW recipes only, omit when recipe_id is set',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    quantity: { type: 'number' },
                    unit: { type: 'string' },
                    have: {
                      type: 'boolean',
                      description: 'true if this ingredient is currently in inventory',
                    },
                  },
                  required: ['name', 'quantity', 'unit', 'have'],
                },
              },
              missing: {
                type: 'array',
                items: { type: 'string' },
                description: 'Ingredient names not in inventory — NEW recipes only',
              },
              instructions_summary: {
                type: 'string',
                description: 'Brief step-by-step cooking instructions (3–6 sentences) — NEW recipes only',
              },
            },
            required: ['name'],
          },
        },
      },
      required: ['recipes'],
    },
  },
  {
    name: 'generate_meal_plan',
    description:
      'Generate a meal plan (breakfast, lunch, dinner) for one or more days. ' +
      'Base the plan on current inventory and any stated goals or constraints. ' +
      'Use YYYY-MM-DD dates starting from today. ' +
      'For dishes already in the cookbook, set recipe_id (preferred) rather than recipe_name.',
    input_schema: {
      type: 'object' as const,
      properties: {
        plan: {
          type: 'array',
          description: 'Planned meals, one entry per meal slot per day',
          items: {
            type: 'object',
            properties: {
              date: { type: 'string', description: 'YYYY-MM-DD' },
              meal_slot: {
                type: 'string',
                enum: ['breakfast', 'lunch', 'dinner'],
              },
              recipe_id: {
                type: 'integer',
                description:
                  'Id of an existing cookbook recipe — preferred when the dish matches a saved recipe',
              },
              recipe_name: {
                type: 'string',
                description:
                  'Name of the dish — use when recipe_id is set (for display) or for new dishes not yet in the cookbook',
              },
              free_text: {
                type: 'string',
                description: 'Free-text description for ad-hoc meals with no specific recipe',
              },
            },
            required: ['date', 'meal_slot'],
          },
        },
      },
      required: ['plan'],
    },
  },
  {
    name: 'generate_shopping_list',
    description:
      'Generate a shopping list based on current inventory levels and the upcoming meal plan. ' +
      'Include items that are running low, fully depleted, or needed for planned meals.',
    input_schema: {
      type: 'object' as const,
      properties: {
        items: {
          type: 'array',
          description: 'Items to buy',
          items: {
            type: 'object',
            properties: {
              item_name: { type: 'string', description: 'Name of the item to buy' },
              quantity: {
                type: 'string',
                description: "Quantity with unit, e.g. '500 g', '6 pcs', '2 L'",
              },
              reason: {
                type: 'string',
                enum: ['low_stock', 'meal_plan'],
                description: 'Why this item is on the list',
              },
            },
            required: ['item_name', 'quantity', 'reason'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'check_shopping_urgency',
    description:
      'Check whether the user needs to go shopping soon, based on current inventory levels ' +
      'and upcoming expirations. Returns a verdict and short justification shown inline to the user. ' +
      'This tool does NOT modify any data.',
    input_schema: {
      type: 'object' as const,
      properties: {
        verdict: {
          type: 'string',
          enum: ['urgent', 'soon', 'fine'],
          description:
            'urgent = needs to shop today/tomorrow; soon = within a few days; fine = well stocked',
        },
        justification: {
          type: 'string',
          description: 'Short friendly explanation (1–2 sentences) shown directly to the user',
        },
      },
      required: ['verdict', 'justification'],
    },
  },
  {
    name: 'no_op',
    description:
      "Use this tool when the user's message is NOT about fridge/pantry inventory or meal logging — " +
      'for example: a question, a joke, weather, math, general conversation, or anything unrelated to food tracking.',
    input_schema: {
      type: 'object' as const,
      properties: {
        reason: {
          type: 'string',
          description:
            'Short, friendly explanation of why this is not a fridge command (shown directly to the user)',
        },
      },
      required: ['reason'],
    },
    // Caching the last tool covers all tool definitions above it
    cache_control: { type: 'ephemeral' },
  },
]

// ── Dynamic context (changes per call — not cached) ───────────────────────────

interface InventoryRow {
  id: number
  name: string
  quantity: number
  unit: string
  category: string | null
  expiration_date: string | null
}

interface MealPlanRow {
  date: string
  meal_slot: string
  free_text: string | null
}

interface CookbookRow {
  id: number
  name: string
  times_cooked: number
  last_cooked_at: string | null
}

function buildDynamicContext(
  inventory: InventoryRow[],
  mealPlan: MealPlanRow[],
  today: string,
  catalogNames: string[],
  cookbook: CookbookRow[]
): string {
  const inventoryLines =
    inventory.length === 0
      ? '  (fridge is empty)'
      : inventory
          .map((i) => {
            let line = `  [id:${i.id}] ${i.name}: ${i.quantity} ${i.unit}`
            if (i.category) line += ` (${i.category})`
            if (i.expiration_date) line += ` — expires ${i.expiration_date}`
            return line
          })
          .join('\n')

  const mealPlanLines =
    mealPlan.length === 0
      ? '  (no upcoming meal plan)'
      : mealPlan.map((m) => `  ${m.date} ${m.meal_slot}: ${m.free_text ?? '—'}`).join('\n')

  const catalogLine =
    catalogNames.length === 0
      ? '  (no catalog entries)'
      : '  ' + catalogNames.join(', ')

  const cookbookLines =
    cookbook.length === 0
      ? '  (no saved recipes yet)'
      : cookbook
          .map((r) => {
            let line = `  [id:${r.id}] "${r.name}"`
            if (r.times_cooked > 0) {
              line += ` — cooked ${r.times_cooked}×`
              if (r.last_cooked_at) line += ` (last: ${r.last_cooked_at.split('T')[0]})`
            }
            return line
          })
          .join('\n')

  return `Today is ${today}.

Current inventory:
${inventoryLines}

Upcoming meal plan:
${mealPlanLines}

Ingredient catalog — use these canonical names in add_ingredients when possible:
${catalogLine}

Saved recipes (cookbook) — use recipe_id for these in suggest_recipes and generate_meal_plan:
${cookbookLines}`
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface RunCommandResult {
  actions: ProposedAction[]
  noOp?: string
  message?: string
  shopUrgency?: { verdict: 'urgent' | 'soon' | 'fine'; justification: string }
  error?: string
}

export async function runCommand(text: string, db: DB): Promise<RunCommandResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey?.trim()) {
    return {
      actions: [],
      error: 'ANTHROPIC_API_KEY is not configured — add it to your .env file',
    }
  }

  const today = new Date().toISOString().split('T')[0]

  const inventory = db
    .prepare(
      'SELECT id, name, quantity, unit, category, expiration_date FROM ingredients WHERE quantity > 0 ORDER BY name'
    )
    .all() as InventoryRow[]

  const mealPlan = db
    .prepare(
      `SELECT date, meal_slot, free_text FROM meal_plan
       WHERE date >= ? ORDER BY date, meal_slot LIMIT 21`
    )
    .all(today) as MealPlanRow[]

  const catalogNames = (
    db.prepare('SELECT canonical_name FROM ingredient_catalog ORDER BY canonical_name').all() as {
      canonical_name: string
    }[]
  ).map((r) => r.canonical_name)

  const cookbook = db
    .prepare(
      'SELECT id, name, times_cooked, last_cooked_at FROM recipes ORDER BY times_cooked DESC, name ASC'
    )
    .all() as CookbookRow[]

  const client = new Anthropic({ apiKey })

  type CacheableBlock = { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }
  const systemBlocks: CacheableBlock[] = [
    { type: 'text', text: STATIC_INSTRUCTIONS, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: buildDynamicContext(inventory, mealPlan, today, catalogNames, cookbook) },
  ]

  let response: Anthropic.Message
  try {
    response = await client.messages.create({
      model: MODEL_REASONING,
      max_tokens: 2048,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      system: systemBlocks as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tools: TOOLS as any,
      tool_choice: { type: 'auto' },
      messages: [{ role: 'user', content: text }],
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown AI error'
    return { actions: [], error: msg }
  }

  if (process.env.NODE_ENV !== 'production') {
    const u = response.usage as Record<string, unknown>
    if (u.cache_creation_input_tokens || u.cache_read_input_tokens) {
      console.log(
        `[ai] cache_creation=${u.cache_creation_input_tokens ?? 0}`,
        `cache_read=${u.cache_read_input_tokens ?? 0}`,
        `input=${u.input_tokens}`,
        `output=${u.output_tokens}`
      )
    }
  }

  const toolBlocks = response.content.filter(
    (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use'
  )

  if (toolBlocks.length === 0) {
    return { actions: [], message: 'No action was proposed — try rephrasing your command.' }
  }

  const noOpBlock = toolBlocks.find((b) => b.name === 'no_op')
  if (noOpBlock) {
    const reason = (noOpBlock.input as { reason?: string }).reason ?? 'Not a fridge command.'
    return { actions: [], noOp: reason }
  }

  const urgencyBlock = toolBlocks.find((b) => b.name === 'check_shopping_urgency')
  if (urgencyBlock) {
    const input = urgencyBlock.input as CheckShoppingUrgencyInput
    return {
      actions: [],
      shopUrgency: {
        verdict: input.verdict ?? 'fine',
        justification: input.justification ?? '',
      },
    }
  }

  const actions: ProposedAction[] = toolBlocks
    .filter((b) => b.name !== 'no_op' && b.name !== 'check_shopping_urgency')
    .map((b) => ({
      tool: b.name as ProposedAction['tool'],
      input: b.input as Record<string, unknown>,
    }))

  return { actions }
}

export type { AddIngredientsInput, LogMealInput }
