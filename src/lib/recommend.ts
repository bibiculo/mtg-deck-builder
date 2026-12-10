import { buildDeck, scorePool, fitsIdentity, ROLE_LABEL, isBasicLand, normName, ROLE_TARGET, scoreCard, type BuiltDeck, type CommanderInsight, type Role, type ScoredCard } from './analysis'
import { fetchCardsByName, identityQuery, searchCards } from './scryfall'
import { fetchEdhrecCommander, toInsight, type EdhrecCard } from './edhrec'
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
  /** Todas tus cartas que caben en la identidad, puntuadas (con EDHREC si está activo). */
  pool: ScoredCard[]
  missing: MissingCard[]
  source: 'scryfall' | 'edhrec'
  edhrecFailed: boolean
}

/**
 * Analiza un comandante: monta el mazo con tus cartas y busca las mejores cartas que te faltan.
 * Con `useEdhrec` intenta usar las listas de EDHREC; si no responden, usa búsquedas de Scryfall.
 */
export async function analyzeCommander(
  commander: CardData,
  owned: OwnedCard[],
  { useEdhrec = false, limit = 40 }: { useEdhrec?: boolean; limit?: number } = {},
): Promise<CommanderAnalysis> {
  const ownedNames = new Set(owned.map((o) => normName(o.name)))
  let insight: CommanderInsight | undefined
  let edhrecCards: EdhrecCard[] | null = null
  let edhrecFailed = false
  if (useEdhrec) {
    edhrecCards = await fetchEdhrecCommander(commander.name)
    if (edhrecCards && edhrecCards.length) insight = toInsight(edhrecCards)
    else edhrecFailed = true
  }
  const deck = buildDeck(commander, owned, insight)

  const candidates = new Map<string, { card: CardData; why: string }>()
  const add = (cards: CardData[], why: string) => {
    for (const c of cards) {
      const n = normName(c.name)
      if (ownedNames.has(n) || n === normName(commander.name) || isBasicLand(c)) continue
      if (!c.commanderLegal || !fitsIdentity(c, commander.colorIdentity)) continue
      if (!candidates.has(n)) candidates.set(n, { card: c, why })
    }
  }

  if (insight && edhrecCards) {
    const top = edhrecCards
      .filter((c) => !ownedNames.has(normName(c.name)))
      .sort((a, b) => b.inclusion + b.synergy - (a.inclusion + a.synergy))
      .slice(0, 75)
    const { cards } = await fetchCardsByName(top.map((c) => c.name))
    add(cards, 'Recomendada en EDHREC')
  } else {
    const idq = `${identityQuery(commander.colorIdentity)} legal:commander -t:basic`
    if (deck.themes.length) {
      add(await searchCards(`${idq} (${deck.themes.map((t) => t.query).join(' or ')})`), 'Encaja con los temas')
    }
    for (const [role, tag] of Object.entries(ROLE_TAG) as [Exclude<Role, 'land' | 'other'>, string][]) {
      if (deck.roleCounts[role] < ROLE_TARGET[role]) add(await searchCards(`${idq} ${tag}`), `Refuerza: ${ROLE_LABEL[role].toLowerCase()}`)
    }
    add(await searchCards(idq), 'Muy jugada en Commander')
  }

  const missing: MissingCard[] = [...candidates.values()]
    .map(({ card, why }) => {
      const s = scoreCard(card, deck.themes, insight)
      // Si al mazo le falta un rol, las cartas de ese rol suben.
      const gap = s.role !== 'other' && s.role !== 'land' && deck.roleCounts[s.role] < ROLE_TARGET[s.role] ? 1 : 0
      return { card, ...s, score: s.score + gap, why }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)

  return { deck, pool: scorePool(commander, owned, insight, deck.themes), missing, source: insight ? 'edhrec' : 'scryfall', edhrecFailed }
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
