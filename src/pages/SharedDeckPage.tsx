import { useEffect, useMemo, useState } from 'react'
import { CardName, Spinner } from '../components/CardBits'
import { countRoles, DeckInsights, lineRole } from '../components/DeckInsights'
import { useApp } from '../lib/app-data'
import { ROLE_LABEL, type Role } from '../lib/analysis'
import { saveDeck } from '../lib/decks'
import { formatMoney } from '../lib/format'
import { BASIC_NAME, normName } from '../lib/names'
import { decodeDeck, type SharedDeck } from '../lib/share'
import { getTargets } from '../lib/targets'
import { copyText } from '../lib/toast'
import { useDeckCards } from '../lib/useDeckCards'

const ROLES: Role[] = ['land', 'ramp', 'draw', 'removal', 'wipe', 'other']

/** Un mazo que alguien ha compartido con un enlace. Se puede ver sin colección. */
export function SharedDeckPage({ code }: { code: string }) {
  const { owned, collection } = useApp()
  const [deck, setDeck] = useState<SharedDeck | null>(null)
  const [bad, setBad] = useState(false)
  useEffect(() => {
    decodeDeck(code).then(setDeck).catch(() => setBad(true))
  }, [code])
  const names = useMemo(() => (deck ? [deck.commanderName, deck.partnerName, deck.companionName, ...deck.cards].filter((n): n is string => !!n) : []), [deck])
  const { get, loading, error, retry } = useDeckCards(names, owned)
  const lines = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of deck?.cards ?? []) counts.set(n, (counts.get(n) ?? 0) + 1)
    return [...counts].map(([name, qty]) => ({ name, qty, card: get(name) }))
  }, [deck, get])
  const mine = useMemo(() => new Set(owned.map((o) => normName(o.name))), [owned])

  if (bad)
    return (
      <div className="empty-state">
        <h1>Este enlace no funciona</h1>
        <p className="muted">El mazo va escrito en el propio enlace y a este le falta un trozo. Pide que te lo manden otra vez entero.</p>
        <a className="button" href="#/">Ir al inicio</a>
      </div>
    )
  if (!deck) return <Spinner text="Abriendo el mazo…" />
  const commander = get(deck.commanderName) ?? null
  if (loading) return <Spinner text="Cargando las cartas…" />

  const roles = countRoles(lines)
  const need = lines.filter((l) => !BASIC_NAME.test(l.name) && !mine.has(normName(l.name)))
  const total = (list: typeof lines) => list.reduce((a, l) => a + (l.card?.priceEur ?? l.card?.priceEurFoil ?? 0) * l.qty, 0)
  return (
    <section>
      <div className="cmd-header">
        {commander?.imageNormal && <img src={commander.imageNormal} alt={commander.name} />}
        <div>
          <p className="muted">Mazo compartido</p>
          <h1>{deck.name}</h1>
          <p>
            <CardName card={commander ?? undefined} name={deck.commanderName} />
            {deck.partnerName && <> + <CardName card={get(deck.partnerName)} name={deck.partnerName} /></>}
          </p>
          <p>
            {collection ? `Tienes ${lines.length - need.length} de ${lines.length} cartas distintas. Las que te faltan cuestan ${formatMoney(total(need))}.` : `Todo el mazo cuesta unos ${formatMoney(total(lines))}.`}{' '}
            <span className="muted small">Precios de Cardmarket vía Scryfall.</span>
          </p>
          <div className="actions">
            <button
              className="primary"
              onClick={() => {
                const d = saveDeck({ ...deck, commanderId: commander?.id ?? '', source: 'importado', built: false })
                window.location.hash = `#/mazo/${d.id}`
              }}
            >
              Guardar en mis mazos
            </button>
            <button onClick={() => copyText([`1 ${deck.commanderName}`, ...(deck.partnerName ? [`1 ${deck.partnerName}`] : []), '', ...lines.map((l) => `${l.qty} ${l.name}`)].join('\n'), 'Lista copiada')}>Copiar lista</button>
          </div>
        </div>
      </div>
      {error && (
        <div className="alert warn" role="alert">
          <span>{error}</span>
          <button onClick={retry}>Reintentar</button>
        </div>
      )}
      <DeckInsights loading={loading} commander={commander} partner={deck.partnerName ? get(deck.partnerName) : null} companion={deck.companionName ? get(deck.companionName) : null} lines={lines} targets={getTargets()} />
      <div className="deck-columns">
        {ROLES.filter((r) => roles[r]).map((r) => (
          <div key={r} className="deck-group">
            <h2 className="sub">{ROLE_LABEL[r]} ({roles[r]})</h2>
            <ul>
              {lines.filter((l) => lineRole(l) === r).map((l) => (
                <li key={l.name}>
                  {l.qty > 1 && `${l.qty} `}
                  <CardName card={l.card} name={l.name} />
                  {collection && mine.has(normName(l.name)) && <span className="tag tag-cmd">la tienes</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
