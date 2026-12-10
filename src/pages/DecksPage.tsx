import { useEffect, useMemo, useState } from 'react'
import { commanderThemes, isBasicLand, normName, ROLE_LABEL, ROLE_TARGET, scoreCard, type Role } from '../lib/analysis'
import { deleteDeck, getDeck, listDecks, saveDeck, savedDeckToText, sharedCards, type SavedDeck } from '../lib/decks'
import { fetchCardsById, fetchCardsByName, searchCards, identityQuery } from '../lib/scryfall'
import { formatMoney } from '../lib/format'
import type { CardData, OwnedCard } from '../lib/types'
import { CardName, ColorPips, Price, Spinner } from '../components/CardBits'

function useHave(owned: OwnedCard[]) {
  return useMemo(() => {
    const m = new Map(owned.map((o) => [normName(o.name), o.quantity]))
    return (name: string) => m.get(normName(name)) ?? 0
  }, [owned])
}

export function DecksPage({ owned }: { owned: OwnedCard[] }) {
  const [decks, setDecks] = useState(listDecks())
  const have = useHave(owned)
  const shared = useMemo(() => sharedCards(decks, have), [decks, have])
  const short = shared.filter((s) => s.short)
  return (
    <section>
      <h2>Mis mazos</h2>
      {decks.length === 0 ? (
        <p className="muted">
          Todavía no has guardado mazos. Busca un comandante en <a href="#/">Comandantes</a> y pulsa «Guardar mazo».
        </p>
      ) : (
        <table className="cards">
          <thead>
            <tr>
              <th>Mazo</th>
              <th>Comandante</th>
              <th>Cartas</th>
              <th>Actualizado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {decks.map((d) => (
              <tr key={d.id}>
                <td>
                  <a href={`#/mazo/${d.id}`}>{d.name}</a> {d.source === 'ia' && <span className="tag tag-cmd">IA</span>}
                </td>
                <td>{d.commanderName}</td>
                <td className="num">{d.cards.length + 1}</td>
                <td className="muted small">{new Date(d.updatedAt).toLocaleString('es-ES')}</td>
                <td>
                  <button
                    onClick={() => {
                      deleteDeck(d.id)
                      setDecks(listDecks())
                    }}
                  >
                    Borrar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {shared.length > 0 && (
        <div className="shared">
          <h3>Cartas en varios mazos a la vez</h3>
          <p className={short.length ? 'alert warn' : 'muted'}>
            {short.length
              ? `⚠ ${short.length} ${short.length === 1 ? 'carta está' : 'cartas están'} en más mazos de los que te llegan las copias: para jugarlos a la vez tendrías que moverlas de un mazo a otro o comprar otra.`
              : `${shared.length} ${shared.length === 1 ? 'carta está' : 'cartas están'} en varios mazos, pero tienes copias suficientes para todos.`}
          </p>
          <table className="cards">
            <thead>
              <tr>
                <th>Carta</th>
                <th>Mazos</th>
                <th className="num">Copias que tienes</th>
              </tr>
            </thead>
            <tbody>
              {shared.map((s) => (
                <tr key={s.name} className={s.short ? 'row-missing' : ''}>
                  <td>
                    {s.name} {s.short && <span className="tag tag-warn">faltan {s.decks.length - s.have}</span>}
                  </td>
                  <td>
                    {s.decks.map((d, i) => (
                      <span key={d.id}>
                        {i > 0 && ', '}
                        <a href={`#/mazo/${d.id}`}>{d.name}</a>
                      </span>
                    ))}
                  </td>
                  <td className="num">{s.have}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

const ROLES: Role[] = ['land', 'ramp', 'draw', 'removal', 'wipe', 'other']

export function DeckEditorPage({ id, owned }: { id: string; owned: OwnedCard[] }) {
  const [deck, setDeck] = useState<SavedDeck | undefined>(() => getDeck(id))
  const [data, setData] = useState<Map<string, CardData>>(new Map())
  const [commander, setCommander] = useState<CardData | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CardData[] | null>(null)
  const [copied, setCopied] = useState(false)
  const ownedByName = useMemo(() => new Map(owned.map((o) => [normName(o.name), o])), [owned])
  const have = useHave(owned)
  const alsoIn = useMemo(() => {
    const m = new Map<string, { names: string[]; short: boolean }>()
    for (const s of sharedCards(listDecks(), have))
      if (s.decks.some((d) => d.id === id)) m.set(s.name, { names: s.decks.filter((d) => d.id !== id).map((d) => d.name), short: s.short })
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, have, deck])

  // Datos de cada carta: de tu colección si la tienes, si no de Scryfall.
  useEffect(() => {
    if (!deck) return
    let alive = true
    const map = new Map<string, CardData>()
    const missing: string[] = []
    for (const n of new Set(deck.cards)) {
      const c = ownedByName.get(normName(n))?.card
      if (c) map.set(normName(n), c)
      else missing.push(n)
    }
    const own = owned.find((o) => o.card?.id === deck.commanderId)?.card
    Promise.all([
      missing.length ? fetchCardsByName(missing).then((r) => r.cards) : Promise.resolve([] as CardData[]),
      own ? Promise.resolve([own]) : fetchCardsById([deck.commanderId]).then((r) => r.cards),
    ]).then(([extra, cmd]) => {
      if (!alive) return
      for (const c of extra) map.set(normName(c.name), c)
      setData(map)
      setCommander(cmd[0] ?? null)
    })
    return () => {
      alive = false
    }
  }, [deck, owned, ownedByName])

  if (!deck) return <p>No se encontró el mazo. <a href="#/mazos">Volver a mis mazos</a></p>
  if (!commander) return <Spinner text="Cargando el mazo…" />

  const themes = commanderThemes(commander)
  const update = (cards: string[], extra: Partial<SavedDeck> = {}) => setDeck(saveDeck({ ...deck, ...extra, cards }))
  const counts = new Map<string, number>()
  for (const n of deck.cards) counts.set(n, (counts.get(n) ?? 0) + 1)
  const entries = [...counts].map(([name, qty]) => {
    const card = data.get(normName(name))
    const s = card ? scoreCard(card, themes) : null
    const basicName = /^(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(name)
    return { name, qty, card, role: (basicName ? 'land' : (s?.role ?? 'other')) as Role, reasons: s?.reasons ?? [], owned: basicName || ownedByName.has(normName(name)) || (card ? isBasicLand(card) : false) }
  })
  const total = deck.cards.length + 1
  const roleCounts = Object.fromEntries(ROLES.map((r) => [r, entries.filter((e) => e.role === r).reduce((a, e) => a + e.qty, 0)])) as Record<Role, number>
  const curve = Array.from({ length: 8 }, (_, i) => entries.filter((e) => e.card && !/Land/.test(e.card.frontType) && Math.min(7, Math.floor(e.card.cmc)) === i).reduce((a, e) => a + e.qty, 0))
  const maxCurve = Math.max(1, ...curve)
  const notOwned = entries.filter((e) => !e.owned)
  const toBuy = notOwned.reduce((a, e) => a + (e.card?.priceEur ?? 0) * e.qty, 0)
  const text = savedDeckToText(deck)
  const avgCmc = (() => {
    const nl = entries.filter((e) => e.card && !/Land/.test(e.card.frontType))
    const n = nl.reduce((a, e) => a + e.qty, 0)
    return n ? nl.reduce((a, e) => a + e.card!.cmc * e.qty, 0) / n : 0
  })()

  async function search() {
    const q = query.trim()
    if (!q) return
    const local = owned
      .filter((o) => o.card && o.name.toLowerCase().includes(q.toLowerCase()) && o.card.colorIdentity.every((c) => commander!.colorIdentity.includes(c)))
      .map((o) => o.card!)
      .slice(0, 20)
    setResults(local)
    const remote = await searchCards(`${identityQuery(commander!.colorIdentity)} legal:commander ${q}`).catch(() => [])
    setResults([...local, ...remote.filter((r) => !local.some((l) => l.name === r.name))].slice(0, 40))
  }

  return (
    <section>
      <p>
        <a href="#/mazos">← Mis mazos</a>
      </p>
      <div className="cmd-header">
        {commander.imageNormal && <img src={commander.imageNormal} alt={commander.name} />}
        <div>
          <input className="deck-title" value={deck.name} onChange={(e) => update(deck.cards, { name: e.target.value })} />
          <p>
            <CardName card={commander} /> <ColorPips identity={commander.colorIdentity} />
          </p>
          <p className={total === 100 ? '' : 'alert warn'}>
            {total} / 100 cartas · coste medio {avgCmc.toFixed(2)} · te faltan {notOwned.length} cartas ({formatMoney(toBuy)})
          </p>
          <div className="roles">
            {(['land', 'ramp', 'draw', 'removal', 'wipe'] as const).map((r) => (
              <span key={r} className={`role ${roleCounts[r] >= ROLE_TARGET[r] ? 'role-ok' : 'role-low'}`}>
                {ROLE_LABEL[r]}: {roleCounts[r]}/{ROLE_TARGET[r]}
              </span>
            ))}
          </div>
          <div className="curve" aria-label="Curva de maná">
            {curve.map((n, i) => (
              <div key={i} className="curve-col">
                <span className="small">{n || ''}</span>
                <div className="curve-bar" style={{ height: `${(n / maxCurve) * 80}px` }} />
                <span className="small muted">{i === 7 ? '7+' : i}</span>
              </div>
            ))}
          </div>
          <div className="actions">
            <button
              onClick={() =>
                navigator.clipboard.writeText(text).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                })
              }
            >
              {copied ? '¡Copiada!' : 'Copiar lista'}
            </button>
            <a className="button" href={`#/mejorar`} onClick={() => localStorage.setItem('improve-deck-text', text)}>
              Analizar y mejorar
            </a>
          </div>
          {deck.notes && <p className="notes">{deck.notes}</p>}
        </div>
      </div>

      <div className="two-cols">
        <div>
          {ROLES.map((role) => {
            const list = entries.filter((e) => e.role === role)
            if (!list.length) return null
            return (
              <div key={role} className="deck-group">
                <h4>
                  {ROLE_LABEL[role]} ({list.reduce((a, e) => a + e.qty, 0)})
                </h4>
                <ul>
                  {list.map((e) => (
                    <li key={e.name} className="deck-line">
                      <span>
                        {e.qty > 1 && `${e.qty} `}
                        <CardName card={e.card} name={e.name} />
                        {!e.owned && <span className="tag">no la tienes</span>}
                        {alsoIn.has(e.name) && (
                          <span className={`tag${alsoIn.get(e.name)!.short ? ' tag-warn' : ''}`} title={alsoIn.get(e.name)!.short ? 'No tienes copias para todos los mazos a la vez' : 'Tienes copias suficientes'}>
                            también en {alsoIn.get(e.name)!.names.join(', ')}
                          </span>
                        )}
                      </span>
                      <button
                        className="icon"
                        title="Quitar una copia"
                        onClick={() => {
                          const i = deck.cards.indexOf(e.name)
                          update(deck.cards.filter((_, j) => j !== i))
                        }}
                      >
                        −
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
        <div>
          <h4>Añadir cartas</h4>
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault()
              search()
            }}
          >
            <input type="search" placeholder="Nombre o búsqueda de Scryfall (p. ej. t:dragon)" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="submit">Buscar</button>
          </form>
          {results && (
            <table className="cards">
              <tbody>
                {results.map((c) => {
                  const mine = ownedByName.has(normName(c.name))
                  const inDeck = counts.has(c.name)
                  return (
                    <tr key={c.id}>
                      <td>
                        <CardName card={c} /> {mine && <span className="tag tag-cmd">la tienes</span>}
                      </td>
                      <td>
                        <Price card={c} />
                      </td>
                      <td>
                        <button
                          disabled={inDeck && !isBasicLand(c)}
                          onClick={() => {
                            setData((m) => new Map(m).set(normName(c.name), c))
                            update([...deck.cards, c.name])
                          }}
                        >
                          Añadir
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  )
}
