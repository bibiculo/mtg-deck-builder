import { useMemo, useState } from 'react'
import { CardName, ColorPips, Price, Spinner } from '../components/CardBits'
import { CardSearch } from '../components/CardSearch'
import { DeckInsights, lineRole } from '../components/DeckInsights'
import { useApp } from '../lib/app-data'
import { isBuilt } from '../lib/allocation'
import { commanderThemes, pairCommanders, ROLE_LABEL, scoreCard, type Role } from '../lib/analysis'
import { getDeck, saveDeck, savedDeckToText, type SavedDeck } from '../lib/decks'
import { whyCard } from '../lib/explain'
import { count, formatMoney } from '../lib/format'
import { canHavePartner, canPair, maxCopies, partnerQuery } from '../lib/legality'
import { BASIC_NAME, normName } from '../lib/names'
import { englishVersion, identityQuery, searchCards } from '../lib/scryfall'
import { encodeDeck, shareUrl } from '../lib/share'
import { getTargets } from '../lib/targets'
import { copyText, toast } from '../lib/toast'
import type { CardData } from '../lib/types'
import { useDeckCards } from '../lib/useDeckCards'

const ROLES: Role[] = ['land', 'ramp', 'draw', 'removal', 'wipe', 'other']

export function DeckEditorPage({ id }: { id: string }) {
  const { owned, decks, alloc, pricesAt } = useApp()
  const [deck, setDeck] = useState<SavedDeck | undefined>(() => getDeck(id))
  const [added, setAdded] = useState<Map<string, CardData>>(new Map())
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CardData[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [link, setLink] = useState('')

  const names = useMemo(() => (deck ? [deck.commanderName, deck.partnerName, deck.companionName, ...deck.cards].filter((n): n is string => !!n) : []), [deck])
  const { get, loading, error, retry } = useDeckCards(names, owned)
  const cardOf = (n: string) => get(n) ?? added.get(normName(n))
  const ownedNames = useMemo(() => new Set(owned.map((o) => normName(o.name))), [owned])

  const lines = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of deck?.cards ?? []) counts.set(n, (counts.get(n) ?? 0) + 1)
    return [...counts].map(([name, qty]) => ({ name, qty, card: get(name) ?? added.get(normName(name)) }))
  }, [deck, get, added])

  if (!deck)
    return (
      <div className="empty-state">
        <h1>Este mazo ya no está</h1>
        <p className="muted">Puede que lo hayas borrado o que lo guardaras en otro navegador.</p>
        <a className="button" href="#/mazos">Ver mis mazos</a>
      </div>
    )
  const commander = cardOf(deck.commanderName) ?? null
  if (error && !commander)
    return (
      <div className="alert error" role="alert">
        <span>{error}</span>
        <button onClick={retry}>Reintentar</button>
      </div>
    )
  if (loading && !commander) return <Spinner text="Cargando el mazo…" />

  const partner = deck.partnerName ? (cardOf(deck.partnerName) ?? null) : null
  const companion = deck.companionName ? (cardOf(deck.companionName) ?? null) : null
  const pair = commander && partner ? pairCommanders(commander, partner) : commander
  const identity = pair?.colorIdentity ?? []
  const themes = pair ? commanderThemes(pair) : []
  const update = (patch: Partial<SavedDeck>) => setDeck(saveDeck({ ...deck, ...patch }))
  const built = isBuilt(deck)
  const lacking = new Map((alloc.short.get(deck.id) ?? []).map((s) => [normName(s.name), s]))
  const deckName = (did: string) => decks.find((d) => d.id === did)?.name ?? ''

  const rows = lines.map((l) => {
    const s = l.card ? scoreCard(l.card, themes) : null
    const basic = BASIC_NAME.test(l.name)
    const elsewhere = basic ? [] : alloc.usedBy(l.name).filter((u) => u.deckId !== deck.id)
    // En un mazo montado manda el reparto de copias; en una idea, si queda alguna copia libre.
    const lacks = basic ? 0 : built ? (lacking.get(normName(l.name))?.need ?? 0) - (lacking.get(normName(l.name))?.have ?? 0) : Math.max(0, l.qty - alloc.free(l.name))
    return { ...l, role: lineRole(l), why: s && l.card ? whyCard({ card: l.card, role: s.role, reasons: s.reasons }) : '', basic, lacks, elsewhere, mine: basic || ownedNames.has(normName(l.name)) }
  })
  const missing = rows.filter((r) => r.lacks > 0)
  const price = (c?: CardData) => c?.priceEur ?? c?.priceEurFoil ?? null
  const cost = missing.reduce((a, r) => a + (price(r.card) ?? 0) * r.lacks, 0)
  const noPrice = missing.filter((r) => price(r.card) == null).length
  const text = savedDeckToText(deck)
  const counts = new Map(lines.map((l) => [normName(l.name), l.qty]))

  async function search() {
    const q = query.trim()
    if (!q) return
    setSearching(true)
    const local = owned
      .filter((o) => o.card && (o.name.toLowerCase().includes(q.toLowerCase()) || o.card.typeLine.toLowerCase().includes(q.toLowerCase())) && o.card.colorIdentity.every((c) => identity.includes(c)))
      .map((o) => o.card!)
      .slice(0, 20)
    setResults(local)
    const remote = await searchCards(`${identityQuery(identity)} legal:commander ${q}`).catch(() => [])
    setResults([...local, ...remote.filter((r) => !local.some((l) => l.name === r.name))].slice(0, 40))
    setSearching(false)
  }

  function add(c: CardData) {
    setAdded((m) => new Map(m).set(normName(c.name), c))
    update({ cards: [...deck!.cards, c.name] })
  }
  function removeOne(name: string) {
    const i = deck!.cards.indexOf(name)
    update({ cards: deck!.cards.filter((_, j) => j !== i) })
  }

  async function share() {
    const url = shareUrl(await encodeDeck(deck!))
    setLink(url)
    await copyText(url, 'Enlace copiado: quien lo abra verá este mazo')
  }

  const setSecond = async (c: CardData) => {
    const en = await englishVersion(c).catch(() => c)
    setAdded((m) => new Map(m).set(normName(en.name), en))
    update({ partnerName: en.name, cards: deck!.cards.filter((n) => normName(n) !== normName(en.name)) })
    if (commander && !canPair(commander, en)) toast(`${en.name} no puede acompañar a ${commander.name}`)
  }

  return (
    <section>
      <p>
        <a href="#/mazos">← Mis mazos</a>
      </p>
      <div className="cmd-header">
        {commander?.imageNormal && <img src={commander.imageNormal} alt={commander.name} />}
        <div>
          <h1 className="sr">{deck.name}</h1>
          <input className="deck-title" aria-label="Nombre del mazo" value={deck.name} onChange={(e) => update({ name: e.target.value })} />
          <p>
            <CardName card={commander ?? undefined} name={deck.commanderName} /> {partner && <>+ <CardName card={partner} /> </>}
            <ColorPips identity={identity} />
          </p>
          <p>
            {missing.length === 0 ? 'Tienes todas las cartas.' : `Te faltan ${count(missing.reduce((a, r) => a + r.lacks, 0), 'carta', 'cartas')}: ${formatMoney(cost)}`}
            {missing.length > 0 && <span className="muted small"> Cardmarket vía Scryfall{pricesAt && `, ${pricesAt}`}{noPrice > 0 && `; ${noPrice} sin precio, no sumadas`}</span>}
          </p>
          <label className="check">
            <input type="checkbox" checked={built} onChange={(e) => update({ built: e.target.checked })} />
            Lo tengo montado: reserva sus copias para que no cuenten en otros mazos
          </label>
          <div className="actions">
            <button className="primary" onClick={share}>Compartir enlace</button>
            <button onClick={() => copyText(text, 'Lista copiada')}>Copiar lista</button>
            <a className="button" href="#/mejorar" onClick={() => localStorage.setItem('improve-deck-text', text)}>Mejorar con mis cartas</a>
          </div>
          {link && (
            <p className="small">
              <label>
                Enlace del mazo <input type="text" readOnly value={link} onFocus={(e) => e.target.select()} className="share-link" />
              </label>
            </p>
          )}
          {deck.notes && <p className="notes">{deck.notes}</p>}
        </div>
      </div>

      {commander && (canHavePartner(commander) || partner || companion) && (
        <details className="panel" open={!!partner && !canPair(commander, partner)}>
          <summary>Segundo comandante y compañero</summary>
          {partner ? (
            <p>
              Segundo comandante: <CardName card={partner} /> <button className="small" onClick={() => update({ partnerName: undefined })}>Quitar</button>
            </p>
          ) : (
            partnerQuery(commander) && <CardSearch label="Segundo comandante" placeholder="Segundo comandante (compañero, trasfondo…)" filter={partnerQuery(commander)!} empty="Ninguna carta con ese nombre puede acompañarlo." onPick={setSecond} />
          )}
          {companion && (
            <p>
              Compañero de fuera del mazo: <CardName card={companion} /> <button className="small" onClick={() => update({ companionName: undefined })}>Quitar</button>
            </p>
          )}
        </details>
      )}
      {!companion && (
        <details className="panel">
          <summary>Añadir una carta «companion» (fuera de las 100)</summary>
          <CardSearch
            label="Carta companion"
            placeholder="Lurrus, Jegantha, Kaheera…"
            filter="keyword:companion legal:commander"
            empty="No hay cartas companion con ese nombre."
            onPick={async (c) => {
              const en = await englishVersion(c).catch(() => c)
              setAdded((m) => new Map(m).set(normName(en.name), en))
              update({ companionName: en.name })
            }}
          />
        </details>
      )}

      {error && (
        <div className="alert warn" role="alert">
          <span>Faltan datos de algunas cartas. {error}</span>
          <button onClick={retry}>Reintentar</button>
        </div>
      )}
      <DeckInsights loading={loading} commander={commander} partner={partner} companion={companion} lines={lines} targets={deck.targets ?? getTargets()} onTargets={(t) => update({ targets: t })} />

      <div className="two-cols">
        <div>
          {ROLES.map((role) => {
            const list = rows.filter((e) => e.role === role)
            if (!list.length) return null
            return (
              <div key={role} className="deck-group">
                <h2 className="sub">
                  {ROLE_LABEL[role]} ({list.reduce((a, e) => a + e.qty, 0)})
                </h2>
                <ul>
                  {list.map((e) => (
                    <li key={e.name} className="deck-line">
                      <span>
                        {e.qty > 1 && `${e.qty} `}
                        <CardName card={e.card} name={e.name} />
                        {!e.mine && <span className="tag">no la tienes</span>}
                        {e.mine && e.lacks > 0 && <span className="tag tag-warn">{e.elsewhere.length ? `está en ${e.elsewhere.map((u) => deckName(u.deckId)).join(', ')}` : `te falta${e.lacks > 1 ? 'n' : ''} ${e.lacks}`}</span>}
                        {!e.basic && e.why && <span className="why">{e.why}</span>}
                      </span>
                      <span className="stepper">
                        <button className="icon" aria-label={`Quitar una copia de ${e.name}`} onClick={() => removeOne(e.name)}>−</button>
                        {(e.basic || (e.card && maxCopies(e.card) > e.qty)) && (
                          <button className="icon" aria-label={`Añadir una copia de ${e.name}`} onClick={() => update({ cards: [...deck.cards, e.name] })}>+</button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
        <div>
          <h2 className="sub">Añadir cartas</h2>
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault()
              search()
            }}
          >
            <input type="search" aria-label="Buscar cartas para el mazo" placeholder="Nombre, tipo o búsqueda de Scryfall" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="submit">Buscar</button>
          </form>
          <p className="muted small">Salen primero las tuyas, y solo cartas legales en los colores del mazo.</p>
          {searching && <Spinner text="Buscando…" />}
          {results && !searching && results.length === 0 && <p className="muted">Nada con esa búsqueda en los colores del mazo.</p>}
          {results && results.length > 0 && (
            <table className="cards">
              <tbody>
                {results.map((c) => {
                  const inDeck = counts.get(normName(c.name)) ?? 0
                  const free = alloc.free(c.name)
                  return (
                    <tr key={c.id}>
                      <td>
                        <CardName card={c} /> {ownedNames.has(normName(c.name)) && <span className="tag tag-cmd">{free > 0 ? 'la tienes libre' : 'la tienes en otro mazo'}</span>}
                      </td>
                      <td><Price card={c} /></td>
                      <td>
                        <button disabled={inDeck >= maxCopies(c)} aria-label={`Añadir ${c.name}`} onClick={() => add(c)}>
                          {inDeck >= maxCopies(c) ? 'En el mazo' : 'Añadir'}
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
