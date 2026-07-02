import { useState, type FormEvent, type KeyboardEvent } from 'react'

interface Props {
  onSubmit: (text: string) => void
  loading: boolean
  error: string
  info?: string
  disabled?: boolean
}

const PLACEHOLDER = `e.g. "J'ai acheté 6 œufs"  ·  "I had scrambled eggs for lunch"`

const QUICK_CMDS = [
  { label: 'WHAT CAN I COOK?',   text: 'What can I cook?' },
  { label: 'SHOPPING LIST',       text: 'Generate a shopping list' },
  { label: 'LOG INTAKE',          text: 'I just ate ' },
  { label: '3-DAY PLAN',          text: 'Plan my meals for the next 3 days' },
]

export default function CommandBar({ onSubmit, loading, error, info, disabled }: Props): JSX.Element {
  const [text, setText] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = text.trim()
    if (!trimmed || loading || disabled) return
    onSubmit(trimmed)
    setText('')
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      const trimmed = text.trim()
      if (!trimmed || loading || disabled) return
      onSubmit(trimmed)
      setText('')
    }
  }

  return (
    <footer className="terminal-bar flex-none">
      {/* Terminal output lines */}
      {(info || error) && (
        <div className="mb-2 space-y-0.5">
          {info && !error && (
            <p className="terminal-output-line text-cp-cyan">[SYS] {info}</p>
          )}
          {error && (
            <p className="terminal-output-line text-blood-red">[ERR] {error}</p>
          )}
        </div>
      )}

      {/* Quick command chips */}
      {!text && !loading && !disabled && (
        <div className="flex gap-1.5 mb-2.5 flex-wrap">
          {QUICK_CMDS.map((cmd) => (
            <button
              key={cmd.text}
              type="button"
              onClick={() => setText(cmd.text)}
              className="font-mono text-cp-muted/50 border border-cp-muted/12 hover:border-cp-muted/40 hover:text-cp-primary px-2 py-0.5 transition-colors"
              style={{ fontSize: '9px', letterSpacing: '0.04em' }}
            >
              {cmd.label}
            </button>
          ))}
        </div>
      )}

      {/* Input row */}
      <form onSubmit={handleSubmit} className="flex items-center gap-3">
        {/* Mic placeholder */}
        <button
          type="button"
          disabled
          title="Neural audio input — offline"
          className="flex-none text-cp-muted/25 cursor-not-allowed"
          aria-label="Voice input (not yet available)"
        >
          <MicIcon />
        </button>

        {/* Prompt prefix */}
        <span className="terminal-prompt">QUERY SYS &gt;</span>

        {/* Text input */}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading || disabled}
          rows={1}
          placeholder={PLACEHOLDER}
          className="terminal-input disabled:opacity-40"
          style={{ maxHeight: '5rem', overflowY: 'auto' }}
        />

        {/* Submit */}
        <button
          type="submit"
          disabled={!text.trim() || loading || disabled}
          className="btn-primary px-4 py-2 text-xs flex-shrink-0 flex items-center gap-1.5"
        >
          {loading ? <Spinner /> : <ExecLabel />}
        </button>
      </form>
    </footer>
  )
}

function ExecLabel() {
  return (
    <span className="font-chakra uppercase tracking-widest" style={{ fontSize: '10px' }}>
      EXEC
    </span>
  )
}

function MicIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="22" />
      <line x1="8" y1="22" x2="16" y2="22" />
    </svg>
  )
}

function Spinner() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="animate-spin">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  )
}
