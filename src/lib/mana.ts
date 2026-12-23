import type { CardData } from './types'

export const COLORS = ['W', 'U', 'B', 'R', 'G'] as const
export const COLOR_NAME: Record<string, string> = { W: 'Blanco', U: 'Azul', B: 'Negro', R: 'Rojo', G: 'Verde' }

export interface DeckLine {
  name: string
  qty: number
  card?: CardData
}

const BASIC_COLOR: Record<string, string> = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' }
const isLand = (c: CardData) => /\bLand\b/.test(c.frontType || c.typeLine)

/** Colores de maná que da una carta dentro de esta identidad. */
export function producedBy(line: DeckLine, identity: string[]): string[] {
  const basic = BASIC_COLOR[line.name.replace('Snow-Covered ', '')]
  if (basic) return [basic]
  const c = line.card
  if (!c) return []
  const t = c.oracleText
  if (c.producedMana?.length) return c.producedMana.filter((x) => identity.includes(x))
  // Tierras que buscan otra tierra: sirven para los colores de las básicas que nombran.
  if (isLand(c) && /search your library for/i.test(t)) {
    const named = Object.entries(BASIC_COLOR).filter(([n]) => new RegExp(`\\b${n}\\b`).test(t)).map(([, x]) => x)
    return named.length ? named.filter((x) => identity.includes(x)) : /basic land/i.test(t) ? identity : []
  }
  return []
}

export interface ColorBalance {
  color: string
  /** Símbolos de este color en los costes. */
  pips: number
  pipShare: number
  /** Tierras y otras cartas que dan este color. */
  sources: number
  landSources: number
  status: 'ok' | 'low'
}

/** Fuentes de cada color frente a los símbolos que piden tus cartas. */
export function manaBalance(lines: DeckLine[], identity: string[]): ColorBalance[] {
  const pips: Record<string, number> = {}, sources: Record<string, number> = {}, lands: Record<string, number> = {}
  let landCount = 0
  for (const l of lines) {
    const land = l.card ? isLand(l.card) : l.name in BASIC_COLOR
    if (land) landCount += l.qty
    else if (l.card) for (const sym of l.card.manaCost.match(/\{[^}]+\}/g) ?? []) for (const c of COLORS) if (sym.includes(c)) pips[c] = (pips[c] ?? 0) + (sym.includes('/') ? 0.5 : 1) * l.qty
    for (const c of producedBy(l, identity)) {
      sources[c] = (sources[c] ?? 0) + l.qty
      if (land) lands[c] = (lands[c] ?? 0) + l.qty
    }
  }
  const total = Object.values(pips).reduce((a, b) => a + b, 0) || 1
  return identity.map((color) => {
    const pipShare = (pips[color] ?? 0) / total
    // Regla sencilla: la parte de tierras que da un color no debería quedarse muy por debajo de la parte de símbolos que pide.
    const landShare = landCount ? (lands[color] ?? 0) / landCount : 0
    return { color, pips: pips[color] ?? 0, pipShare, sources: sources[color] ?? 0, landSources: lands[color] ?? 0, status: (pips[color] ?? 0) > 0 && landShare < pipShare - 0.08 ? 'low' : 'ok' }
  })
}

export interface Curve {
  /** Cartas de coste 0, 1, 2… y 7 o más. */
  bars: number[]
  average: number
}

export function manaCurve(lines: DeckLine[]): Curve {
  const bars = Array(8).fill(0) as number[]
  let n = 0, sum = 0
  for (const { card, qty } of lines) {
    if (!card || isLand(card)) continue
    bars[Math.min(7, Math.floor(card.cmc))] += qty
    n += qty
    sum += card.cmc * qty
  }
  return { bars, average: n ? sum / n : 0 }
}
