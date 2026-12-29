/** Unidad de medida elegida en Ajustes. */
export type Units = 'metric' | 'imperial'

/**
 * FORMATO Y LECTURA DE MEDIDAS
 * ---------------------------------------------------------------------------
 * El dominio SIEMPRE está en centímetros. Aquí sólo se decide cómo se MUESTRAN y se ESCRIBEN
 * las medidas según la preferencia del usuario (métrico / imperial). 1″ = 2,54 cm; 1′ = 12″.
 */

export const CM_PER_IN = 2.54
export const IN_PER_FT = 12

const round1 = (n: number) => Math.round(n * 10) / 10

const GLYPHS: Record<string, string> = { '1/2': '½', '1/4': '¼', '3/4': '¾', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' }
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/** Fracción legible (`½`, `¾`, `3/16`…) para `num/den` de pulgada; '' si es 0. */
function fracText(num: number, den: number): string {
  if (num === 0) return ''
  const g = gcd(num, den)
  const key = `${num / g}/${den / g}`
  return GLYPHS[key] ?? key
}

export interface LengthOpts {
  /** Fracción mínima de pulgada: 2 = ½″ (por defecto), 4 = ¼″, 8 = ⅛″. */
  frac?: 2 | 4 | 8
  /** Métrico: omite la unidad. Imperial: sólo pulgadas (sin pies), sin símbolo ″ final. */
  bare?: boolean
}

/** Pulgadas (con fracción) a texto: `10½`, `½`, `0`. */
function inchesText(wholeIn: number, num: number, den: number): string {
  const f = fracText(num, den)
  return f ? (wholeIn > 0 ? `${wholeIn}${f}` : f) : String(wholeIn)
}

/** Redondea cm a la fracción de pulgada más cercana y lo reparte en pies / pulgadas / fracción. */
function splitImperial(cm: number, frac: number): { neg: boolean; ft: number; inch: number; num: number; totalIn: number } {
  const neg = cm < 0
  const q = Math.round((Math.abs(cm) / CM_PER_IN) * frac)
  const whole = Math.floor(q / frac)
  return { neg, ft: Math.floor(whole / IN_PER_FT), inch: whole % IN_PER_FT, num: q % frac, totalIn: whole }
}

/** `147` → "147 cm" / `9′ 4″`, `4′ 10½″`; bajo 1 pie sólo pulgadas (`23½″`). */
export function formatLength(cm: number, units: Units, opts: LengthOpts = {}): string {
  if (units === 'metric') return opts.bare ? String(round1(cm)) : `${round1(cm)} cm`
  const frac = opts.frac ?? 2
  const s = splitImperial(cm, frac)
  const sign = s.neg && (s.totalIn > 0 || s.num > 0) ? '−' : ''
  if (opts.bare) return `${sign}${inchesText(s.totalIn, s.num, frac)}`
  if (s.ft === 0) return `${sign}${inchesText(s.inch, s.num, frac)}″`
  if (s.inch === 0 && s.num === 0) return `${sign}${s.ft}′`
  return `${sign}${s.ft}′ ${inchesText(s.inch, s.num, frac)}″`
}

/** Medida compacta de mueble: métrico "40×40×190 cm"; imperial en pulgadas `15¾×15¾×74¾″`. */
export function formatDims(cms: number[], units: Units): string {
  if (units === 'metric') return `${cms.map((c) => round1(c)).join('×')} cm`
  return `${cms.map((c) => formatLength(c, 'imperial', { bare: true, frac: 4 })).join('×')}″`
}

/** Área desde m²: "33.6 m²" / "362 ft²". */
export function formatArea(m2: number, units: Units): string {
  if (units === 'metric') return `${m2.toFixed(1)} m²`
  return `${Math.round(m2 * 10.7639104)} ft²`
}

/** Metros ("1.47 m") en métrico; en imperial no hay equivalente aparte (devuelve ''). */
export function formatMeters(cm: number, units: Units): string {
  return units === 'metric' ? `${(cm / 100).toFixed(2)} m` : ''
}

/* ------------------------------------------------------------------ lectura */

const Q = String.raw`(?:\d+(?:\.\d+)?(?:\s+\d+\s*/\s*\d+)?|\d+\s*/\s*\d+)`
const FT_U = String.raw`(?:'|ft|feet|foot)`
const IN_U = String.raw`(?:"|in|inch|inches)`
const RE_IMP = new RegExp(`^(-)?(?:(${Q})\\s*${FT_U}\\s*)?(?:(${Q})\\s*(${IN_U})?)?$`)
const RE_METRIC = new RegExp(`^(-)?(${Q})\\s*(mm|cm|m)$`)

/** "10", "10.5", "1/2", "10 1/2" → número. */
function qv(s: string): number {
  return s
    .trim()
    .split(/\s+/)
    .join(' ')
    .split(' ')
    .reduce((acc, part) => {
      const m = part.match(/^(\d+)\s*\/\s*(\d+)$/)
      return acc + (m ? Number(m[1]) / Number(m[2]) : Number(part))
    }, 0)
}

/**
 * Lee una medida escrita por la persona y la devuelve en cm (o null si no se entiende).
 * Acepta `285`, `285 cm`, `2.85 m`, `9' 4"`, `9′4″`, `9 ft 4 in`, `112"`, `112 in`, `4' 10 1/2"`, `10.5`.
 * Un número sin unidad se interpreta en la unidad activa (cm o pulgadas).
 */
export function parseLength(text: string, units: Units): number | null {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/[′’‘`´]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/''/g, '"')
    .replace(/[−–]/g, '-')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\s*,\s*/g, ' ')
  if (!t) return null
  const mm = t.match(RE_METRIC)
  if (mm) {
    const n = qv(mm[2])
    const cm = mm[3] === 'm' ? n * 100 : mm[3] === 'mm' ? n / 10 : n
    return mm[1] ? -cm : cm
  }
  const m = t.match(RE_IMP)
  if (!m) return null
  const [, neg, ftQ, inQ, inU] = m
  if (ftQ == null && inQ == null) return null
  let cm: number
  if (ftQ == null && inU == null) {
    // número solo: en la unidad activa
    const n = qv(inQ)
    cm = units === 'imperial' ? n * CM_PER_IN : n
  } else {
    cm = ((ftQ != null ? qv(ftQ) * IN_PER_FT : 0) + (inQ != null ? qv(inQ) : 0)) * CM_PER_IN
  }
  if (!Number.isFinite(cm)) return null
  return neg ? -cm : cm
}
