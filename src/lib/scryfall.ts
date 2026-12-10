import type { CardData } from './types'

const API = 'https://api.scryfall.com'
/** Scryfall admite hasta 75 identificadores por petición a /cards/collection. */
const BATCH_SIZE = 75
/** Scryfall pide 50–100 ms entre peticiones. */
const DELAY_MS = 120

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ScryfallCard = any

const num = (v: unknown): number | null => {
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function toCardData(c: ScryfallCard): CardData {
  const face = c.card_faces?.[0]
  const images = c.image_uris ?? face?.image_uris ?? {}
  const typeLine: string = c.type_line ?? face?.type_line ?? ''
  const oracle: string = [c.oracle_text, ...(c.card_faces ?? []).map((f: ScryfallCard) => f.oracle_text)]
    .filter(Boolean)
    .join('\n')
  const frontType: string = face?.type_line ?? typeLine
  const isLegendaryCreature = /Legendary/.test(frontType) && /Creature/.test(frontType)
  return {
    id: c.id,
    oracleId: c.oracle_id ?? face?.oracle_id ?? '',
    name: c.name,
    typeLine,
    manaCost: c.mana_cost ?? face?.mana_cost ?? '',
    cmc: c.cmc ?? 0,
    colors: c.colors ?? face?.colors ?? [],
    colorIdentity: c.color_identity ?? [],
    imageSmall: images.small ?? null,
    imageNormal: images.normal ?? null,
    priceEur: num(c.prices?.eur),
    priceEurFoil: num(c.prices?.eur_foil),
    commanderLegal: c.legalities?.commander === 'legal',
    canBeCommander:
      c.legalities?.commander === 'legal' &&
      (isLegendaryCreature || /can be your commander/i.test(oracle)),
    edhrecRank: num(c.edhrec_rank),
    scryfallUri: c.scryfall_uri ?? '',
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Descarga de Scryfall los datos de los IDs indicados, en lotes de 75.
 * `onProgress` recibe (hechos, total). Los IDs que Scryfall no encuentre se devuelven en `notFound`.
 */
export async function fetchCardsById(
  ids: string[],
  onProgress?: (done: number, total: number) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<{ cards: CardData[]; notFound: string[] }> {
  const unique = [...new Set(ids.filter(Boolean))]
  const cards: CardData[] = []
  const notFound: string[] = []
  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const batch = unique.slice(i, i + BATCH_SIZE)
    const res = await fetchImpl(`${API}/cards/collection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ identifiers: batch.map((id) => ({ id })) }),
    })
    if (!res.ok) throw new Error(`Scryfall respondió ${res.status} al pedir datos de cartas.`)
    const json = await res.json()
    for (const c of json.data ?? []) cards.push(toCardData(c))
    for (const nf of json.not_found ?? []) if (nf.id) notFound.push(nf.id)
    onProgress?.(Math.min(i + BATCH_SIZE, unique.length), unique.length)
    if (i + BATCH_SIZE < unique.length) await sleep(DELAY_MS)
  }
  return { cards, notFound }
}
