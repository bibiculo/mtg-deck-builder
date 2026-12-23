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
  /** Identificador interno de la fila, para poder editarla. */
  uid?: string
  /**
   * Cómo sabemos qué carta es:
   * 'id' = traía Scryfall ID, 'exact' = edición y número, 'set' = nombre y edición (número supuesto),
   * 'name' = solo por el nombre (edición supuesta), 'none' = no reconocida.
   */
  match?: MatchKind
  /** Nombre tal como venía en el archivo, si no coincide con el de Scryfall. */
  originalName?: string
  /** Mazo al que has asignado a mano esta copia. */
  pin?: string
}

export type MatchKind = 'id' | 'exact' | 'set' | 'name' | 'none'

/** Versión del formato de CardData; si cambia, se vuelven a descargar los datos. */
export const CARD_DATA_VERSION = 3

/** Datos de carta que sacamos de Scryfall y guardamos en caché. */
export interface CardData {
  v: number
  id: string
  oracleId: string
  name: string
  typeLine: string
  /** Tipo de la cara frontal (para cartas de dos caras). */
  frontType: string
  /** Texto de reglas de todas las caras, unido. */
  oracleText: string
  keywords: string[]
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
  // Desde la versión 3. Son opcionales porque puede haber cartas guardadas con el formato anterior.
  set?: string
  setName?: string
  collectorNumber?: string
  rarity?: string
  lang?: string
  finishes?: string[]
  /** Colores de maná que puede producir. */
  producedMana?: string[]
  /** Legalidad en Commander: legal, not_legal, banned… */
  legality?: string
  artist?: string
  cardmarketUrl?: string
  /** Nombre impreso (cuando la búsqueda da una carta en español). */
  printedName?: string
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

