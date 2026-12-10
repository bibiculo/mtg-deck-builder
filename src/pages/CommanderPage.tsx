import { useEffect, useState } from 'react'
import { deckToText, ROLE_LABEL, ROLE_TARGET, type Role } from '../lib/analysis'
import { analyzeCommander, type CommanderAnalysis } from '../lib/recommend'
import { fetchCardsById } from '../lib/scryfall'
import { edhrecSlug } from '../lib/edhrec'
import { saveDeck } from '../lib/decks'
import { formatMoney } from '../lib/format'
import type { CardData, OwnedCard } from '../lib/types'
import { CardName, ColorPips, Price, ScoreBadge, Spinner } from '../components/CardBits'

const ROLES: Role[] = ['ramp', 'draw', 'removal', 'wipe', 'other', 'land']

interface Props {
  id: string
  cards: Map<string, CardData>
  owned: OwnedCard[]
  useEdhrec: boolean
}

export function CommanderPage({ id, cards, owned, useEdhrec }: Props) {
  const [commander, setCommander] = useState<CardData | null>(cards.get(id) ?? null)
  const [analysis, setAnalysis] = useState<CommanderAnalysis | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<'deck' | 'synergy' | 'missing'>('deck')
  const [roleFilter, setRoleFilter] = useState<Role | ''>('')

  useEffect(() => {
    if (commander) return
    fetchCardsById([id])
      .then(({ cards }) => (cards[0] ? setCommander(cards[0]) : setError('No se encontró la carta.')))
      .catch((e) => setError(String(e.message ?? e)))
  }, [id, commander])

  useEffect(() => {
    if (!commander) return
    let alive = true
    setAnalysis(null)
    analyzeCommander(commander, owned, { useEdhrec })
      .then((a) => alive && setAnalysis(a))
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [commander, owned, useEdhrec])

  if (error) return <div className="alert error">{error}</div>
  if (!commander) return <Spinner text="Cargando comandante…" />

  const isOwned = owned.some((o) => o.card?.oracleId === commander.oracleId)
  const deck = analysis?.deck
  const text = deck ? deckToText(deck) : ''
  const missingCost = analysis?.missing.slice(0, 20).reduce((a, m) => a + (m.card.priceEur ?? 0), 0) ?? 0

  return (
    <section>
      <p>
        <a href="#/comandantes">← Comandantes</a>
      </p>
      <div className="cmd-header">
        {commander.imageNormal && <img src={commander.imageNormal} alt={commander.name} />}
        <div>
          <h2>
            {commander.name} <ColorPips identity={commander.colorIdentity} />
          </h2>
          <p className="muted">{commander.typeLine}</p>
          {!isOwned && <p className="tag tag-cmd">No lo tienes · {formatMoney(commander.priceEur ?? 0)}</p>}
          {deck && (
            <>
              <p>
                <ScoreBadge value={deck.buildScore} /> montable con tus cartas · {deck.poolSize} cartas tuyas encajan en
                su identidad de color
              </p>
              {deck.themes.length > 0 && (
                <p className="themes">
                  Temas detectados:{' '}
                  {deck.themes.map((t) => (
                    <span key={t.id} className="chip small">
                      {t.label}
                    </span>
                  ))}
                </p>
              )}
              <div className="roles">
                {(['land', 'ramp', 'draw', 'removal', 'wipe'] as const).map((r) => {
                  const n = r === 'land' ? deck.roleCounts.land + Object.values(deck.basics).reduce((a, b) => a + b, 0) : deck.roleCounts[r]
                  return (
                    <span key={r} className={`role ${n >= ROLE_TARGET[r] ? 'role-ok' : 'role-low'}`}>
                      {ROLE_LABEL[r]}: {n}/{ROLE_TARGET[r]}
                    </span>
                  )
                })}
              </div>
              <div className="actions">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(text).then(() => {
                      setCopied(true)
                      setTimeout(() => setCopied(false), 2000)
                    })
                  }}
                >
                  {copied ? '¡Copiada!' : 'Copiar lista del mazo'}
                </button>
                <a
                  className="button"
                  download={`${edhrecSlug(commander.name)}.txt`}
                  href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
                >
                  Descargar .txt
                </a>
                <button
                  onClick={() => {
                    const d = saveDeck({
                      name: `${commander.name} (con mis cartas)`,
                      commanderId: commander.id,
                      commanderName: commander.name,
                      cards: deck.cards.map((c) => c.card.name).concat(Object.entries(deck.basics).flatMap(([n, q]) => Array(q).fill(n))),
                      source: 'auto',
                    })
                    window.location.hash = `#/mazo/${d.id}`
                  }}
                >
                  Guardar como mazo y editar
                </button>
                <a className="button primary" href={`#/ia/${commander.id}`}>
                  Crear con IA
                </a>
                <a className="button" href={`https://edhrec.com/commanders/${edhrecSlug(commander.name)}`} target="_blank" rel="noreferrer">
                  Ver en EDHREC
                </a>
              </div>
              <p className="muted small">
                Puedes pegar la lista en Moxfield o Archidekt. El comandante va en la primera línea.
              </p>
            </>
          )}
        </div>
      </div>

      {!analysis ? (
        <Spinner text="Montando el mazo y buscando cartas que te faltan…" />
      ) : (
        <>
          <div className="tabs">
            <button className={tab === 'deck' ? 'on' : ''} onClick={() => setTab('deck')}>Mazo con tus cartas</button>
            <button className={tab === 'synergy' ? 'on' : ''} onClick={() => setTab('synergy')}>Tus cartas con sinergia ({analysis.pool.length})</button>
            <button className={tab === 'missing' ? 'on' : ''} onClick={() => setTab('missing')}>Cartas que te faltan ({analysis.missing.length})</button>
          </div>
          {tab === 'deck' && (
          <div>
            <h3>Mazo con tus cartas</h3>
            {deck!.missingSlots > 0 && (
              <p className="alert warn">
                Con tus cartas faltan {deck!.missingSlots} huecos. Mira la columna de cartas que te faltan para
                completarlos.
              </p>
            )}
            {ROLES.map((role) => {
              const list = deck!.cards.filter((c) => c.role === role)
              if (role === 'land') {
                const basics = Object.entries(deck!.basics).filter(([, n]) => n > 0)
                if (!list.length && !basics.length) return null
                return (
                  <div key={role} className="deck-group">
                    <h4>
                      {ROLE_LABEL[role]} ({list.length + basics.reduce((a, [, n]) => a + n, 0)})
                    </h4>
                    <ul>
                      {list.map((s) => (
                        <li key={s.card.id}>
                          <CardName card={s.card} />
                        </li>
                      ))}
                      {basics.map(([name, n]) => (
                        <li key={name}>
                          {n} {name}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              }
              if (!list.length) return null
              return (
                <div key={role} className="deck-group">
                  <h4>
                    {ROLE_LABEL[role]} ({list.length})
                  </h4>
                  <ul>
                    {list.map((s) => (
                      <li key={s.card.id}>
                        <CardName card={s.card} />
                        {s.reasons.length > 0 && <span className="muted small"> · {s.reasons.slice(0, 2).join(', ')}</span>}
                        {s.owned && <span className="muted small"> · {s.owned.binders.map((b) => b.trim()).join(', ')}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
          )}
          {tab === 'synergy' && (
            <div>
              <p className="muted small">
                Todas tus cartas que caben en la identidad de color de {commander.name}, ordenadas por sinergia.{' '}
                {analysis.source === 'edhrec' ? 'Incluye los datos de EDHREC (porcentaje de mazos que la juegan).' : 'Activa «Usar datos de EDHREC» arriba para añadir los datos de EDHREC.'}
              </p>
              <div className="filters">
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as Role | '')}>
                  <option value="">Todos los roles</option>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              </div>
              <table className="cards">
                <thead>
                  <tr><th>Carta</th><th>Rol</th><th>Por qué encaja</th><th className="num">Puntos</th></tr>
                </thead>
                <tbody>
                  {analysis.pool.filter((s) => !roleFilter || s.role === roleFilter).slice(0, 200).map((s) => (
                    <tr key={s.card.id}>
                      <td><CardName card={s.card} /> {deck!.cards.includes(s) || deck!.cards.some((d) => d.card.id === s.card.id) ? <span className="tag tag-cmd">en el mazo</span> : null}</td>
                      <td className="muted small">{ROLE_LABEL[s.role]}</td>
                      <td className="muted small">{s.reasons.join(', ') || '—'}</td>
                      <td className="num">{s.score.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {tab === 'missing' && (
          <div>
            <h3>Cartas que te faltan</h3>
            <p className="muted small">
              {analysis.source === 'edhrec'
                ? 'Según las listas de EDHREC para este comandante.'
                : 'Según los temas del comandante y la popularidad en Commander (Scryfall).'}
              {analysis.edhrecFailed && ' EDHREC no respondió, así que usamos Scryfall.'} Las 20 primeras cuestan unos{' '}
              {formatMoney(missingCost)}.
            </p>
            <table className="cards">
              <tbody>
                {analysis.missing.map((m) => (
                  <tr key={m.card.id}>
                    <td>
                      <CardName card={m.card} />
                      <div className="muted small">{m.reasons.length ? m.reasons.slice(0, 2).join(', ') : m.why}</div>
                    </td>
                    <td className="muted small">{ROLE_LABEL[m.role]}</td>
                    <td>
                      <Price card={m.card} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </>
      )}
    </section>
  )
}
