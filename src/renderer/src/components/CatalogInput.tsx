import { useState, useRef, useEffect } from 'react'
import type { IngredientCatalog } from '../../../../shared/types'

interface Props {
  value: string
  onChange: (value: string) => void
  onCatalogMatch: (entry: IngredientCatalog | null) => void
  catalog: IngredientCatalog[]
  placeholder?: string
  required?: boolean
  inputRef?: React.RefObject<HTMLInputElement>
  className?: string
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

export default function CatalogInput({
  value,
  onChange,
  onCatalogMatch,
  catalog,
  placeholder,
  required,
  inputRef: externalRef,
  className,
}: Props): JSX.Element {
  const [open, setOpen] = useState(false)
  const [suggestion, setSuggestion] = useState<IngredientCatalog | null>(null)
  const internalRef = useRef<HTMLInputElement>(null)
  const inputRef = externalRef ?? internalRef
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const lower = value.toLowerCase()

  const matches =
    lower.length >= 1
      ? catalog
          .filter((c) => c.canonical_name.toLowerCase().includes(lower))
          .slice(0, 6)
      : []

  useEffect(() => {
    if (lower.length < 3 || matches.length > 0) {
      setSuggestion(null)
      return
    }
    let best: IngredientCatalog | null = null
    let bestDist = 3
    for (const entry of catalog) {
      const dist = levenshtein(lower, entry.canonical_name.toLowerCase())
      if (dist < bestDist) {
        bestDist = dist
        best = entry
      }
    }
    setSuggestion(best)
  }, [lower, matches.length, catalog])

  function handleSelect(entry: IngredientCatalog) {
    onChange(entry.canonical_name)
    onCatalogMatch(entry)
    setOpen(false)
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    onChange(e.target.value)
    onCatalogMatch(null)
    setOpen(true)
  }

  function handleBlur() {
    closeTimer.current = setTimeout(() => setOpen(false), 150)
  }

  function handleFocus() {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    if (value.length > 0) setOpen(true)
  }

  function handleMouseDown() {
    if (closeTimer.current) clearTimeout(closeTimer.current)
  }

  useEffect(() => {
    if (!value.trim()) {
      onCatalogMatch(null)
      return
    }
    const exact = catalog.find(
      (c) => c.canonical_name.toLowerCase() === value.trim().toLowerCase()
    )
    if (exact) onCatalogMatch(exact)
  }, [value, catalog]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative">
      <input
        ref={inputRef}
        required={required}
        value={value}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
      />

      {open && matches.length > 0 && (
        <ul
          onMouseDown={handleMouseDown}
          className="absolute z-50 top-full left-0 right-0 mt-1 bg-panel border border-cp-cyan/30 shadow-xl overflow-hidden"
          style={{ clipPath: 'polygon(6px 0%,100% 0%,100% calc(100% - 6px),calc(100% - 6px) 100%,0% 100%,0% 6px)' }}
        >
          {matches.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => handleSelect(entry)}
                className="w-full text-left px-3 py-2 text-sm text-cp-primary hover:bg-cp-cyan/10 flex items-center justify-between gap-2 transition-colors"
              >
                <span>{entry.canonical_name}</span>
                <span className="text-xs text-cp-muted font-rajdhani flex-shrink-0">
                  {entry.default_unit}
                  {entry.category ? ` · ${entry.category}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!open && suggestion && matches.length === 0 && (
        <p className="mt-1 text-xs text-cp-yellow">
          Did you mean{' '}
          <button
            type="button"
            onClick={() => {
              handleSelect(suggestion)
              setSuggestion(null)
            }}
            className="underline hover:text-cp-yellow/70 transition-colors"
          >
            {suggestion.canonical_name}
          </button>
          ?
        </p>
      )}
    </div>
  )
}
