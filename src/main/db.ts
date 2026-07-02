import Database from 'better-sqlite3'
import path from 'path'

export type DB = Database.Database

export function initDatabase(userDataPath: string): DB {
  const dbPath = path.join(userDataPath, 'fridge.db')
  const db = new Database(dbPath)

  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS ingredient_catalog (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      canonical_name TEXT    NOT NULL UNIQUE,
      default_unit   TEXT    NOT NULL,
      category       TEXT
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      name              TEXT    NOT NULL,
      catalog_id        INTEGER REFERENCES ingredient_catalog(id),
      quantity          REAL    NOT NULL,
      unit              TEXT    NOT NULL,
      category          TEXT,
      expiration_date   TEXT,
      calories_per_unit REAL,
      added_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meal_log (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      date                  TEXT    NOT NULL,
      description           TEXT    NOT NULL,
      estimated_calories    REAL    NOT NULL,
      ingredients_used_json TEXT,
      created_at            TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      name             TEXT    NOT NULL,
      ingredients_json TEXT    NOT NULL,
      instructions     TEXT    NOT NULL,
      tags             TEXT,
      times_cooked     INTEGER NOT NULL DEFAULT 0,
      last_cooked_at   TEXT,
      created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meal_plan (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      date       TEXT    NOT NULL,
      meal_slot  TEXT    NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner')),
      recipe_id  INTEGER REFERENCES recipes(id),
      free_text  TEXT,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shopping_list (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      item_name  TEXT    NOT NULL,
      quantity   TEXT    NOT NULL,
      reason     TEXT    NOT NULL CHECK (reason IN ('manual', 'auto')),
      checked    INTEGER NOT NULL DEFAULT 0,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    );
  `)

  // Add columns to existing tables that predate the catalog — safe no-ops if already present
  const migrations = [
    'ALTER TABLE ingredients ADD COLUMN catalog_id INTEGER REFERENCES ingredient_catalog(id)',
    'ALTER TABLE recipes ADD COLUMN times_cooked INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE recipes ADD COLUMN last_cooked_at TEXT',
    'ALTER TABLE meal_log ADD COLUMN recipe_id INTEGER REFERENCES recipes(id)',
  ]
  for (const stmt of migrations) {
    try { db.exec(stmt) } catch { /* column already exists */ }
  }

  // Seed the ingredient catalog — INSERT OR IGNORE is idempotent
  db.exec(`INSERT OR IGNORE INTO ingredient_catalog (canonical_name, default_unit, category) VALUES
    -- Dairy
    ('Oeufs',              'pcs',  'Dairy'),
    ('Beurre',             'g',    'Dairy'),
    ('Lait',               'mL',   'Dairy'),
    ('Fromage',            'g',    'Dairy'),
    ('Crème fraîche',      'mL',   'Dairy'),
    ('Crème liquide',      'mL',   'Dairy'),
    ('Yaourt',             'pcs',  'Dairy'),
    ('Parmesan',           'g',    'Dairy'),
    ('Gruyère',            'g',    'Dairy'),
    ('Mozzarella',         'g',    'Dairy'),
    ('Emmental',           'g',    'Dairy'),
    ('Camembert',          'pcs',  'Dairy'),
    -- Produce
    ('Tomates',            'pcs',  'Produce'),
    ('Oignons',            'pcs',  'Produce'),
    ('Ail',                'pcs',  'Produce'),
    ('Carottes',           'pcs',  'Produce'),
    ('Pommes de terre',    'g',    'Produce'),
    ('Courgettes',         'pcs',  'Produce'),
    ('Poivrons',           'pcs',  'Produce'),
    ('Champignons',        'g',    'Produce'),
    ('Épinards',           'g',    'Produce'),
    ('Salade',             'pcs',  'Produce'),
    ('Citron',             'pcs',  'Produce'),
    ('Citron vert',        'pcs',  'Produce'),
    ('Pommes',             'pcs',  'Produce'),
    ('Bananes',            'pcs',  'Produce'),
    ('Avocats',            'pcs',  'Produce'),
    ('Concombre',          'pcs',  'Produce'),
    ('Brocoli',            'pcs',  'Produce'),
    ('Poireaux',           'pcs',  'Produce'),
    -- Meat / Fish
    ('Poulet',             'g',    'Meat'),
    ('Boeuf haché',        'g',    'Meat'),
    ('Lardons',            'g',    'Meat'),
    ('Jambon',             'g',    'Meat'),
    ('Saumon',             'g',    'Fish'),
    ('Thon',               'g',    'Fish'),
    ('Crevettes',          'g',    'Fish'),
    -- Grains / Starch
    ('Farine',             'g',    'Grains'),
    ('Riz',                'g',    'Grains'),
    ('Pâtes',              'g',    'Grains'),
    ('Pain',               'pcs',  'Grains'),
    ('Flocons d''avoine',  'g',    'Grains'),
    ('Quinoa',             'g',    'Grains'),
    ('Semoule',            'g',    'Grains'),
    -- Pantry
    ('Huile d''olive',     'mL',   'Pantry'),
    ('Huile',              'mL',   'Pantry'),
    ('Vinaigre',           'mL',   'Pantry'),
    ('Moutarde',           'g',    'Pantry'),
    ('Sauce tomate',       'mL',   'Pantry'),
    ('Bouillon de poulet', 'mL',   'Pantry'),
    ('Sucre',              'g',    'Pantry'),
    ('Miel',               'g',    'Pantry'),
    ('Levure chimique',    'g',    'Pantry'),
    ('Lentilles',          'g',    'Pantry'),
    ('Haricots rouges',    'g',    'Pantry'),
    ('Pois chiches',       'g',    'Pantry'),
    ('Sauce soja',         'mL',   'Pantry'),
    -- Condiments
    ('Ketchup',            'g',    'Condiments'),
    ('Mayonnaise',         'g',    'Condiments'),
    ('Tahini',             'g',    'Condiments'),
    -- Spices
    ('Sel',                'g',    'Spices'),
    ('Poivre',             'g',    'Spices'),
    ('Cumin',              'g',    'Spices'),
    ('Paprika',            'g',    'Spices'),
    ('Curry',              'g',    'Spices'),
    ('Herbes de Provence', 'g',    'Spices'),
    ('Thym',               'g',    'Spices'),
    ('Romarin',            'g',    'Spices'),
    ('Cannelle',           'g',    'Spices'),
    ('Piment',             'g',    'Spices'),
    ('Curcuma',            'g',    'Spices'),
    ('Coriandre',          'g',    'Spices')
  `)

  // Best-effort migration: link existing ingredient rows to catalog entries by name
  db.prepare(`
    UPDATE ingredients
    SET catalog_id = (
      SELECT id FROM ingredient_catalog
      WHERE LOWER(canonical_name) = LOWER(ingredients.name)
    )
    WHERE catalog_id IS NULL
  `).run()

  return db
}
