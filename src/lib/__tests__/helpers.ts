import { CARD_DATA_VERSION, type CardData, type OwnedCard } from '../types'

let n = 0
export function card(p: Partial<CardData> & { name: string }): CardData {
  n++
  return {
    v: CARD_DATA_VERSION,
    id: `id-${n}`,
    oracleId: `o-${p.name}`,
    typeLine: 'Instant',
    frontType: p.typeLine ?? 'Instant',
    oracleText: '',
    keywords: [],
    manaCost: '',
    cmc: 0,
    colors: [],
    colorIdentity: [],
    imageSmall: null,
    imageNormal: null,
    priceEur: 1,
    priceEurFoil: null,
    commanderLegal: true,
    canBeCommander: false,
    edhrecRank: null,
    scryfallUri: '',
    ...p,
  }
}

export function own(c: CardData, quantity = 1): OwnedCard {
  return { name: c.name, quantity, entries: [], binders: ['bulk'], rarity: 'rare', card: c }
}
