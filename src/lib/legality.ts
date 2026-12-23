import type { CardData } from './types'
import { normName } from './names'

export interface DeckIssue {
  kind: 'size' | 'singleton' | 'identity' | 'banned' | 'illegal' | 'commander' | 'companion' | 'unknown'
  /** error = el mazo no es legal; info = conviene mirarlo. */
  level: 'error' | 'info'
  text: string
  cards?: string[]
}

const COLOR: Record<string, string> = { W: 'blanco', U: 'azul', B: 'negro', R: 'rojo', G: 'verde' }
const colorNames = (cs: string[]) => cs.map((c) => COLOR[c]).join(', ')
const NUMBER: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }

/** Cuántas copias permite Commander de una carta. */
export function maxCopies(c: CardData): number {
  if (/\bBasic\b/.test(c.typeLine) && /\bLand\b/.test(c.typeLine)) return Infinity
  if (/a deck can have any number of cards named/i.test(c.oracleText)) return Infinity
  const m = c.oracleText.match(/a deck can have up to (\w+) cards named/i)
  return m ? (NUMBER[m[1].toLowerCase()] ?? 1) : 1
}

const isBackground = (c: CardData) => /\bBackground\b/.test(c.typeLine) && /Legendary/.test(c.typeLine)
const isDoctor = (c: CardData) => /Time Lord Doctor/.test(c.typeLine)
/** Etiqueta de los compañeros con apellido: «Partner—Survivors», «Friends forever»… */
const partnerGroup = (c: CardData) => {
  if (/^friends forever/im.test(c.oracleText)) return 'friends forever'
  const m = c.oracleText.match(/^partner\s*[—–-]\s*([^\n(]+)/im)
  return m ? m[1].trim().toLowerCase() : null
}
const partnerWith = (c: CardData) => c.oracleText.match(/^partner with ([^\n(]+)/im)?.[1].trim() ?? null
const plainPartner = (c: CardData) => /^partner\s*($|\()/im.test(c.oracleText)
const choosesBackground = (c: CardData) => /choose a background/i.test(c.oracleText)
const doctorsCompanion = (c: CardData) => /^doctor's companion/im.test(c.oracleText)

/** ¿Este comandante puede llevar a otro al lado? */
export const canHavePartner = (c: CardData) => plainPartner(c) || !!partnerGroup(c) || !!partnerWith(c) || choosesBackground(c) || doctorsCompanion(c) || isDoctor(c) || isBackground(c)

/** ¿Pueden ser comandantes juntos? */
export function canPair(a: CardData, b: CardData): boolean {
  if (normName(a.name) === normName(b.name)) return false
  if (plainPartner(a) && plainPartner(b)) return true
  const ga = partnerGroup(a)
  if (ga && ga === partnerGroup(b)) return true
  const wa = partnerWith(a)
  if (wa && normName(wa) === normName(b.name)) return true
  return (choosesBackground(a) && isBackground(b)) || (choosesBackground(b) && isBackground(a)) || (doctorsCompanion(a) && isDoctor(b)) || (doctorsCompanion(b) && isDoctor(a))
}

/** Búsqueda de Scryfall con las cartas que pueden acompañar a este comandante. */
export function partnerQuery(c: CardData): string | null {
  const w = partnerWith(c)
  if (w) return `!"${w}"`
  const g = partnerGroup(c)
  if (g) return `is:commander legal:commander o:"${g}"`
  if (plainPartner(c)) return 'is:commander legal:commander keyword:partner -o:"partner with" -o:"partner—"'
  if (choosesBackground(c)) return 't:background legal:commander'
  if (isBackground(c)) return 'is:commander legal:commander o:"choose a background"'
  if (doctorsCompanion(c)) return 't:"time lord doctor" legal:commander'
  if (isDoctor(c)) return 'is:commander legal:commander o:"doctor\'s companion"'
  return null
}

export const hasCompanion = (c: CardData) => /^companion\s*[—–-]/im.test(c.oracleText)

export interface DeckToCheck {
  commander: CardData | null
  partner?: CardData | null
  companion?: CardData | null
  /** Cartas del mazo sin contar comandantes. `card` falta si no se ha reconocido. */
  cards: { name: string; qty: number; card?: CardData }[]
}

/** Revisa las reglas de construcción de Commander y devuelve los problemas, de más a menos grave. */
export function checkDeck(d: DeckToCheck): DeckIssue[] {
  const out: DeckIssue[] = []
  const { commander, partner, companion } = d
  if (!commander) out.push({ kind: 'commander', level: 'error', text: 'El mazo no tiene comandante.' })
  else {
    const alone = commander.canBeCommander || (partner && isBackground(commander) && canPair(commander, partner))
    if (commander.legality === 'banned') out.push({ kind: 'banned', level: 'error', text: `${commander.name} está prohibida en Commander.` })
    else if (!alone) out.push({ kind: 'commander', level: 'error', text: `${commander.name} no puede ser comandante.` })
  }
  if (commander && partner) {
    if (partner.legality === 'banned') out.push({ kind: 'banned', level: 'error', text: `${partner.name} está prohibida en Commander.` })
    if (!canPair(commander, partner))
      out.push({ kind: 'commander', level: 'error', text: `${commander.name} y ${partner.name} no pueden ser comandantes a la vez: ninguna de sus reglas (compañero, trasfondo…) los une.` })
  }

  const total = d.cards.reduce((a, c) => a + c.qty, 0) + (commander ? 1 : 0) + (partner ? 1 : 0)
  if (total !== 100)
    out.push({ kind: 'size', level: 'error', text: total < 100 ? `Tiene ${total} cartas: ${total === 99 ? 'falta' : 'faltan'} ${100 - total} para llegar a 100.` : `Tiene ${total} cartas: ${total === 101 ? 'sobra' : 'sobran'} ${total - 100}.` })

  const banned: string[] = [], illegal: string[] = [], off: string[] = [], repeated: string[] = [], unknown: string[] = []
  const identity = [...new Set([...(commander?.colorIdentity ?? []), ...(partner?.colorIdentity ?? [])])]
  const commanders = new Set([commander, partner].filter((c): c is CardData => !!c).map((c) => normName(c.name)))
  const list = companion ? [...d.cards, { name: companion.name, qty: 1, card: companion }] : d.cards
  const qty = new Map<string, { name: string; qty: number; max: number }>()
  for (const { name, qty: n, card } of list) {
    if (!card) {
      unknown.push(name)
      continue
    }
    const k = normName(card.name)
    const q = qty.get(k) ?? { name: card.name, qty: commanders.has(k) ? 1 : 0, max: maxCopies(card) }
    q.qty += n
    qty.set(k, q)
    if (card.legality === 'banned') banned.push(card.name)
    else if (!card.commanderLegal) illegal.push(card.name)
    if (commander && !card.colorIdentity.every((c) => identity.includes(c))) off.push(card.name)
  }
  for (const q of qty.values()) if (q.qty > q.max) repeated.push(`${q.name} (${q.qty})`)

  if (banned.length) out.push({ kind: 'banned', level: 'error', text: banned.length === 1 ? 'Carta prohibida en Commander' : 'Cartas prohibidas en Commander', cards: banned })
  if (off.length)
    out.push({ kind: 'identity', level: 'error', text: `Fuera de la identidad de color (${identity.length ? colorNames(identity) : 'incoloro'})`, cards: off })
  if (repeated.length) out.push({ kind: 'singleton', level: 'error', text: 'Repetidas: solo se permite una copia de cada carta', cards: repeated })
  if (illegal.length) out.push({ kind: 'illegal', level: 'error', text: 'No son legales en Commander', cards: illegal })
  if (companion) {
    if (!hasCompanion(companion)) out.push({ kind: 'companion', level: 'error', text: `${companion.name} no tiene la habilidad «companion».` })
    else out.push({ kind: 'companion', level: 'info', text: `${companion.name} va fuera de las 100 cartas. Comprueba a mano que el mazo cumple su condición: «${companion.oracleText.match(/^companion\s*[—–-]\s*([^\n(]+)/im)?.[1].trim() ?? ''}»` })
  }
  if (unknown.length) out.push({ kind: 'unknown', level: 'info', text: 'No reconocidas: no se han podido comprobar', cards: unknown })
  return out
}
