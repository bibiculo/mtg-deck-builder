import { useEffect, useMemo, useState } from 'react'
import { basicsFor, ROLE_LABEL, ROLE_TARGET, type Role, type ScoredCard } from '../lib/analysis'
import { analyzeCommander, type CommanderAnalysis, type MissingCard } from '../lib/recommend'
import { fetchCardsById } from '../lib/scryfall'
import { edhrecSlug } from '../lib/edhrec'
import { saveDeck } from '../lib/decks'
import { formatMoney } from '../lib/format'
import type { CardData, OwnedCard } from '../lib/types'
import { WishButton } from '../components/WishButton'
import { CardName, Price, ScoreBadge, Spinner } from '../components/CardBits'
import { artCrop, Identity, identityGradient, ManaCost } from '../components/Mana'
import { CommanderSearch } from '../components/CommanderSearch'

const TYPE_GROUPS: [string, RegExp][] = [
  ['Criaturas', /Creature/],
  ['Planeswalkers', /Planeswalker/],
  ['Instantáneos', /Instant/],
  ['Conjuros', /Sorcery/],
  ['Artefactos', /Artifact/],
  ['Encantamientos', /Enchantment/],
  ['Batallas', /Battle/],
  ['Tierras', /Land/],
]
const typeGroup = (c: CardData) => TYPE_GROUPS.find(([, re]) => re.test(c.frontType || c.typeLine))?.[0] ?? 'Otras'

interface Props {
  id: string
  cards: Map<string, CardData>
  owned: OwnedCard[]
  useEdhrec: boolean
}

interface Swap {
  add: MissingCard
  remove?: ScoredCard
}

