import { describe, expect, it, vi } from 'vitest'
import { fetchCardsById, toCardData } from '../scryfall'

const gandalf = {
  id: 'a',
  oracle_id: 'o',
  name: 'Gandalf, Friend of the Shire',
  type_line: 'Legendary Creature — Avatar Wizard',
  mana_cost: '{3}{U}',
  cmc: 4,
  colors: ['U'],
  color_identity: ['U'],
  image_uris: { small: 's.jpg', normal: 'n.jpg' },
  prices: { eur: '0.20', eur_foil: null },
  legalities: { commander: 'legal' },
  edhrec_rank: 5000,
  scryfall_uri: 'https://scryfall.com/card/x',
}

const mdfc = {
  id: 'b',
  name: 'Drowner of Truth // Drowned Jungle',
  type_line: 'Creature — Eldrazi Drone // Land',
  cmc: 6,
  color_identity: ['G', 'U'],
  card_faces: [
    { type_line: 'Creature — Eldrazi Drone', mana_cost: '{5}{G/U}', colors: ['G', 'U'], image_uris: { small: 'f.jpg', normal: 'fn.jpg' } },
    { type_line: 'Land' },
  ],
  prices: {},
  legalities: { commander: 'legal' },
}

describe('toCardData', () => {
  it('detecta comandantes', () => {
    const c = toCardData(gandalf)
    expect(c.canBeCommander).toBe(true)
    expect(c.colorIdentity).toEqual(['U'])
    expect(c.priceEur).toBe(0.2)
  })
  it('usa la cara frontal en cartas de dos caras', () => {
    const c = toCardData(mdfc)
    expect(c.canBeCommander).toBe(false)
    expect(c.imageSmall).toBe('f.jpg')
    expect(c.manaCost).toBe('{5}{G/U}')
  })
  it('acepta "can be your commander"', () => {
    const c = toCardData({ ...mdfc, card_faces: undefined, type_line: 'Legendary Planeswalker — Teferi', oracle_text: 'Teferi can be your commander.' })
    expect(c.canBeCommander).toBe(true)
  })
})

describe('fetchCardsById', () => {
  it('pide en lotes de 75 y junta resultados', async () => {
    const ids = Array.from({ length: 160 }, (_, i) => `id-${i}`)
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string)
      return new Response(
        JSON.stringify({
          data: body.identifiers.slice(1).map((x: { id: string }) => ({ ...gandalf, id: x.id })),
          not_found: [body.identifiers[0]],
        }),
      )
    })
    const progress: number[] = []
    const res = await fetchCardsById(ids, (d) => progress.push(d), fetchMock as unknown as typeof fetch)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(res.cards).toHaveLength(157)
    expect(res.notFound).toEqual(['id-0', 'id-75', 'id-150'])
    expect(progress).toEqual([75, 150, 160])
  })
})

describe('searchCards', () => {
  it('devuelve [] si Scryfall no encuentra nada (404) y sigue páginas', async () => {
    const { searchCards } = await import('../scryfall')
    const empty = vi.fn(async () => new Response('{}', { status: 404 }))
    expect(await searchCards('nada', {}, empty as unknown as typeof fetch)).toEqual([])
    const paged = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [gandalf], has_more: true, next_page: 'https://api.scryfall.com/p2' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [mdfc], has_more: false })))
    const res = await searchCards('algo', { pages: 2 }, paged as unknown as typeof fetch)
    expect(res.map((c) => c.id)).toEqual(['a', 'b'])
    expect(paged.mock.calls[1][0]).toBe('https://api.scryfall.com/p2')
  })
})
