import { CARD_DATA_VERSION, type CardData } from './types'
import { looseName, normName } from './names'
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
    set: c.set,
    setName: c.set_name,
    collectorNumber: c.collector_number,
    rarity: c.rarity,
    lang: c.lang,
    finishes: c.finishes,
    producedMana: c.produced_mana,
    legality: c.legalities?.commander,
    artist: c.artist ?? face?.artist,
    cardmarketUrl: c.purchase_uris?.cardmarket,
    ...((c.printed_name ?? face?.printed_name) && { printedName: c.printed_name ?? faces.map((f) => f.printed_name).filter(Boolean).join(' // ') }),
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

export type Identifier = { id: string } | { oracle_id: string } | { name: string; set?: string } | { set: string; collector_number: string }

export async function fetchCollection(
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

/** Busca cartas por nombre exacto en inglés (para listas de mazos pegadas). */
export async function fetchCardsByName(
  names: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<{ cards: CardData[]; notFound: string[] }> {
  const { found, notFound } = await lookupNames(names, fetchImpl)
  return { cards: [...new Map([...found.values()].map((c) => [c.id, c])).values()], notFound }
}

const NAME_TTL_MS = 20 * 3600 * 1000

/**
 * Encuentra cartas por su nombre, en inglés o en español. Devuelve qué carta es cada nombre pedido.
 * Los aciertos se guardan un día para no volver a preguntar.
 */
export async function lookupNames(names: string[], fetchImpl: typeof fetch = fetch): Promise<{ found: Map<string, CardData>; notFound: string[] }> {
  const found = new Map<string, CardData>()
  const pending: string[] = []
  for (const n of new Set(names.map((x) => x.trim()).filter(Boolean))) {
    const hit = await getCachedQuery<CardData>(`name:${looseName(n)}`, NAME_TTL_MS).catch(() => null)
    if (hit?.v === CARD_DATA_VERSION) found.set(n, hit)
    else pending.push(n)
  }
  const keep = async (n: string, c: CardData) => {
    found.set(n, c)
    await putCachedQuery(`name:${looseName(n)}`, c).catch(() => undefined)
  }
  if (pending.length) {
    const { cards } = await fetchCollection(pending.map((n) => ({ name: n.split(/\s*\/\/?\s*/)[0] })), undefined, fetchImpl)
    const byName = indexByName(cards)
    for (const n of pending) {
      const c = byName.get(looseName(n))
      if (c) await keep(n, c)
    }
  }
  const spanish = await lookupSpanish(pending.filter((n) => !found.has(n)), fetchImpl)
  for (const [n, c] of spanish) await keep(n, c)
  return { found, notFound: pending.filter((n) => !found.has(n)) }
}

/** Índice por nombre completo y por el de cada cara. */
export function indexByName(cards: CardData[]): Map<string, CardData> {
  const m = new Map<string, CardData>()
  for (const c of cards) for (const part of c.name.split(' // ')) if (!m.has(looseName(part))) m.set(looseName(part), c)
  for (const c of cards) m.set(looseName(c.name), c)
  return m
}

/** Nombres impresos en español → la carta equivalente en inglés (que es la que tiene precio). */
export async function lookupSpanish(names: string[], fetchImpl: typeof fetch = fetch): Promise<Map<string, CardData>> {
  const out = new Map<string, CardData>()
  const clean = names.filter((n) => n.length > 2 && n.length < 80).slice(0, 100)
  const printed = new Map<string, string>() // nombre en español → oracle id
  for (let i = 0; i < clean.length; i += 10) {
    const q = clean.slice(i, i + 10).map((n) => `name:"${n.replace(/["\\]/g, '')}"`).join(' or ')
    for (const c of await searchCards(`game:paper lang:es (${q})`, {}, fetchImpl))
      if (c.printedName) for (const part of [c.printedName, ...c.printedName.split(' // ')]) printed.set(looseName(part), c.oracleId)
  }
  const hits = clean.filter((n) => printed.has(looseName(n)))
  if (!hits.length) return out
  const { cards } = await fetchCollection([...new Set(hits.map((n) => printed.get(looseName(n))!))].map((oracle_id) => ({ oracle_id })), undefined, fetchImpl)
  const byOracle = new Map(cards.map((c) => [c.oracleId, c]))
  for (const n of hits) {
    const c = byOracle.get(printed.get(looseName(n))!)
    if (c) out.set(n, c)
  }
  return out
}

/** Sugerencias mientras escribes: cualquier carta, por su nombre en inglés o en español. */
export async function suggestCards(term: string, extra = 'game:paper'): Promise<CardData[]> {
  const safe = term.trim().replace(/["\\]/g, '')
  if (safe.length < 2) return []
  const found = await searchCards(`${extra} (lang:en or lang:es) (name:"${safe}" or name:/${accentPattern(safe)}/)`)
  // Primero la que se llama justo así, luego las que empiezan igual y después el resto por popularidad.
  const t = looseName(safe)
  const rank = (c: CardData) => {
    const names = [c.name, c.printedName ?? ''].map(looseName)
    return names.includes(t) ? 0 : names.some((n) => n.startsWith(t)) ? 1 : 2
  }
  return [...found].sort((a, b) => rank(a) - rank(b)).slice(0, 8)
}

const ACCENTS: Record<string, string> = { a: 'aáàâä', e: 'eéèêë', i: 'iíìîï', o: 'oóòôö', u: 'uúùûü', n: 'nñ' }

/** Expresión de búsqueda que encuentra «relámpago» aunque se escriba «relampago». */
export const accentPattern = (term: string) =>
  [...term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()].map((ch) => (ACCENTS[ch] ? `[${ACCENTS[ch]}]` : ch === ' ' ? '.{1,2}' : /[a-z0-9]/.test(ch) ? ch : '.')).join('')

/** La versión en inglés de una carta elegida en las sugerencias (la española no tiene precio en Scryfall). */
export async function englishVersion(c: CardData): Promise<CardData> {
  if (c.lang === 'en' || !c.oracleId) return c
  const { cards } = await fetchCollection([{ oracle_id: c.oracleId }])
  return cards[0] ?? c
}

/** Todas las ediciones en papel de una carta. */
export const fetchPrints = (c: CardData) => searchCards(`oracleid:${c.oracleId} game:paper`, { order: 'released', unique: 'prints' })

/** La edición más barata de cada carta en Cardmarket (precio normal, sin foil). */
export async function cheapestPrints(names: string[], fetchImpl: typeof fetch = fetch): Promise<Map<string, CardData>> {
  const out: CardData[] = []
  for (let i = 0; i < names.length; i += 15) {
    const q = names.slice(i, i + 15).map((n) => `!"${n.replace(/["\\]/g, '')}"`).join(' or ')
    out.push(...(await searchCards(`(${q}) eur>0 cheapest:eur game:paper`, { ttl: NAME_TTL_MS }, fetchImpl)))
  }
  return new Map(out.map((c) => [normName(c.name), c]))
}

/** Lista de ediciones: nombre → código (para archivos que solo traen el nombre). */
export async function setCodesByName(fetchImpl: typeof fetch = fetch): Promise<Map<string, string>> {
  const cached = await getCachedQuery<[string, string][]>('sets', QUERY_TTL_MS).catch(() => null)
  if (cached) return new Map(cached)
  if (fetchImpl === fetch) await throttle()
  const res = await fetchRetry(fetchImpl, `${API}/sets`, { headers: { Accept: 'application/json' } })
  if (!res.ok) return new Map()
  const list = ((await res.json()).data ?? []).map((s: { name: string; code: string }) => [looseName(s.name), s.code] as [string, string])
  await putCachedQuery('sets', list).catch(() => undefined)
  return new Map(list)
}

/**
 * Búsqueda en Scryfall con la sintaxis de su web (p. ej. `id<=wub legal:commander`).
 * Devuelve como mucho `pages` páginas de 175 cartas. Sin resultados devuelve [].
 */
export async function searchCards(
  query: string,
  { order = 'edhrec', pages = 1, unique = 'cards', ttl = QUERY_TTL_MS }: { order?: string; pages?: number; unique?: 'cards' | 'prints'; ttl?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<CardData[]> {
  const key = `search:${order}:${pages}:${unique === 'cards' ? '' : unique + ':'}${query}`
  const cached = await getCachedQuery<CardData[]>(key, ttl).catch(() => null)
  if (cached && cached.every((c) => c.v === CARD_DATA_VERSION)) return cached

  const out: CardData[] = []
  let url: string | null =
    `${API}/cards/search?` + new URLSearchParams({ q: query, order, unique }).toString()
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
