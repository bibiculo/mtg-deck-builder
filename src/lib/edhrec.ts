import type { CommanderInsight } from './analysis'
import { normName } from './analysis'
import { getCachedQuery, putCachedQuery } from './storage'

/**
 * Datos opcionales de EDHREC. EDHREC no tiene API pública documentada: usamos el JSON que carga su propia web
 * desde el navegador del usuario, con caché de una semana, y si falla se sigue solo con Scryfall.
 */
const BASE = 'https://json.edhrec.com/pages/commanders'
const TTL = 7 * 24 * 3600 * 1000

export function edhrecSlug(name: string): string {
  return name
    .split(' // ')[0]
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’,.!?:"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export interface EdhrecCard {
  name: string
  inclusion: number
  synergy: number
  category: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseEdhrecPage(json: any): EdhrecCard[] {
  const lists = json?.container?.json_dict?.cardlists ?? []
  const out = new Map<string, EdhrecCard>()
  for (const list of lists) {
    for (const cv of list.cardviews ?? []) {
      const potential = Number(cv.potential_decks) || Number(json?.num_decks_avg) || 0
      const inclusion = potential > 0 ? Number(cv.inclusion ?? cv.num_decks ?? 0) / potential : 0
      const name: string = cv.name
      if (!name || out.has(name)) continue
      out.set(name, {
        name,
        inclusion: Math.max(0, Math.min(1, inclusion)),
        synergy: Number(cv.synergy) || 0,
        category: list.header ?? '',
      })
    }
  }
  return [...out.values()]
}

export async function fetchEdhrecCommander(name: string, fetchImpl: typeof fetch = fetch): Promise<EdhrecCard[] | null> {
  const slug = edhrecSlug(name)
  const key = `edhrec:${slug}`
  const cached = await getCachedQuery<EdhrecCard[]>(key, TTL).catch(() => null)
  if (cached) return cached
  try {
    const res = await fetchImpl(`${BASE}/${slug}.json`)
    if (!res.ok) return null
    const cards = parseEdhrecPage(await res.json())
    await putCachedQuery(key, cards).catch(() => undefined)
    return cards
  } catch {
    return null // CORS, red o cambio de formato: seguimos sin EDHREC
  }
}

export function toInsight(cards: EdhrecCard[]): CommanderInsight {
  return {
    source: 'edhrec',
    cards: new Map(cards.map((c) => [normName(c.name), { inclusion: c.inclusion, synergy: c.synergy, category: c.category }])),
  }
}
