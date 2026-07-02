/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{js,ts,jsx,tsx}'
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Base backgrounds
        'void':        '#0D0B0A',
        'panel':       '#181310',
        // Primary palette
        'paper-white': '#EEE8DF',
        'blood-red':   '#C41C1C',
        'warn-yellow': '#C88A0C',
        'ink-muted':   '#6A6055',
        // Legacy token names — remapped to new palette so existing class names auto-update
        'cp-yellow':   '#C41C1C',   // was electric yellow → blood-red (primary action)
        'cp-cyan':     '#C88A0C',   // was cyan → warm amber (informational/data)
        'cp-magenta':  '#C41C1C',   // was magenta → blood-red (danger/error)
        'cp-primary':  '#EEE8DF',   // was cool gray → warm paper-white
        'cp-muted':    '#6A6055',   // was cool muted → warm ink-muted
      },
      fontFamily: {
        chakra:   ['"Chakra Petch"', 'sans-serif'],
        rajdhani: ['Rajdhani', 'sans-serif'],
        mono:     ['"Share Tech Mono"', '"Courier New"', 'monospace'],
      },
      boxShadow: {
        'ink-drop': '3px 3px 0 rgba(196,28,28,0.5)',
        'ink-hard': '4px 4px 0 rgba(0,0,0,0.7)',
      },
    }
  },
  plugins: []
}
