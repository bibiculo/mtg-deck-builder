import { buildDeck, scorePool, fitsIdentity, ROLE_LABEL, isBasicLand, normName, pairCommanders, scoreCard, type BuiltDeck, type Role, type ScoredCard } from './analysis'
import { identityQuery, searchCards } from './scryfall'
import type { CardData, OwnedCard } from './types'

const ROLE_TAG: Partial<Record<Role, string>> = {
  ramp: 'otag:ramp',
  draw: 'otag:card-advantage',
  removal: 'otag:removal',
  wipe: 'otag:board-wipe',
}

export interface MissingCard extends ScoredCard {
  why: string
}

export interface CommanderAnalysis {
  deck: BuiltDeck
  /** Todas tus cartas que caben en la identidad, puntuadas. */
  pool: ScoredCard[]
  missing: MissingCard[]
}

/** Analiza un comandante: monta el mazo con tus cartas y busca en Scryfall las mejores cartas que te faltan. */
export async function analyzeCommander(
  first: CardData,
  owned: OwnedCard[],
  { partner, limit = 40, exclude = owned }: { partner?: CardData; limit?: number; /** Cartas que no hay que recomendar comprar, aunque no se usen en el mazo. */ exclude?: OwnedCard[] } = {},
): Promise<CommanderAnalysis> {
  const commander = partner ? pairCommanders(first, partner) : first
  const ownedNames = new Set(exclude.map((o) => normName(o.name)))
  const deck = buildDeck(first, owned, { partner })

  const candidates = new Map<string, { card: CardData; why: string }>()
  const add = (cards: CardData[], why: string) => {
    for (const c of cards) {
      const n = normName(c.name)
      if (ownedNames.has(n) || n === normName(first.name) || (partner && n === normName(partner.name)) || isBasicLand(c)) continue
      if (!c.commanderLegal || !fitsIdentity(c, commander.colorIdentity)) continue
      if (!candidates.has(n)) candidates.set(n, { card: c, why })
    }
  }

  const idq = `${identityQuery(commander.colorIdentity)} legal:commander -t:basic`
  if (deck.themes.length) {
    add(await searchCards(`${idq} (${deck.themes.map((t) => t.query).join(' or ')})`), 'Encaja con los temas')
  }
  for (const [role, tag] of Object.entries(ROLE_TAG) as [Exclude<Role, 'land' | 'other'>, string][]) {
    if (deck.roleCounts[role] < deck.targets[role]) add(await searchCards(`${idq} ${tag}`), `Refuerza: ${ROLE_LABEL[role].toLowerCase()}`)
  }
  add(await searchCards(idq), 'Muy jugada en Commander')

  const missing: MissingCard[] = [...candidates.values()]
    .map(({ card, why }) => {
      const s = scoreCard(card, deck.themes)
      // Si al mazo le falta un rol, las cartas de ese rol suben.
      const gap = s.role !== 'other' && s.role !== 'land' && deck.roleCounts[s.role] < deck.targets[s.role] ? 1 : 0
      return { card, ...s, score: s.score + gap, why }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)

  return { deck, pool: scorePool(commander, owned, deck.themes, partner ? [first, partner] : [first]), missing }
}

/** Comandantes que no tienes, ordenados por cuánto puedes montar con tu colección. */
export async function recommendCommanders(owned: OwnedCard[], limit = 24) {
  const top = await searchCards('is:commander legal:commander game:paper -t:background', { pages: 2 })
  const ownedNames = new Set(owned.map((o) => normName(o.name)))
  return top
    .filter((c) => c.canBeCommander && !ownedNames.has(normName(c.name)))
    .map((c) => ({ commander: c, deck: buildDeck(c, owned) }))
    .sort((a, b) => b.deck.buildScore - a.deck.buildScore)
    .slice(0, limit)
}

/** Cartas que más mazos tuyos mejorarían: aparecen en las listas de "faltan" de varios comandantes. */
export async function keyCardsToGet(commanders: CardData[], owned: OwnedCard[], limit = 30) {
  const counts = new Map<string, { card: CardData; score: number; for: string[] }>()
  for (const cmd of commanders) {
    const { missing } = await analyzeCommander(cmd, owned, { limit: 25 })
    for (const m of missing) {
      const k = normName(m.card.name)
      const e = counts.get(k) ?? { card: m.card, score: 0, for: [] }
      e.score += m.score
      e.for.push(cmd.name)
      counts.set(k, e)
    }
  }
  return [...counts.values()].sort((a, b) => b.for.length - a.for.length || b.score - a.score).slice(0, limit)
}
