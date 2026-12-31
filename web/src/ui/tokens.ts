/**
 * The values of DESIGN.md. A change goes into both files in one commit: a test compares them.
 * No other file holds a colour. Styles use `vars` from theme.css.ts.
 */
export const colors = {
  ink: 'oklch(0.38 0.028 260)',
  soft: 'oklch(0.49 0.025 260)',
  main: 'oklch(0.5 0.05 252)',
  'main-hover': 'oklch(0.45 0.05 252)',
  'on-main': 'oklch(0.985 0.005 250)',
  alert: 'oklch(0.49 0.11 27)',
  field: 'oklch(0.6 0.025 260)',
  line: 'oklch(0.38 0.028 260 / 0.12)',
  pick: 'oklch(0.9 0.05 60)',
  sheet: 'oklch(0.995 0.002 240)',
  'page-top': 'oklch(0.978 0.005 240)',
  'page-bottom': 'oklch(0.958 0.01 250)',
  'sky-a': 'oklch(0.935 0.036 238)',
  'sky-b': 'oklch(0.945 0.038 200)',
  'sky-deep': 'oklch(0.87 0.062 215)',
  'apricot-a': 'oklch(0.95 0.038 72)',
  'apricot-b': 'oklch(0.932 0.038 24)',
  'apricot-deep': 'oklch(0.885 0.068 42)',
  'meadow-a': 'oklch(0.953 0.045 122)',
  'meadow-b': 'oklch(0.94 0.04 164)',
  'meadow-deep': 'oklch(0.885 0.07 145)',
  'blossom-a': 'oklch(0.938 0.034 2)',
  'blossom-b': 'oklch(0.93 0.032 328)',
  'blossom-deep': 'oklch(0.875 0.058 348)',
  'straw-a': 'oklch(0.96 0.05 104)',
  'straw-b': 'oklch(0.948 0.045 80)',
  'straw-deep': 'oklch(0.9 0.08 94)',
  interviewer: 'oklch(0.87 0.03 250)',
} as const

const lexend = 'Lexend, system-ui, sans-serif'

export const typography = {
  title: { fontFamily: lexend, fontSize: '20px', fontWeight: 500, lineHeight: 1.3 },
  question: { fontFamily: lexend, fontSize: '18px', fontWeight: 400, lineHeight: 1.5 },
  heading: { fontFamily: lexend, fontSize: '15px', fontWeight: 500, lineHeight: 1.3 },
  subheading: { fontFamily: lexend, fontSize: '14px', fontWeight: 500, lineHeight: 1.3 },
  body: { fontFamily: lexend, fontSize: '14.5px', fontWeight: 350, lineHeight: 1.6 },
  small: { fontFamily: lexend, fontSize: '13px', fontWeight: 350, lineHeight: 1.45 },
  code: {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: '13.5px',
    fontWeight: 400,
    lineHeight: 1.55,
  },
} as const

export const rounded = {
  'question-card': '18px',
  'skill-card': '16px',
  tab: '14px',
  slip: '12px',
  sheet: '10px',
  button: '10px',
} as const

/** The light button lets a little of the page through. */
export const lightButton = 'oklch(1 0 0 / 0.66)'

/** One shadow for everything that lies on the page. */
export const lift =
  '0 0 0 1px oklch(0.45 0.03 260 / 0.05), 0 1px 2px oklch(0.45 0.03 260 / 0.06), 0 10px 26px -12px oklch(0.45 0.04 260 / 0.2)'
