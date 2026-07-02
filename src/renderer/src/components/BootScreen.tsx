import { useState, useEffect } from 'react'

const LINES = [
  'NUTRIENT.CACHE v2.7.1 — BOOT SEQUENCE INITIATED',
  'INITIALIZING ASSET MANIFEST MODULE........... [OK]',
  'SCANNING LOCAL CATALOG NODES................. [OK]',
  'NEURAL SYNTHESIS ENGINE — ONLINE',
  'ESTABLISHING ANTHROPIC CORTEX LINK........... [OK]',
  'AUTHENTICATING TASTE PROFILE................. [OK]',
  'CALORIC TRACKER — ARMED',
  'DEGRADATION WATCHDOG — ARMED',
  'PROCUREMENT MATRIX — SYNCHRONIZED',
  'SUSTENANCE SCHEDULER — STANDBY',
  'COMMAND PIPELINE — LISTENING',
  '> ALL SYSTEMS NOMINAL. LAUNCHING INTERFACE…',
]

export default function BootScreen({ onDone }: { onDone: () => void }): JSX.Element {
  const [visible, setVisible] = useState(0)
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    let i = 0
    const tick = setInterval(() => {
      i += 1
      setVisible(i)
      if (i >= LINES.length) {
        clearInterval(tick)
        setTimeout(() => setExiting(true), 300)
        setTimeout(onDone, 780)
      }
    }, 105)
    return () => clearInterval(tick)
  }, [onDone])

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col justify-center cursor-pointer select-none ${exiting ? 'boot-tear-exit' : ''}`}
      style={{ background: '#080605' }}
      onClick={onDone}
    >
      {/* Paper grain */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'repeating-linear-gradient(14deg, rgba(210,190,150,0.025) 0px, rgba(210,190,150,0.025) 1px, transparent 1px, transparent 9px)',
        }}
      />
      {/* Scanlines — strong on boot */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'repeating-linear-gradient(0deg, transparent 0px, transparent 3px, rgba(0,0,0,0.12) 3px, rgba(0,0,0,0.12) 4px)',
        }}
      />

      {/* Sidebar accent on boot */}
      <div
        className="absolute left-0 top-0 bottom-0 pointer-events-none"
        style={{ width: '3px', background: 'linear-gradient(to bottom, transparent, rgba(196,28,28,0.8) 30%, rgba(196,28,28,0.8) 70%, transparent)', boxShadow: '0 0 12px rgba(196,28,28,0.4)' }}
      />

      <div className="px-12 md:px-20">
        {/* Logo block */}
        <div className="mb-10">
          <div className="flex items-baseline gap-5 mb-2">
            <h1
              className="font-chakra font-bold uppercase text-blood-red"
              style={{
                fontSize: '36px',
                letterSpacing: '0.28em',
                textShadow: '4px 4px 0 rgba(0,0,0,0.8), -1px 0 0 rgba(200,138,12,0.25)',
              }}
            >
              NUTRIENT.CACHE
            </h1>
            <span className="font-mono text-cp-muted" style={{ fontSize: '10px', letterSpacing: '0.3em', opacity: 0.6 }}>
              v2.7.1
            </span>
          </div>
          <p className="font-mono uppercase" style={{ fontSize: '10px', color: '#6A6055', letterSpacing: '0.25em' }}>
            Jarvis Module 01 — Pantry Cortex Interface
          </p>
          <div className="mt-3" style={{ height: '1px', width: '320px', background: 'rgba(196,28,28,0.5)', boxShadow: '0 0 6px rgba(196,28,28,0.4)' }} />
        </div>

        {/* Boot lines */}
        <div className="space-y-1.5 font-mono max-w-2xl" style={{ fontSize: '12px' }}>
          {LINES.slice(0, visible).map((line, i) => (
            <div
              key={i}
              className={`flex items-center gap-3 ${i === visible - 1 ? 'boot-line-active' : 'opacity-45'}`}
            >
              <span style={{ color: '#6A6055', fontSize: '9px', width: '20px', flexShrink: 0, letterSpacing: '0.05em' }}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <span style={{ color: i === visible - 1 ? '#EEE8DF' : '#6A6055' }}>
                {line}
              </span>
              {i === visible - 1 && (
                <span className="boot-cursor text-blood-red font-bold">█</span>
              )}
            </div>
          ))}
        </div>

        {/* Progress bar */}
        <div className="mt-8 max-w-2xl">
          <div style={{ height: '2px', background: 'rgba(238,232,223,0.06)' }}>
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${(visible / LINES.length) * 100}%`,
                background: 'var(--blood-red)',
                boxShadow: '0 0 8px rgba(196,28,28,0.9), 0 0 16px rgba(196,28,28,0.3)',
              }}
            />
          </div>
          <div className="flex justify-between mt-1.5">
            <span className="font-mono uppercase" style={{ fontSize: '8px', color: '#6A6055', opacity: 0.5, letterSpacing: '0.15em' }}>
              BOOT PROGRESS
            </span>
            <span className="data-readout" style={{ fontSize: '8px' }}>
              {Math.round((visible / LINES.length) * 100)}%
            </span>
          </div>
        </div>
      </div>

      {/* Skip hint */}
      <p className="absolute bottom-5 right-8 font-mono uppercase" style={{ fontSize: '9px', color: '#6A6055', opacity: 0.35, letterSpacing: '0.2em' }}>
        Click to skip
      </p>

      {/* Ink splatter */}
      <svg className="absolute top-6 right-8" width="90" height="66" viewBox="0 0 90 66" fill="none" style={{ opacity: 0.12 }}>
        <ellipse cx="45" cy="33" rx="43" ry="27" fill="#C41C1C" />
        <ellipse cx="22" cy="54" rx="14" ry="9"  fill="#C41C1C" />
        <ellipse cx="70" cy="15" rx="12" ry="8"  fill="#C41C1C" />
        <circle cx="7"  cy="20" r="5"  fill="#C41C1C" />
        <circle cx="82" cy="57" r="4"  fill="#C41C1C" />
      </svg>

      <svg className="absolute bottom-10 left-12" width="60" height="45" viewBox="0 0 60 45" fill="none" style={{ opacity: 0.08 }}>
        <ellipse cx="30" cy="22" rx="28" ry="18" fill="#C41C1C" />
        <circle cx="6"  cy="38" r="6"  fill="#C41C1C" />
        <circle cx="54" cy="6"  r="4"  fill="#C41C1C" />
      </svg>
    </div>
  )
}