export function CommanderPage({ id, cards, owned, useEdhrec }: Props) {
  const [commander, setCommander] = useState<CardData | null>(cards.get(id) ?? null)
  const [analysis, setAnalysis] = useState<CommanderAnalysis | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'deck' | 'upgrades' | 'synergy'>('deck')
  const [view, setView] = useState<'visual' | 'list'>('visual')
  const [added, setAdded] = useState<string[]>([])
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (commander) return
    fetchCardsById([id])
      .then(({ cards }) => (cards[0] ? setCommander(cards[0]) : setError('No se encontró la carta.')))
      .catch((e) => setError(String(e.message ?? e)))
  }, [id, commander])

  useEffect(() => {
    if (!commander) return
    let alive = true
    analyzeCommander(commander, owned, { useEdhrec, limit: 60 })
      .then((a) => alive && (setAnalysis(a), setAdded([])))
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [commander, owned, useEdhrec])

  // Mejoras elegidas: cada una entra en lugar de la carta más floja del mismo rol.
  const swaps: Swap[] = useMemo(() => {
    if (!analysis) return []
    const removed = new Set<ScoredCard>()
    const deckNonland = analysis.deck.cards.filter((c) => c.role !== 'land').sort((a, b) => a.score - b.score)
    const room = analysis.deck.missingSlots
    let free = room
    return added.flatMap((name) => {
      const add = analysis.missing.find((m) => m.card.name === name)
      if (!add) return []
      if (add.role !== 'land' && free > 0) {
        free--
        return [{ add }]
      }
      const remove =
        deckNonland.find((c) => !removed.has(c) && c.role === add.role && c.score < add.score) ??
        deckNonland.find((c) => !removed.has(c) && c.score < add.score) ??
        deckNonland.find((c) => !removed.has(c))
      if (remove) removed.add(remove)
      return [{ add, remove }]
    })
  }, [analysis, added])

  if (error) return <div className="alert error">{error}</div>
  if (!commander) return <Spinner text="Cargando comandante…" />

  const isOwned = owned.some((o) => o.card?.oracleId === commander.oracleId)
  const deck = analysis?.deck
  const removedIds = new Set(swaps.flatMap((s) => (s.remove ? [s.remove.card.id] : [])))
  const finalOwned = deck ? deck.cards.filter((c) => !removedIds.has(c.card.id)) : []
  const finalNew = swaps.map((s) => s.add)
  const landsNow = finalOwned.filter((c) => c.role === 'land').length + finalNew.filter((c) => c.role === 'land').length
  const basics = deck ? basicsFor(commander.colorIdentity, [...finalOwned, ...finalNew].map((c) => c.card), Math.max(0, ROLE_TARGET.land - landsNow)) : {}
  const basicsCount = Object.values(basics).reduce((a, b) => a + b, 0)
  const total = 1 + finalOwned.length + finalNew.length + basicsCount
  const newCost = finalNew.reduce((a, c) => a + (c.card.priceEur ?? 0), 0)
  const roleCount = (r: Role) => [...finalOwned, ...finalNew].filter((c) => c.role === r).length + (r === 'land' ? basicsCount : 0)

  const deckText = [
    `1 ${commander.name}`,
    '',
    ...finalOwned.map((c) => `1 ${c.card.name}`),
    ...finalNew.map((c) => `1 ${c.card.name}`),
    ...Object.entries(basics).filter(([, n]) => n > 0).map(([n, q]) => `${q} ${n}`),
  ].join('\n')

  const claudePrompt = analysis
    ? `Soy jugador de Magic: The Gathering (Commander). Quiero mejorar mi mazo de ${commander.name}.

Mi lista actual (todo lo que no pone "nueva" ya lo tengo):
${deckText}

Cartas que NO tengo y que podría comprar (precio aproximado):
${analysis.missing.slice(0, 40).map((m) => `- ${m.card.name} (${m.card.priceEur ?? '?'} €)`).join('\n')}

Dime cómo se juega el mazo, qué 10 cambios harías priorizando las cartas que ya tengo, y qué 5 cartas de la lista de compra merecen más la pena. Responde en español.`
    : ''

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(''), 2500)
    } catch {
      /* el navegador no deja copiar */
    }
  }

  const tile = (card: CardData, extra?: React.ReactNode, cls = '') => (
    <a key={card.id} className={`tile ${cls}`} href={card.scryfallUri} target="_blank" rel="noreferrer" title={card.name}>
      {card.imageNormal ? <img src={card.imageNormal} alt={card.name} loading="lazy" /> : <div className="noimg">{card.name}</div>}
      {extra}
    </a>
  )

  const groupsOf = (list: (ScoredCard & { isNew?: boolean })[]) => {
    const map = new Map<string, (ScoredCard & { isNew?: boolean })[]>()
    for (const c of list) {
      const g = typeGroup(c.card)
      map.set(g, [...(map.get(g) ?? []), c])
    }
    return [...TYPE_GROUPS.map(([g]) => g), 'Otras'].filter((g) => map.has(g)).map((g) => [g, map.get(g)!.sort((a, b) => a.card.cmc - b.card.cmc)] as const)
  }

  return (
    <section className="commander-page">
      <div className="hero" style={{ backgroundImage: `${identityGradient(commander.colorIdentity)}` }}>
        {artCrop(commander.imageNormal) && <div className="hero-art" style={{ backgroundImage: `url(${artCrop(commander.imageNormal)})` }} />}
        <div className="hero-inner">
          {commander.imageNormal && <img className="hero-card" src={commander.imageNormal} alt={commander.name} />}
          <div className="hero-text">
            <div className="hero-kicker">
              <Identity colors={commander.colorIdentity} size={22} />
              <span>{commander.typeLine}</span>
            </div>
            <h1>{commander.name}</h1>
            <ManaCost cost={commander.manaCost} size={20} />
            {!isOwned && <p className="hero-note">Aún no lo tienes · {formatMoney(commander.priceEur ?? 0)}</p>}
            {deck && (
              <>
                <div className="hero-stats">
                  <div>
                    <ScoreBadge value={deck.buildScore} />
                    <span>montable con tus cartas</span>
                  </div>
                  <div>
                    <strong>{deck.poolSize}</strong>
                    <span>cartas tuyas encajan</span>
                  </div>
                  <div>
                    <strong>{analysis!.missing.length}</strong>
                    <span>mejoras sugeridas</span>
                  </div>
                </div>
                {deck.themes.length > 0 && (
                  <p className="themes">
                    {deck.themes.map((t) => (
                      <span key={t.id} className="chip">
                        {t.label}
                      </span>
                    ))}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="page-search">
        <CommanderSearch placeholder="Buscar otro comandante…" />
      </div>

      {!analysis ? (
        <Spinner text={useEdhrec ? 'Montando el mazo con tus cartas y consultando EDHREC…' : 'Montando el mazo con tus cartas…'} />
      ) : (
        <>
          <div className="deck-bar">
            <div className="deck-bar-main">
              <strong className={total === 100 ? 'ok' : 'warn'}>{total}/100 cartas</strong>
              <span>
                {finalOwned.length + 1 + basicsCount} tuyas{finalNew.length > 0 && ` · ${finalNew.length} nuevas (${formatMoney(newCost)})`}
              </span>
            </div>
            <div className="roles">
              {(['land', 'ramp', 'draw', 'removal', 'wipe'] as const).map((r) => (
                <span key={r} className={`role ${roleCount(r) >= ROLE_TARGET[r] ? 'role-ok' : 'role-low'}`}>
                  {ROLE_LABEL[r]} {roleCount(r)}/{ROLE_TARGET[r]}
                </span>
              ))}
            </div>
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  const d = saveDeck({
                    name: `${commander.name}`,
                    commanderId: commander.id,
                    commanderName: commander.name,
                    cards: [...finalOwned, ...finalNew].map((c) => c.card.name).concat(Object.entries(basics).flatMap(([n, q]) => Array(q).fill(n))),
                    source: 'auto',
                  })
                  window.location.hash = `#/mazo/${d.id}`
                }}
              >
                Guardar mazo
              </button>
              <button onClick={() => copy(deckText, 'deck')}>{copied === 'deck' ? '¡Copiada!' : 'Copiar lista'}</button>
              <button onClick={() => copy(claudePrompt, 'claude')} title="Copia tu mazo y las opciones de compra para pegarlo en claude.ai (gratis)">
                {copied === 'claude' ? '¡Copiado! Pégalo en claude.ai' : 'Pedir consejo a Claude'}
              </button>
              <a className="button" href={`https://edhrec.com/commanders/${edhrecSlug(commander.name)}`} target="_blank" rel="noreferrer">
                EDHREC ↗
              </a>
            </div>
            {copied === 'claude' && (
              <p className="small">
                Abre <a href="https://claude.ai/new" target="_blank" rel="noreferrer">claude.ai</a>, pega con Ctrl+V y envía. Es gratis con tu cuenta.
              </p>
            )}
          </div>

          <div className="tabs">
            <button className={tab === 'deck' ? 'on' : ''} onClick={() => setTab('deck')}>
              Tu mazo
            </button>
            <button className={tab === 'upgrades' ? 'on' : ''} onClick={() => setTab('upgrades')}>
              Mejoras que no tienes ({analysis.missing.length})
            </button>
            <button className={tab === 'synergy' ? 'on' : ''} onClick={() => setTab('synergy')}>
              Todas tus cartas con sinergia ({analysis.pool.length})
            </button>
            {tab === 'deck' && (
              <span className="view-toggle">
                <button className={view === 'visual' ? 'on' : ''} onClick={() => setView('visual')}>
                  Cartas
                </button>
                <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
                  Lista
                </button>
              </span>
            )}
          </div>

          {tab === 'deck' && (
            <>
              {deck!.missingSlots > 0 && finalNew.length < deck!.missingSlots && (
                <p className="alert warn">
                  Con tus cartas faltan {deck!.missingSlots - Math.min(finalNew.length, deck!.missingSlots)} huecos. Añade cartas en «Mejoras que no tienes».
                </p>
              )}
              {groupsOf([...finalOwned, ...finalNew.map((c) => ({ ...c, isNew: true }))]).map(([group, list]) => (
                <div key={group} className="type-group">
                  <h3>
                    {group} <span className="muted">({list.length + (group === 'Tierras' ? basicsCount : 0)})</span>
                  </h3>
                  {view === 'visual' ? (
                    <div className="tiles">
                      {list.map((c) => tile(c.card, c.isNew ? <span className="badge new">Nueva · {formatMoney(c.card.priceEur ?? 0)}</span> : null, c.isNew ? 'is-new' : ''))}
                    </div>
                  ) : (
                    <ul className="deck-list">
                      {list.map((c) => (
                        <li key={c.card.id}>
                          <CardName card={c.card} />
                          <ManaCost cost={c.card.manaCost} size={14} />
                          {c.isNew ? <span className="tag tag-new">nueva</span> : <span className="muted small">{c.owned?.binders.map((b) => b.trim()).join(', ')}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {group === 'Tierras' && basicsCount > 0 && (
                    <p className="basics">
                      {Object.entries(basics)
                        .filter(([, n]) => n > 0)
                        .map(([n, q]) => `${q} × ${n}`)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              ))}
              {swaps.some((s) => s.remove) && (
                <div className="panel">
                  <strong>Cambios por las mejoras elegidas</strong>
                  <ul>
                    {swaps
                      .filter((s) => s.remove)
                      .map((s) => (
                        <li key={s.add.card.id}>
                          Entra <CardName card={s.add.card} />, sale <CardName card={s.remove!.card} />
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {tab === 'upgrades' && (
            <>
              <p className="muted">
                {analysis.source === 'edhrec'
                  ? 'Cartas que la comunidad juega con este comandante (EDHREC) y que no tienes.'
                  : 'Cartas populares en Commander que encajan con los temas de este comandante y que no tienes.'}
                {analysis.edhrecFailed && ' EDHREC no respondió; usamos Scryfall.'} Pulsa una para añadirla: entrará en lugar de tu carta más floja del
                mismo tipo.
              </p>
              <div className="tiles">
                {analysis.missing.map((m) => {
                  const on = added.includes(m.card.name)
                  return (
                    <div key={m.card.id} className={`upgrade${on ? ' on' : ''}`}>
                      {tile(m.card)}
                      <div className="upgrade-info">
                        <span className="small">{m.reasons[0] ?? m.why}</span>
                        <span className="upgrade-row">
                          <Price card={m.card} />
                          <WishButton card={m.card} />
                          <button className={on ? 'primary' : ''} onClick={() => setAdded(on ? added.filter((n) => n !== m.card.name) : [...added, m.card.name])}>
                            {on ? '✓ En el mazo' : '+ Añadir'}
                          </button>
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {tab === 'synergy' && (
            <table className="cards">
              <thead>
                <tr>
                  <th>Carta</th>
                  <th>Coste</th>
                  <th>Rol</th>
                  <th>Por qué encaja</th>
                </tr>
              </thead>
              <tbody>
                {analysis.pool.slice(0, 250).map((s) => (
                  <tr key={s.card.id}>
                    <td>
                      <CardName card={s.card} /> {deck!.cards.some((d) => d.card.id === s.card.id) && <span className="tag tag-cmd">en el mazo</span>}
                    </td>
                    <td>
                      <ManaCost cost={s.card.manaCost} size={14} />
                    </td>
                    <td className="muted small">{ROLE_LABEL[s.role]}</td>
                    <td className="muted small">{s.reasons.join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  )
}
