/** Una fila de la exportación de ManaBox (una copia o grupo de copias idénticas). */
export interface CollectionEntry {
  binderName: string
  binderType: string
  name: string
  setCode: string
  setName: string
  collectorNumber: string
  finish: 'normal' | 'foil' | 'etched' | string
  rarity: string
  quantity: number
  manaboxId: string
  scryfallId: string
  purchasePrice: number | null
  purchaseCurrency: string
  misprint: boolean
  altered: boolean
  signed: boolean
  condition: string
  language: string
  proxy: boolean
  added: string
}

/** Datos de carta que sacamos de Scryfall y guardamos en caché. */
export interface CardData {
  id: string
  oracleId: string
  name: string
  typeLine: string
  manaCost: string
  cmc: number
  colors: string[]
  colorIdentity: string[]
  imageSmall: string | null
  imageNormal: string | null
  priceEur: number | null
  priceEurFoil: number | null
  commanderLegal: boolean
  canBeCommander: boolean
  edhrecRank: number | null
  scryfallUri: string
}

/** Carta agrupada por nombre (todas las ediciones y acabados juntos). */
export interface OwnedCard {
  name: string
  quantity: number
  entries: CollectionEntry[]
  binders: string[]
  rarity: string
  /** Datos de Scryfall de una de las impresiones, si ya se han descargado. */
  card?: CardData
}

export interface ImportResult {
  entries: CollectionEntry[]
  warnings: string[]
}
