import { CARD_DATA_VERSION, type CardData } from './types'
import { getCachedQuery, putCachedQuery } from './storage'

const API = 'https://api.scryfall.com'
/** Scryfall admite hasta 75 identificadores por petición a /cards/collection. */
const BATCH_SIZE = 75
/**
 * Scryfall limita /cards/search y /cards/collection a 2 peticiones por segundo. Si se pasa, responde 429
 * sin cabeceras CORS (el navegador lo ve como "Failed to fetch") y bloquea un rato.
 */
const DELAY_MS = 550
/** Las búsquedas se guardan una semana. */
const QUERY_TTL_MS = 7 * 24 * 3600 * 1000

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ScryfallCard = any

const num = (v: unknown): number | null => {
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function toCardData(c: ScryfallCard): CardData {
  const faces: ScryfallCard[] = c.card_faces ?? []
  const face = faces[0]
  const images = c.image_uris ?? face?.image_uris ?? {}
  const typeLine: string = c.type_line ?? face?.type_line ?? ''
  const oracleText: string = [c.oracle_text, ...faces.map((f) => f.oracle_text)].filter(Boolean).join('\n')
  const frontType: string = face?.type_line ?? typeLine
  const isLegendaryCreature = /Legendary/.test(frontType) && /Creature/.test(frontType)
  const isBackground = /Legendary Enchantment — Background/.test(frontType)
  return {
    v: CARD_DATA_VERSION,
    id: c.id,
    oracleId: c.oracle_id ?? face?.oracle_id ?? '',
    name: c.name,
    typeLine,
    frontType,
    oracleText,
    keywords: c.keywords ?? [],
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
      !isBackground &&
      (isLegendaryCreature || /can be your commander/i.test(oracleText)),
    edhrecRank: num(c.edhrec_rank),
    scryfallUri: c.scryfall_uri ?? '',
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** fetch con reintentos: si Scryfall corta (red o 429), espera cada vez más y vuelve a probar. */
async function fetchRetry(fetchImpl: typeof fetch, url: string, init?: RequestInit): Promise<Response> {
  const waits = fetchImpl === fetch ? [2000, 5000, 15000, 30000] : [0, 0]
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetchImpl(url, init)
      if (res.status !== 429 && res.status < 500) return res
      if (attempt >= waits.length) return res
    } catch (e) {
      if (attempt >= waits.length)
        throw new Error('No se pudo conectar con Scryfall (puede que nos haya pedido ir más despacio). Espera un minuto y vuelve a intentarlo: lo ya descargado se conserva.', { cause: e })
    }
    await sleep(waits[attempt])
  }
}

/** Cola sencilla para no pasar del ritmo que pide Scryfall aunque haya varias pantallas pidiendo datos. */
let lastRequest = 0
async function throttle() {
  const wait = lastRequest + DELAY_MS - Date.now()
  lastRequest = Math.max(Date.now(), lastRequest + DELAY_MS)
  if (wait > 0) await sleep(wait)
}

type Identifier = { id: string } | { name: string }

async function fetchCollection(
  identifiers: Identifier[],
  onProgress?: (done: number, total: number, batch: CardData[]) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<{ cards: CardData[]; notFound: Identifier[] }> {
  const cards: CardData[] = []
  const notFound: Identifier[] = []
  for (let i = 0; i < identifiers.length; i += BATCH_SIZE) {
    const batch = identifiers.slice(i, i + BATCH_SIZE)
    if (i > 0 || fetchImpl === fetch) await throttle()
    const res = await fetchRetry(fetchImpl, `${API}/cards/collection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ identifiers: batch }),
    })
    if (!res.ok) throw new Error(`Scryfall respondió ${res.status} al pedir datos de cartas.`)
    const json = await res.json()
    const batchCards: CardData[] = (json.data ?? []).map(toCardData)
    cards.push(...batchCards)
    for (const nf of json.not_found ?? []) notFound.push(nf)
    onProgress?.(Math.min(i + BATCH_SIZE, identifiers.length), identifiers.length, batchCards)
  }
  return { cards, notFound }
}

/**
 * Descarga de Scryfall los datos de los IDs indicados, en lotes de 75.
 * `onProgress` recibe (hechos, total). Los IDs que Scryfall no encuentre se devuelven en `notFound`.
 */
export async function fetchCardsById(
  ids: string[],
  onProgress?: (done: number, total: number, batch: CardData[]) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<{ cards: CardData[]; notFound: string[] }> {
  const unique = [...new Set(ids.filter(Boolean))]
  const res = await fetchCollection(
    unique.map((id) => ({ id })),
    onProgress,
    fetchImpl,
  )
  return { cards: res.cards, notFound: res.notFound.map((x) => ('id' in x ? x.id : '')).filter(Boolean) }
}

/** Busca cartas por nombre exacto (para listas de mazos pegadas). */
export async function fetchCardsByName(
  names: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<{ cards: CardData[]; notFound: string[] }> {
  const unique = [...new Set(names.filter(Boolean))]
  const res = await fetchCollection(
    unique.map((name) => ({ name })),
    undefined,
    fetchImpl,
  )
  return { cards: res.cards, notFound: res.notFound.map((x) => ('name' in x ? x.name : '')).filter(Boolean) }
}

/**
 * Búsqueda en Scryfall con la sintaxis de su web (p. ej. `id<=wub legal:commander`).
 * Devuelve como mucho `pages` páginas de 175 cartas. Sin resultados devuelve [].
 */
export async function searchCards(
  query: string,
  { order = 'edhrec', pages = 1 }: { order?: string; pages?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<CardData[]> {
  const key = `search:${order}:${pages}:${query}`
  const cached = await getCachedQuery<CardData[]>(key, QUERY_TTL_MS).catch(() => null)
  if (cached && cached.every((c) => c.v === CARD_DATA_VERSION)) return cached

  const out: CardData[] = []
  let url: string | null =
    `${API}/cards/search?` + new URLSearchParams({ q: query, order, unique: 'cards' }).toString()
  for (let p = 0; p < pages && url; p++) {
    if (fetchImpl === fetch) await throttle()
    const res: Response = await fetchRetry(fetchImpl, url, { headers: { Accept: 'application/json' } })
    if (res.status === 404) break // Scryfall responde 404 cuando no hay resultados
    if (!res.ok) throw new Error(`Scryfall respondió ${res.status} a la búsqueda.`)
    const json = await res.json()
    for (const c of json.data ?? []) out.push(toCardData(c))
    url = json.has_more ? json.next_page : null
  }
  await putCachedQuery(key, out).catch(() => undefined)
  return out
}

/** Fragmento de búsqueda de Scryfall para una identidad de color, p. ej. ['W','U'] → "id<=wu". */
export function identityQuery(colors: string[]): string {
  return colors.length === 0 ? 'id:c' : `id<=${colors.join('').toLowerCase()}`
}
